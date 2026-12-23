Installation and Setup
======================

Requirements
------------

The Python project supports Python 3.12 and 3.13 (``>=3.12,<3.14``).

For the complete Docker deployment, install:

* Docker Desktop or Docker Engine with Docker Compose v2.
* A supported Docker host with enough memory and disk space for the OCR runtime,
  PostgreSQL data, and the selected LLM.
* A GGUF model for the llama.cpp service. The default Compose configuration
  expects ``models/gguf/qwen3.5-4b-q4_k_m.gguf``.

For local backend development, also install Poetry and PostgreSQL. Node.js 20
or newer is only required when running or building the frontend separately.
GPU inference is optional; the default llama.cpp configuration uses CPU
inference.

Docker Compose (recommended)
----------------------------

Run these commands from the repository root in PowerShell.

1. Create the Compose environment file and replace the sample credentials:

   .. code-block:: powershell

      Copy-Item .env.example .env

   At minimum, set a strong, private ``SECRET_KEY``, ``DB_PASSWORD``,
   ``BOOTSTRAP_ADMIN_PASSWORD``, the correct ``CORS_ORIGINS``, and
   ``COOKIE_SECURE`` for the deployment URL. Never deploy with the example
   passwords.

2. Provide the GGUF model expected by Compose. To download the repository's
   default Q4_K_M model:

   .. code-block:: powershell

      poetry install
      poetry run python scripts/download_llm.py --output-dir models/gguf

   Alternatively, place your GGUF file under ``models/gguf`` and set
   ``LLAMA_MODEL_PATH_IN_CONTAINER`` in ``.env`` to its container path, such as
   ``/models/my-model.gguf``.

3. Warm the OCR model into the persistent Docker cache before using the backend
   without Internet access:

   .. code-block:: powershell

      python scripts/download_ocr_models.py --language fr

   The application configuration defaults to French OCR when no saved model
   configuration exists. The warmup command's own default is English, so pass
   the intended language explicitly. If you select another language in the
   Model settings, warm that language too (for example ``--language fr,en``).
   The warmup script uses the ``paddleocr_cache`` Compose volume.

4. Validate and start the stack:

   .. code-block:: powershell

      docker compose config --quiet
      docker compose up --build -d

   The backend ``Dockerfile`` installs the OpenGL system libraries
   (``libgl1``, ``libglib2.0-0``) that PaddleOCR's OpenCV dependency needs at
   runtime. If you already built an older image, force a rebuild so the new
   libraries are included:

   .. code-block:: powershell

      docker compose build --no-cache backend

The default published ports are:

* Frontend: ``http://localhost:3000``
* Backend and Swagger UI: ``http://localhost:8000`` and ``http://localhost:8000/docs``
* llama.cpp: ``http://localhost:8080``
* PostgreSQL: ``localhost:5432``

The backend applies pending Alembic migrations during startup. Check
``docker compose logs -f backend`` for database, migration, OCR, and request
logs. llama.cpp can take time to load a model after its container starts; wait
for it to be ready before refreshing installed model IDs or starting an
extraction.

For an interactive deployment that generates ``.env`` and
``frontend/.env.local``, use:

.. code-block:: powershell

   python scripts/deploy.py

The ``--no-prompt`` option uses development credentials and is not suitable for
production. The script replaces the generated ``.env`` and
``frontend/.env.local`` files, so back up custom values before using it.
``--no-build`` intentionally uses the already-built images; rebuild after
changing backend or frontend code.

Docker data is persisted in the ``pgdata``, ``pdf_uploads``, ``llm_data``, and
``paddleocr_cache`` named volumes. GGUF files are stored in the host
``models/gguf`` folder and mounted into the backend and llama.cpp containers.
``docker compose down`` preserves named volumes; ``docker compose down -v``
deletes them, including the database, uploaded PDFs, runtime model config, and
OCR cache.

Compose publishes database, backend, frontend, and llama.cpp ports on the host.
Restrict them with a firewall or an explicit loopback-only port binding when
they should not be reachable from other machines.

Local Backend Development
-------------------------

The backend can run as a host process while PostgreSQL and llama.cpp run in
Docker. First provision a GGUF file as above, then start only those services:

.. code-block:: powershell

   docker compose up -d db llama

Install the Python dependencies from the repository root:

.. code-block:: powershell

   poetry install
   poetry run python -m pip install paddlepaddle==3.2.0 `
     -i https://www.paddlepaddle.org.cn/packages/stable/cpu/

The CPU PaddlePaddle wheel is installed from Paddle's package index. For a
different hardware/runtime setup, use the matching PaddlePaddle distribution.

When running outside Compose, the service names ``db`` and ``llama`` do not
resolve on the host. Point the backend at the published host ports:

.. code-block:: powershell

   $env:DB_HOST = "localhost"
   $env:LLM_BASE_URL = "http://localhost:8080/v1"
   Set-Location backend
   poetry run uvicorn backend.api:api --reload --log-config .\uvicorn.ini

Other database credentials, CORS origins, and auth settings can be set in
``backend/.env`` (copy ``backend/.env.example`` as a starting point) or in the
process environment. The backend reads ``.env`` and ``../.env`` relative to its
working directory. Environment variables take precedence over values in those
files.

If running the frontend separately, use another terminal:

.. code-block:: powershell

   Set-Location frontend
   npm ci
   npm run dev

The development frontend normally runs at ``http://localhost:5173``. Include
that exact origin in ``CORS_ORIGINS``.

Documentation Build
-------------------

Build the Sphinx HTML documentation from the repository root:

.. code-block:: powershell

   poetry run sphinx-build -b html backend/docs backend/docs/_build/html

The generated site is in ``backend/docs/_build/html``. For a live local preview
that rebuilds when source files change, run:

.. code-block:: powershell

   poetry run sphinx-autobuild backend/docs backend/docs/_build/html --host 127.0.0.1 --port 9000

Open ``http://127.0.0.1:9000``. The ``docs`` process in ``devp.toml`` uses the
same source, output directory, host, and port.

Backend Tests and Migrations
----------------------------

Run the backend tests from the backend package directory:

.. code-block:: powershell

   Set-Location backend
   poetry run python -m unittest discover -s tests -v

The application automatically applies pending migrations during startup. To
apply them manually or create a new revision, connect to the configured
PostgreSQL database and run:

.. code-block:: powershell

   Set-Location backend
   poetry run alembic upgrade head
   poetry run alembic revision --autogenerate -m "describe the schema change"

Review autogenerated migration files before applying or shipping them.
