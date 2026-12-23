# PDF LLM

A local PDF workspace built with FastAPI, React Router, PostgreSQL, Alembic, and llama.cpp.

Users can upload PDFs in batches, extract readable text, and send bounded PDF context to a local GGUF model. Administrators can manage accounts and runtime model settings, including the per-batch PDF limit.

## Requirements

- Docker Desktop
- Python 3.12 or 3.13
- Poetry
- Node.js 20+


## Stack

### Backend
- **Framework**: FastAPI 0.128.0
- **Server**: Uvicorn
- **Database**: PostgreSQL + SQLAlchemy ORM
- **Authentication**: JWT with refresh token rotation
- **Caching**: In-memory TTL cache with cachetools
- **Rate Limiting**: Cache-based rate limiter
- **Logging**: Python logging with file and stdout handlers

### Frontend
- **Framework**: React 19.2.3
- **Router**: React Router 7.12.0
- **Styling**: Tailwind CSS 4.1.13
- **Build Tool**: Vite 7.1.7
- **Type Safety**: TypeScript

## Setup

Copy the example environment file:

```powershell
Copy-Item .env.example .env
```

Install dependencies and start the complete stack:

```powershell
poetry install
poetry run python -m pip install paddlepaddle==3.2.0 -i https://www.paddlepaddle.org.cn/packages/stable/cpu/
npm install --prefix frontend
docker compose up --build
```

`poetry install` includes the `dev` group for documentation and helper scripts.
The backend Docker image installs only production dependencies.

The app will be available at:

- Frontend: http://localhost:3000
- Backend: http://localhost:8000
- API documentation: http://localhost:8000/docs
- llama.cpp: http://localhost:8080

## Local LLM

Convert the local Hugging Face checkpoint to GGUF with a recent llama.cpp checkout
that supports Qwen3.5:

```powershell
poetry run python scripts/convert_to_gguf.py `
  --model-dir models/Qwen3.5-4B `
  --converter llama.cpp/convert_hf_to_gguf.py `
  --output models/gguf/qwen3.5-4b-f16.gguf
```

The conversion script writes F16 GGUF by default. To run it in llama.cpp, quantize
that file separately with llama.cpp's `llama-quantize` tool, or download the
pre-quantized Q4_K_M model as shown below.

Download a Q4_K_M GGUF model:

```powershell
poetry run python scripts/download_llm.py --output-dir models/gguf
```

The script selects a `Q4_K_M` GGUF file and renames it to `qwen3.5-4b-q4_k_m.gguf` for Docker Compose.

Warm the PaddleOCR models before deployment:

```powershell
python scripts/download_ocr_models.py
```

This initializes PaddleOCR in a temporary container and stores model weights in the persistent `paddleocr_cache` Docker volume. Use `--build` to rebuild the backend image first, or `--language` to select another OCR language.

Start llama.cpp and the application stack:

```powershell
docker compose up --build llama backend frontend db
```

The llama.cpp server exposes an OpenAI-compatible API at `http://localhost:8080/v1`. The backend uses `LLM_BASE_URL=http://llama:8080/v1` inside Docker.

Administrators can upload GGUF files (including split parts and optional projector files) from the Models tab. Files are stored in `models/gguf` and mounted at `/models` in both containers. Uploads do not change the running llama.cpp model: update `LLAMA_MODEL_PATH_IN_CONTAINER` in `.env` to `/models/<filename>` and restart llama.cpp with `docker compose up -d --force-recreate llama`. For a model requiring a projector, also add its uploaded path with llama.cpp's `--mmproj` option. After restart, refresh the installed model IDs in the Models tab and select the ID returned by llama.cpp.

OpenAI-compatible endpoints:

- `GET /v1/models`
- `POST /v1/chat/completions`
- `POST /v1/completions`

Example:

```bash
curl http://localhost:8000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"Explain PDFs briefly"}],"stream":false}'
```

After uploading a PDF, call `POST /api/v1/pdfs/{pdf_id}/extract` to OCR every page with PaddleOCR, then request a structured JSON analysis from the LLM. OCR is the text extraction stage for both scanned and digitally generated PDFs. Run `scripts/download_ocr_models.py` before deployment to cache PaddleX weights in Docker; otherwise, the first extraction will download and initialize them at runtime.

Each successful extraction is saved with its PDF, including the OCR text, raw per-page PaddleOCR prediction JSON (recognized text, confidence scores, and coordinates), LLM analysis, page count, and timestamp. Extraction history also records the PDF size, total/OCR/LLM processing times, OCR language, selected model, text/output character counts, and token counts when reported by the LLM server. The PDF History view can reopen every saved run and its metrics. Uploads are deduplicated per user by SHA-256 of the file bytes; uploading identical bytes again reuses the existing PDF record.

## Local development

Run the database, backend, and frontend through devp:

```powershell
devp
```

For direct backend and frontend processes:

```powershell
cd backend
poetry run uvicorn backend.api:api --reload --log-config ./uvicorn.ini

cd ../frontend
npm run dev
```

Create database migrations from `backend/alembic.ini`:

```powershell
cd backend
poetry run alembic revision --autogenerate -m "describe change"
poetry run alembic upgrade head
```

## API

The backend exposes:

- `/api/v1/auth/*` for login, logout, refresh, and current-user sessions
- `/api/v1/users/*` for account administration
- `/api/v1/pdfs/*` for upload, list, download, delete, extraction, and extraction history (`GET /api/v1/pdfs/{pdf_id}/extractions`)
- `/v1/models`, `/v1/chat/completions`, `/v1/completions` for OpenAI-compatible inference

FastAPI documentation is available at `http://localhost:8000/docs`.

## Validation

```powershell
poetry run python -m compileall -q backend/backend scripts
docker compose config --quiet
cd frontend
npm run build
```

## Docker image and deployment scripts

Build backend and frontend images interactively:

```powershell
python scripts/build_images.py
```

The script prompts for an image registry prefix, tag, public backend URL, and
whether to push the images. It writes `frontend/.env.local` before building so
the public API URL is included in the frontend bundle.

Configure and deploy the complete Compose stack interactively:

```powershell
python scripts/deploy.py
```

The deployment script prompts for database credentials, host ports, llama.cpp
settings, CORS origins, JWT/bootstrap settings, and image names. It writes `.env`
and `frontend/.env.local`, then runs `docker compose up -d --build`.

For automation, use `--no-prompt` or pass `--no-build` to deploy without rebuilding:

```powershell
python scripts/build_images.py --no-prompt --push
python scripts/deploy.py --no-prompt
python scripts/deploy.py --no-build
```

## Troubleshooting

- If the backend cannot reach PostgreSQL, verify `DB_HOST`, `DB_PORT`, `DB_USER`, and `DB_PASSWORD`.
- If llama.cpp cannot start, verify `models/gguf/qwen3.5-4b-q4_k_m.gguf` exists.
- If a PDF has no extracted text, it may require OCR.
- Do not commit `.env`, model weights, or generated `data/` runtime files.

## License

GNU General Public License v3.0

