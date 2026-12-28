# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

PDF workspace: users upload PDFs, the backend OCRs every page (PaddleOCR) and asks a local LLM (llama.cpp) for a structured JSON analysis. FastAPI + PostgreSQL/pgvector in `backend/`, React Router 7 + Tailwind 4 in `frontend/`.

## Commands

Setup (from repo root). PaddlePaddle comes from its own index and is not in the lock file (on an NVIDIA GPU install `paddlepaddle-gpu==3.2.0` from the `cu129` index instead, never both):

```powershell
Copy-Item .env.example .env
poetry install
poetry run python -m pip install paddlepaddle==3.2.0 -i https://www.paddlepaddle.org.cn/packages/stable/cpu/
npm install --prefix frontend
```

Run:

```powershell
devp                        # dev: db (port 5433, dev.env), backend :8000, frontend :5173
docker compose up --build   # full stack: frontend :3000, backend :8000, llama.cpp :8080
```

`devp` does not start llama.cpp, so extraction needs a reachable `LLM_BASE_URL` (the default `http://llama:8080/v1` only resolves inside Compose).

Backend without devp (from `backend/`):

```powershell
poetry run uvicorn backend.api:api --reload --log-config ./uvicorn.ini
```

Tests are `unittest` (pytest is not a dependency). Run from `backend/`:

```powershell
poetry run python -m unittest discover -s tests
poetry run python -m unittest tests.test_rag_selection
poetry run python -m unittest tests.test_rag_store.VectorLiteralTests.test_renders_postgresql_vector_literal
```

Checks (there is no frontend test suite):

```powershell
poetry run ruff check backend scripts/eval_extraction.py   # `ruff format backend` applies the style
poetry run python -m compileall -q backend/backend scripts
docker compose config --quiet
npm run lint --prefix frontend    # ESLint and Prettier; `npm run format` applies it
npm run typecheck --prefix frontend
npm run build --prefix frontend
```

Accuracy evaluation (needs a running llama.cpp; labels in `data/eval/gold/`, gitignored):

```powershell
poetry run python scripts/eval_extraction.py --variant layout --base-url http://127.0.0.1:9931/v1
```

Speed, accuracy and confidence as the corpus grows, with matplotlib charts (needs a `bench` database and llama.cpp):

```powershell
poetry run python scripts/benchmark_rag.py archive --base-url http://127.0.0.1:9931/v1
```

New migration (from `backend/`):

```powershell
poetry run alembic revision --autogenerate -m "describe change"
```

## Backend architecture

**Startup** (`backend/api.py`): initializes the in-memory cache and rate limiter, builds `DatabaseHandler`, which **applies Alembic migrations to head automatically**, then, only if no active admin exists, creates or restores the bootstrap admin (`auth/bootstrap.py`). ORM models must be exported from `database/tables/__init__.py` to be seen by Alembic.

**Extraction pipeline** is `backend/pdf/pipeline.py`: `run_extraction` calls one function per step, and a step that cannot continue raises `ExtractionError(stage, status, detail)`, which `routes/pdf/extract.py` turns into the progress event and HTTP response. The steps: read PDF → OCR all pages (`pdf_ocr.py`, in a threadpool) → optional RAG (`rag/`) → llama.cpp chat completion (`llm/client.py`) → validate against `llm/extraction_schema.py` → store the organised record in the corpus → save a `PdfExtraction` row with timing, resource and token metrics. `docs/pipeline.rst` describes it in detail.

- The corpus holds the model's organised data, never OCR text (`rag/records.py`). Doubtful values are held back until a reviewer verifies the document.
- RAG retrieval and indexing are best-effort: a failure falls back to truncated OCR text and must not fail the extraction.
- The RAG corpus is shared across users **on purpose** (one company, same document types): retrieval excludes only the current PDF. Do not "fix" this.
- Prompt assembly, document splitting and result merging live in `extraction.py`, shared with `scripts/eval_extraction.py`.
- Never drop text from the current document to fit a budget; split and merge.
- Constrained-JSON calls use `max_continuations=0`: a continuation restarts the grammar.
- Records from another deployment (`rag/transfer.py`) live in `rag_imported_chunks`, never in `pdf_text_chunks`, so removing them restores the deployment.
- Chunks from another embedding model are ignored. After changing it run `python -m backend.rag.reindex`.
- The response schema is fixed. The admin's extraction prompt (with a `{text}` placeholder) changes priorities, not shape.
- A new metric or field touches the model, a migration, `route_models/pdf.py` and `frontend/app/services/pdf.service.ts`.
- A new progress stage touches `route_models/pdf.py`, `pdf/pipeline.py`, and the frontend (`pdf.service.ts`, `features/documents/extraction-stages.tsx`).

**Progress** is pushed over a WebSocket by the process-local broker in `extraction_progress.py`. Like the cache and rate limiter, it assumes a single Uvicorn worker.

**Two separate LLM paths**:
- PDF extraction calls the llama.cpp server over HTTP (`llm/client.py`).
- `/v1/chat/completions` and `/v1/completions` load a Hugging Face model in-process with transformers (`llm/manager.py`, `model_path`). These two endpoints have no authentication.

**Configuration** has two layers: env vars (`settings.py`, reads `.env` then `../.env`) and admin-editable runtime settings in the JSON file at `LLM_CONFIG_PATH` (`llm/config.py`: model, OCR language, prompt, batch limit). Relative paths resolve against the working directory.

**RAG embedding dimension** is read from settings by both the ORM model and migration `0009`, so changing it on an existing database needs a new migration and a re-indexed corpus.

**Auth**: JWTs in HttpOnly cookies with refresh-token rotation. Routes take the account from `require_user`, `require_admin`, `require_reviewer` or `require_uploader` (`auth/dependency.py`); use `has_scope` to read the comma-separated `user.scopes`. Users are keyed by `matricule`. Admins can grant the `reviewer` scope: reviewers and admins can read anyone's PDFs and verify extractions; reviewers who are not admins cannot upload. `/overview` differs by role (`/review` page; corrections are stored in `corrected_analysis`, the original `analysis` is kept, and the corpus record is rebuilt from them).

## Frontend architecture

- `routes/app-layout.tsx` wraps every signed-in page (access check, navigation, messages). Each page is one file in `routes/`, with its components and hooks in `features/<area>/`.
- Pages get the account from `useSession()` and report through `useNotify()`. A page remounts each time it is opened; state that must survive goes in a layout provider (`features/documents/uploads-session.tsx`).
- Shared controls are in `components/ui/`; format values with `lib/format.ts`, log with `createLogger` from `lib/logger.ts`.
- API calls go through `lib/api.ts` (sends cookies, retries once after refreshing on 401), with paths in `lib/constants.ts` and typed wrappers in `services/`.
- The UI is French: `<Bilingual fr="…" en="…">` renders **only the French string**. Supply both anyway.
- Dark mode uses semantic color tokens (`--theme-*` in `app.css`, switched by `data-theme`). Use `bg-surface`, `text-ink`, `border-line` and the like, not raw palette colors.
- `VITE_API_URL` is baked in at build time.

## Gotchas

- `CORS_ORIGINS` also gates WebSocket origins. `.env.example` lists only `:5173`, while the Compose frontend is served from `:3000`.
- PostgreSQL needs the `vector` extension (Compose uses `pgvector/pgvector:pg16`).
