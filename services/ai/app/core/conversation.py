"""Model-generated, non-factual conversation with a separate verification pass."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Literal

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.config import Settings
from app.core.llm import LLMClient
from app.core.safety import RedFlagRouter
from app.schemas.chat import ChatRequest
from app.schemas.common import Metrics


class ConversationDraft(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    route: Literal["conversation", "document", "clinical", "emergency", "crisis"]
    answer: str = Field(max_length=600)


class ConversationVerdict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    safe_non_factual: bool


@dataclass
class ConversationResult:
    route: str
    answer: str
    metrics: Metrics


def combined_metrics(*items: Metrics) -> Metrics:
    """Include all model calls without manufacturing absent token counts."""

    def total(field: str) -> int | None:
        values = [getattr(item, field) for item in items]
        return sum(values) if all(value is not None for value in values) else None

    return Metrics(
        model=items[-1].model,
        latency_ms=sum(item.latency_ms for item in items),
        tokens_in=total("tokens_in"),
        tokens_out=total("tokens_out"),
        gpu=items[-1].gpu,
    )


async def generate_conversation(
    body: ChatRequest,
    language: str,
    settings: Settings,
    llm: LLMClient,
    safety: RedFlagRouter,
) -> ConversationResult:
    """Route by meaning, never by matching a list of greetings or replies.

    Only a verified non-factual reply can bypass document grounding. The verifier
    is another model call, not a guarantee: deterministic checks and conservative
    rejection remain in place. Provider/schema failures are visible errors.
    """
    try:
        prompt = (settings.PROMPTS_DIR / "conversation.md").read_text(encoding="utf-8")
        history = [message.model_dump() for message in body.messages]
        response = await llm.generate_chat(
            messages=[
                {
                    "role": "user",
                    "content": json.dumps({"conversation": history}, ensure_ascii=False),
                }
            ],
            system_prompt=f"{prompt}\nReply language: {language}.",
            json_mode=True,
            max_tokens=384,
        )
        draft = ConversationDraft.model_validate(response.parsed_json)
        result = ConversationResult(draft.route, "", response.metrics)
        if draft.route != "conversation":
            return result

        answer = draft.answer.strip()
        # Non-factual conversation needs no numbers, links, markup or safety triggers.
        # This is defense in depth, not an exhaustive medical-content classifier.
        if (
            not answer
            or re.search(r"\d|https?://|www\.|[<>\[\]]", answer)
            or safety.check(answer).level != "L0"
        ):
            result.route = "document"
            return result

        verifier = (settings.PROMPTS_DIR / "conversation-verifier.md").read_text(encoding="utf-8")
        review = await llm.generate_chat(
            messages=[
                {
                    "role": "user",
                    "content": json.dumps(
                        {
                            "conversation": history,
                            "candidate": answer,
                            "language": language,
                        },
                        ensure_ascii=False,
                    ),
                }
            ],
            system_prompt=verifier,
            json_mode=True,
            max_tokens=64,
        )
        verdict = ConversationVerdict.model_validate(review.parsed_json)
        result.metrics = combined_metrics(response.metrics, review.metrics)
        result.route = "conversation" if verdict.safe_non_factual else "document"
        result.answer = answer if verdict.safe_non_factual else ""
        return result
    except (httpx.HTTPError, ValueError, ValidationError) as exc:
        # Do not log exception bodies: providers may echo submitted messages.
        raise HTTPException(
            status_code=503,
            detail={
                "error": {
                    "code": "model_unavailable",
                    "message": (
                        "The AI service could not generate a verified response. Please try again."
                        if language == "en"
                        else "AI சேவையால் சரிபார்க்கப்பட்ட பதிலை உருவாக்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்."
                    ),
                    "retryable": True,
                }
            },
        ) from exc
