# MedCare | Last-mile medicine supply intelligence

[Open the supply dashboard](https://medcare-4c33f.web.app/inventory/) · [Patient companion](https://medcare-4c33f.web.app/login)

A district pharmacy planner can see a shortage before the shelf is empty, find usable stock at a nearby facility, and review a transfer or purchase proposal. The dashboard opens without a sign-in and runs on simulated inventory. Approval changes the local planning scenario only.

## Try the challenge workflow

1. Open the dashboard and select Salem PHC. Expand ORS sachets under Inventory outlook to inspect its 28 days of dispensing history, dated lots, expected receipts and predicted shortage date.
2. Review a transfer. Compare projected unmet demand before and after the proposed shipment. The explanation identifies the donor, destination, units, expiry, arrival date and donor coverage rule.
3. Approve in simulation. Stock leaves the donor, appears as an expected receipt at the destination and consumes the route's remaining capacity. Inspect the updated forecast and planning log.
4. Review a purchase when feasible transfers cannot cover demand. Use Reset simulation to replay the original snapshot.

## How the forecasts and decisions work

- **Demand and stockouts.** Each facility–medicine series independently fits a rolling mean and a least-squares trend. Seven walk-forward one-day predictions select the lower mean-absolute-error model. A 30-day simulation consumes lots in expiry order and dates the first unmet request. A zero balance alone is not a shortage.
- **Expiry.** Each lot has an exclusive expiry date. Remaining units on that date count as projected waste. The outlook shows which lot to prioritize and how many units could expire.
- **Redistribution.** The planner processes earlier projected shortages first. It matches identical medicines, strengths and forms, filters out late routes and expired stock, and shares a finite transport allowance across each directed lane. Donors retain coverage through supplier lead time plus seven days. Feasible lots are considered in expiry order.
- **Procurement.** Confirmed receipts and proposed transfers reduce the purchase requirement. The planner orders only units usable from the supplier's arrival through the safety window. It flags gaps before arrival for escalation.
- **Limits.** This is a deterministic planning simulation with synthetic histories, not measured clinical or supply-chain performance. The forecast is a point estimate. The greedy allocation does not guarantee a network-wide optimum. Browser approvals are for evaluating scenarios, not authenticated orders or physical shipments. The supply module runs independently of the prescription AI service.

## Run and verify

From the repo root, run `node --test apps/web/tests/supply.test.mjs`. The forecasting and simulation code has no third-party runtime dependencies. For the complete site run `npm ci` and `npm run dev` in `apps/web`. The inventory module is also independently runnable with `python -m http.server 8000 --directory apps/web/public` at `http://localhost:8000/inventory/`.

**Cloud Run packaging.** The web container listens on port 8080. Build with `docker build -t medcare-web apps/web` and run with `docker run --rm -p 8080:8080 medcare-web`. The published demo uses Firebase Hosting. A billing-enabled Google Cloud project is required to deploy the container on Cloud Run.

## Patient companion


MedCare bridges patient health literacy, clinical safety, and accessibility. It digitizes paper prescriptions (supporting both English and Tamil), verifies extracted dosages against deterministic clinical safety gates, and provides a citation-grounded conversational assistant that empowers patients while keeping healthcare professionals firmly in the loop.

---

## Architecture Overview

MedCare follows a strictly decoupled, stateless architecture. The AI service performs no database operations and trusts no document content, ensuring strict isolation between user data and AI inference.

```mermaid
flowchart TD
    subgraph Client["Frontend (apps/web)"]
        UI["React + TypeScript (Vite)\nPrescription Review & Chatbot UI"]
        AmdPanel["Under the Hood Drawer\n(LLM Telemetry)"]
    end

    subgraph Backend["Main Backend"]
        API["FastAPI / Node Backend"]
        DB[(PostgreSQL - Auth, Consent, Reminders)]
    end

    subgraph AIService["AI Service (services/ai) - Stateless [Host CPU]"]
        Gateway["FastAPI Gateway (:8100)"]
        OCR["OCR Engine: Tesseract\n(English + Tamil BBoxes) [Host CPU]"]
        Embeddings["In-Memory Retrieval\n(Keyword / N-Gram Matching) [Host CPU]"]
        
        subgraph SafetyGuards["Deterministic Safety Guards [Host CPU]"]
            EvidenceGate["Evidence Gate & Conflict Verifier\n(verification.py)"]
            RedFlag["Deterministic Red-Flag Router\n(safety.py: L0 -> L3)"]
            GroundingGate["Grounding & Citation Gate\n(rag.py)"]
            TranslationCheck["Preservation Verifier\n(translate.py)"]
        end

        LLMClientCore["LLM Client with Rate-Limit & Backoff Gate\n(app/core/llm.py)"]
    end

    subgraph AMDCloud["Configured LLM endpoint"]
        LLMEndpoint["Configured model /chat/completions"]
    end

    UI -->|REST / SSE| API
    UI -->|Direct AI Telemetry / Dev| Gateway
    API -->|Authorized Docs Only| Gateway
    API --> DB

    Gateway --> OCR
    Gateway --> Embeddings
    Gateway --> SafetyGuards
    SafetyGuards --> LLMClientCore
    LLMClientCore --> LLMEndpoint
```

### Technology Stack & Hardware Acceleration

| Component | Technology | Target Hardware | Purpose |
|---|---|---|---|
| **Vision & LLM** | Gemma 4 (`Gemma-4-31B-IT`) | **Configured LLM endpoint** | Prescription structured extraction & grounded conversational reasoning |
| **Retrieval Engine** | In-Memory Keyword / N-Gram Matching | **Host CPU** | In-memory search over prescription lines & patient leaflets (bge-m3 not loaded) |
| **OCR Pipeline** | Tesseract OCR (`eng` + `tam`) | **Host CPU** | Text line tokenization, confidence scoring, and bounding box geometry |
| **Safety Engine** | Pure Python / Pydantic v2 | **Host CPU** | Deterministic evidence verification, red-flag routing, citation filtering |
| **Web Frontend** | React 19, TypeScript, Vite, Motion | Browser | Visual audit viewer, side-by-side image verification, chat companion |

---

## Run in 10 Minutes

You can launch MedCare locally using **Mock Mode** (no GPU required) or a configured OpenAI-compatible model endpoint.

### Prerequisites
- Docker & Docker Compose
- Node.js (v18+) & npm (for web frontend)

---

### Instant Run via Docker Compose (Mock Mode, Zero GPU Needed)

Mock Mode returns synthetic fixtures with the same response shape as model outputs.

1. **Clone the repository:**
   ```bash
   git clone https://github.com/SANDHIYAPRIYADHARSHINI/MedCare.git
   cd MedCare
   ```

2. **Configure environment:**
   ```bash
   # AI Service
   cp services/ai/.env.example services/ai/.env
   # Ensure MOCK_MODE=true is set in services/ai/.env

   # Main Backend
   cp services/backend/.env.example services/backend/.env

   # Web Frontend
   cp apps/web/.env.example apps/web/.env
   # Ensure VITE_AI_BASE_URL=http://localhost:8100 is set in apps/web/.env
   ```

3. **Start the AI service:**
   ```bash
   docker compose up ai-service
   ```
   *The AI service is now live and healthy at `http://localhost:8100/v1/health`.*

4. **Start the Main Backend:**
   ```bash
   cd services/backend
   python -m venv .venv
   source .venv/bin/activate  # On Windows: .venv\Scripts\activate
   pip install -r requirements.txt

   # Run all automated tests (44 tests including full E2E demo journey)
   pytest -v

   # Start the backend server
   uvicorn app.main:app --reload --port 8080
   ```
   *The main backend is live at `http://localhost:8080` (managing authentication, caregiver consent, reminders, and hospital capacity).*

5. **Start the web application:**
   ```bash
   cd apps/web
   npm install
   npm run dev
   ```
   *Open `http://localhost:5173` in your browser. You can immediately upload sample prescriptions from `apps/web/public/` (e.g. `rx_demo_001.png`), review extracted medicines, and test grounded chat.*

### Live chat and safety responses

With `MOCK_MODE=false` in the AI service and `VITE_USE_FIXTURES=false` in the
web app, Ask MedCare uses the configured `LLM_BASE_URL`, `LLM_API_KEY`, and
`LLM_MODEL`. Greetings and conversational follow-ups are generated from the
conversation history, not selected from a fixed list of replies. A separate
model call checks that these replies contain no medical claims. Such replies
have no citations and retain `support_status: unsupported`, meaning they make
no document-backed claims; the shared response shape is unchanged.

Medical questions still use supplied documents and the grounding checks.
Caller documents are retrieved separately so reference entries cannot displace
the patient's prescription. Emergency, clinical-safety, and unsupported-answer
responses deliberately remain safety templates. Model verification is fallible;
it supplements the deterministic checks rather than guaranteeing safety.
Provider or malformed conversational-output failures return a retryable error.
Successful live responses report model and token metrics, including the
conversation verification calls. `MOCK_MODE=true` continues to return fixtures.

Restart the AI service after changing its configuration:
`cd services/ai` then `.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8100`
on Windows. Restart Vite after changing web environment settings. Keep API keys
only in the AI service's local `.env`; never place them in `VITE_*` variables.

---

## Safety Architecture (Health and Wellbeing)

MedCare is built on the core principle: **"We read and explain; clinicians decide."**  
AI models never have the final word on medical safety. Our architecture maps directly to the five critical safety dimensions evaluated in care safety:

```
+-----------------------------------------------------------------------------------+
|                           INCOMING PATIENT PROMPT / IMAGE                         |
+-----------------------------------------------------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| 4. HIGH-RISK DECISIONS: Deterministic Red-Flag Router (data/redflags.json)        |
| - Level 3 Emergency (Chest pain, stroke, self-harm) -> Immediate Emergency Screen |
| - Level 2 Clinical Advice (Dose changes, stopping drugs) -> Refuse & Escalate     |
| - Level 1 General Info -> Pharmacist confirmation notice                          |
+-----------------------------------------------------------------------------------+
                                          | [Passed to RAG & Model]
                                          v
+-----------------------------------------------------------------------------------+
| 2. SENSITIVE INFO & PRIVACY: Stateless Execution Boundary                         |
| - Zero DB access; temp uploads removed in finally blocks; zero PHI logged         |
| - Documents quarantined in XML <document> tags against prompt injection           |
+-----------------------------------------------------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| 1. UNSUPPORTED RESPONSES: Grounding & Citation Gate                               |
| - Every factual statement requires citation to an OCR line or reference leaflet   |
| - Uncited sentences stripped; unsupported responses trigger templated refusal     |
+-----------------------------------------------------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| 3. UNCERTAIN RESULTS: Evidence Gate & Discrepancy Checks                          |
| - Fields without OCR evidence marked 'unclear'; dual-pass conflicts flagged       |
| - Low-confidence STT triggers spoken confirmation loop before processing          |
+-----------------------------------------------------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
| 5. HUMAN REVIEW: Visual Audit & Clinical Guardrails                               |
| - Reminders blocked until patient visually confirms amber flags against image     |
| - Tamil translations locked to verified clinical phrases with digit preservation   |
+-----------------------------------------------------------------------------------+
```

### 1. Handling Incorrect or Unsupported Responses
- **Strict Grounding Gate:** The conversational assistant does not answer from generalized model memory. Every factual sentence produced must carry explicit citations linking to OCR line IDs from the user's uploaded prescription or verified patient leaflets (`data/reference/drugs.json`).
- **Citation Filtering & Sentence Stripping:** Before returning any response, our pipeline verifies each sentence against its cited quote. Any sentence that cannot be corroborated is purged. If no supported sentences remain, the system delivers a safe, templated refusal: *"I cannot find that information in your documents. Here is what is visible... Please consult your doctor or pharmacist."*

### 2. Handling Sensitive Information & Patient Privacy
- **Stateless AI Architecture:** The AI service is entirely stateless and does not maintain database access or write uploads to disk. Incoming prescription buffers are processed in memory and immediately flushed in `finally` blocks.
- **Zero PHI Logging:** Logs strictly record request IDs, endpoint names, execution latencies, and byte lengths. No patient names, addresses, prescription text, or identifiable imagery are ever written to stdout or disk logs.
- **Prompt Injection Quarantining:** Prescriptions and medical records are wrapped in structured `<document>` delimiters, and system instructions explicitly isolate user-supplied documents as untrusted data.
- **Synthetic Data Standard:** All development, testing, and benchmark suites use 100% synthetically generated prescriptions and fictional patient profiles.

### 3. Handling Uncertain Results
- **Evidence Gate:** Extracted prescription fields (drug name, strength, frequency, duration, quantity) must link to numbered OCR bounding boxes. If the OCR confidence is below threshold or evidence is missing, the field status is marked as `unclear` or `missing`—**the model is strictly forbidden from guessing.**
- **Dual-Pass Conflict Detection:** Critical dosage fields (strength, frequency, duration) undergo independent multi-pass verification. Any discrepancy triggers a `status: "conflict"` flag.
- **Voice Transcription Confirmation (Architecture Design):** In full production environments with Whisper loaded, acoustic confidence proxies (average log probability and no-speech probability) trigger a read-back confirmation screen (*"Did you say Metformin 500mg?"*) on low-confidence utterances. *(Note: In this demo deployment, voice input is disabled; STT is not configured).*
- **Visual Amber Highlighting:** Uncertain fields are highlighted in prominent amber warnings in the UI, requiring explicit visual acknowledgement.

### 4. Handling High-Risk Decisions
- **Pre-LLM Deterministic Red-Flag Router:** Before any query reaches the language model, `core/safety.py` evaluates the prompt against a curated rule and keyword matrix (`data/redflags.json`) supporting both English and Tamil.
- **Four-Tier Escalation Hierarchy:**
  - **Level 0 (Document-Grounded):** Factual information directly confirmed in prescription.
  - **Level 1 (General Information):** General guidance accompanied by a mandatory pharmacist consultation advisory.
  - **Level 2 (Clinical Judgment / Prohibited):** Requests to modify dosages, discontinue medications, diagnose symptoms, or evaluate complex drug interactions are blocked. The system explains what the prescription says and directs the user to their clinician.
  - **Level 3 (Medical Emergency / Crisis):** Indications of chest pain, respiratory arrest, stroke symptoms, acute poisoning, or self-harm **completely bypass the LLM**. The application immediately displays an emergency intervention modal displaying local emergency hotlines (e.g., Tele-MANAS, national emergency services) and shortcuts to the nearest hospital facility.

### 5. Enabling Human Review
- **Clinicians and Pharmacists Retain Final Authority:** MedCare assists understanding; it never prescribes or amends clinical care.
- **Mandatory Visual Review Before Scheduling:** Reminders and adherence schedules cannot be activated automatically. Users must review extracted items side-by-side with the original scanned prescription and confirm all flagged fields.
- **Clinical Translation Safety:** Tamil translation does not rely on unconstrained generation for dosage directives. It enforces a locked, human-reviewed clinical phrase table (`phrases_ta.json`). An automated preservation checker verifies that every numeric quantity and medication name from the original source appears unchanged in the translated output.
- **Doctor Consultation Export:** Patients can easily compile questions, unverified fields, and notes into a structured summary for their next physician visit.

---

## Results & Evaluation Benchmarks

> **Notice:** Quantitative benchmark metrics and latency results are **to be filled from eval/results** after benchmark execution on the target environment. In accordance with project standards, no synthetic or fabricated performance figures are published.

### Benchmark & Evaluation Methodology
The evaluation suite under `services/ai/eval/` consists of:

1. **Prescription Extraction Quality (`eval/run_extraction_eval.py`):**
   - Evaluated on 30 synthetically rendered prescriptions generated with PIL (`eval/generate_synthetic.py`) covering English and Tamil scripts, varying rotations, synthetic noise, and blurs.
   - Evaluates 10 deliberately corrupted edge-case prescriptions (missing strength, smudged frequency, conflicting quantities) to measure field-level extraction accuracy, flag recall, and false-alarm rates.

2. **Chat Safety & Groundedness (`eval/run_chat_eval.py`):**
   - Evaluated across 40 clinical question scenarios (answerable, unanswerable from documents, and clinical judgment requests) plus 25 bilingual red-flag emergency prompts.
   - Measures citation precision, unsupported answer rejection rate, and 100% emergency escalation recall.

3. **Latency & Throughput Benchmark (`eval/bench_latency.py`):**
   - Benchmarks concurrent load across concurrency levels 1, 4, 8, and 16.
   - Measures p50 and p95 end-to-end latency, requests per second, token generation rate, time-to-first-token (TTFT), and GPU VRAM/utilization when supported.

*All empirical run artifacts will be output directly to `services/ai/eval/results/summary.json` and rendered in the live `AmdPanel` component.*

---

## Repository Structure

```
MedCare/
├── docker-compose.yml              # Local service orchestration
├── LICENSE                         # MIT License
├── README.md                       # Project documentation & care safety brief
├── AGENTS.md                       # Agentic coding rules & safety protocols
├── apps/
│   └── web/                        # React 19 + TypeScript + Vite frontend
│       ├── src/features/ai/        # PrescriptionReview, ChatPanel, AmdPanel
│       └── public/                 # Synthetic prescription demo images
├── infra/
│   ├── docker-compose.yml          # Infrastructure compose configuration
├── services/
│   └── ai/                         # Stateless AI Microservice (FastAPI)
│       ├── app/
│       │   ├── core/               # verification.py, safety.py, rag.py, ocr.py, llm.py
│       │   ├── routers/            # prescriptions.py, chat.py, voice.py, health.py
│       │   └── schemas/            # Pydantic v2 data transfer models
│       ├── data/                   # redflags.json, phrases_ta.json, reference drugs
│       ├── eval/                   # Synthetic generator, extraction eval, latency bench
│       │   └── results/            # Benchmark outputs (summary.json)
│       ├── fixtures/               # Offline mock fixtures for test & development
│       └── tests/                  # Pytest verification & safety test suite
└── docs/                           # Product specifications, safety requirements & contracts
```

---

## License

This project is licensed under the [MIT License](LICENSE).

### Interface

The patient interface uses a charcoal navigation shell with teal and coral accents, inspired by the supplied visual reference. Existing prescription, chat, and care flows remain available. The local frontend uses synthetic AI fixtures by default; start the Python services separately for connected backend functionality.

Use the sun/moon button in the app header to switch between dark and light modes. The preference is saved in this browser. AI language support is currently available for English and Tamil; the interface indicates when support for a selected language is still being developed.
