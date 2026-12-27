# PDF LLM

Self-hosted document extraction: upload PDFs, read them with OCR, turn the text into structured JSON with a local language model, and verify the results against the page.

Built with FastAPI, React Router, PostgreSQL with pgvector, PaddleOCR, and llama.cpp.

## Features

- Batch upload with duplicate detection, and a history of every extraction
- OCR on every page, with rows rebuilt and uncertain text marked
- Fixed JSON output: parties, dates, amounts, identifiers, and other details
- Retrieval of similar passages from earlier documents
- Review screen with uncertain text boxed on the page
- User, reviewer, and administrator roles

## Quick start

Requires Docker with Compose, Python 3.12 or 3.13, and Poetry.

```powershell
Copy-Item .env.example .env
```

Edit `.env`: set `SECRET_KEY`, `DB_PASSWORD`, `BOOTSTRAP_ADMIN_PASSWORD`, and `CORS_ORIGINS=http://localhost:3000`. The example runs the model on an NVIDIA GPU. Without one, set `LLAMA_IMAGE=ghcr.io/ggml-org/llama.cpp:server` and `LLAMA_N_GPU_LAYERS=0`, and comment out the `COMPOSE_FILE` and `COMPOSE_PATH_SEPARATOR` lines.

```powershell
poetry install
poetry run python scripts/download_llm.py --output-dir models/gguf
docker compose build
python scripts/download_ocr_models.py --language fr
python scripts/download_rag_models.py
docker compose up -d
```

Open http://localhost:3000 and sign in as the bootstrap administrator. In **Modèle**, select the model ID reported by llama.cpp.

| Service | Address |
|---|---|
| Web interface | http://localhost:3000 |
| API reference | http://localhost:8000/docs |
| llama.cpp | http://localhost:8080 |

> **Before exposing this to a network**, read [docs/security.rst](docs/security.rst). The `/v1` generation endpoints need no authentication.

## Documentation

| Audience | Pages |
|---|---|
| Everyone | [Overview](docs/overview.rst), [Installation](docs/installation.rst) |
| Users and reviewers | [User guide](docs/user_guide.rst), [Reviewer guide](docs/reviewer_guide.rst) |
| Administrators and operators | [Administrator guide](docs/admin_guide.rst), [Configuration](docs/configuration.rst), [Deployment](docs/deployment.rst), [Operations](docs/operations.rst), [Security](docs/security.rst), [Troubleshooting](docs/troubleshooting.rst) |
| Developers | [Architecture](docs/architecture.rst), [Pipeline](docs/pipeline.rst), [Frontend](docs/frontend.rst), [Development](docs/development.rst), [Evaluation](docs/evaluation.rst) |
| Reference | [API](docs/api.rst), [Data model](docs/data_model.rst), [Limitations](docs/realistic_expectations.rst) |

Build the HTML version:

```powershell
poetry run sphinx-build -b html docs docs/_build/html
```

## Development

```powershell
devp                                                   # database, backend :8000, frontend :5173
poetry run python -m unittest discover -s tests        # from backend/
npm run typecheck --prefix frontend
```

`devp` does not start a language model; see [docs/development.rst](docs/development.rst).

## License

GNU General Public License v3.0
