# Plan: use the configured LLM for natural conversation

## Confirmed problem

The running AI service reports `mock: false` and `model_available: true`.
In `services/ai/app/routers/chat.py`, `_OPENINGS` matches exact text and
`_CONVERSATIONAL_REPLIES` constrains the model to canned responses. A live
synthetic `hii` request with no documents returned `carebridge:refusal`, zero
input/output tokens: that request did not reach the model.
The web chat already sends previous messages; the greeting helper discards them.

## Implementation

1. Remove the exact greeting list and predefined conversational reply choices.
   Use the configured provider-neutral LLM to interpret the conversation and
   generate short greetings, acknowledgements, and clarification questions.
   Do not solve this by adding more greeting spellings.
2. Keep deterministic emergency and clinical-risk checks ahead of generation.
   Use strict internal structured output to distinguish non-factual conversation
   from document questions and clinical requests. Ambiguous medical requests
   must remain on the grounded/escalation path. Treat conversation and document
   contents as untrusted input.
3. Validate generated non-factual replies with an independent verification call
   and deterministic output checks. Reject medical claims, treatment advice,
   fabricated patient details, or failed verification. Model verification is
   fallible, so retain conservative failure behavior and test bypass attempts.
   Medical factual answers still require evidence and the existing grounding gate.
4. Preserve chat context, English/Tamil output, mock fixtures, API shapes, and
   stateless service behavior. Keep safety refusals explicit. Surface provider
   failures as errors rather than silently substituting a successful canned chat.
   Preserve actual model/token metrics on successful generated responses.
5. Update tests for varied greetings (including `hii`), acknowledgements in
   context, Tamil, grounded prescription answers, unsupported medical questions,
   emergency/clinical escalation, prompt injection, invalid model output, and
   provider failures. Document the distinction between generated conversation
   and safety templates without changing the shared API contract.

## Verification

- Run `ruff check .` and `pytest -q` in `services/ai`; distinguish existing
  failures from regressions and run focused chat/safety tests.
- Run synthetic live requests through the configured model, confirming model
  identity and nonzero token usage for conversational responses and citations
  for a supported synthetic prescription question.
- Check the backend proxy using existing authorized local access if available;
  report any end-to-end browser/authentication verification gap.
- Do not modify, display, stage, or push API keys or `.env` files.

## Implementation status

Approved by the user and implemented. Fixed greeting and reply lists were
removed. The model now generates conversation from history, with strict output
validation, a separate verifier, and deterministic output checks. Clinical
requests without documents now receive the clinical safety response before
retrieval. API shapes and mock fixtures are unchanged.

Live checks also exposed reference entries crowding out caller documents and
chunk-id aliases overwriting displayed citation ids. Retrieval now reserves
caller-document results, and citations use only the ids displayed to the model.
This is covered by regression tests. Conversation is passed as structured data
so prior plain-text assistant messages do not induce a non-JSON provider response.

Live verification confirmed generated English greetings and follow-ups, Tamil,
an authenticated backend proxy request, and a synthetic prescription timing
answer with document citations and model/token metrics. No environment files
were changed. Model-based verification remains fallible; no AMD hardware or
browser UI validation is claimed for this backend change.

Final checks: changed Python files pass Ruff; the AI suite reports 169 passed
and 5 existing Tesseract-dependent failures. Full Ruff reports 18 existing
issues in unchanged files. All 9 backend AI integration/health tests pass with
`DEBUG=false` set only in the test process (the inherited `release` value is
not a valid boolean). The web production build passes, with its existing bundle
size warning. The authenticated live backend chat check also passed.
