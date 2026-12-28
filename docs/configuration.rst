Configuration
=============

Sources and precedence
----------------------

Configuration comes from two places:

1. **Environment variables**, read at startup. Changing them requires a restart.
2. **Runtime model settings**, a JSON file edited from the Model page. Changes
   apply to the next request.

For environment variables, the order from strongest to weakest is:

1. variables set in the process environment;
2. ``../.env`` relative to the working directory;
3. ``.env`` in the working directory;
4. built-in defaults.

When the backend runs from ``backend/``, the repository-root ``.env`` therefore
overrides ``backend/.env``.

In Compose, the root ``.env`` is passed to the containers, and
``docker-compose.yml`` overrides ``DB_HOST``, ``DB_PORT``, ``LLM_BASE_URL``,
``LLM_MODELS_DIR``, ``LLM_MODEL_UPLOAD_MAX_GB``, and ``HF_HOME``.

Relative paths resolve against the working directory (``/app`` in the backend
container).

Authentication
--------------

.. list-table::
   :header-rows: 1
   :widths: 34 16 50

   * - Variable
     - Default
     - Purpose
   * - ``SECRET_KEY``
     - ``CHANGE_ME``
     - Token signing key. **Must** be replaced with a long random value.
   * - ``ALGORITHM``
     - ``HS256``
     - Token signing algorithm.
   * - ``ACCESS_TOKEN_EXPIRE_MINUTES``
     - ``15``
     - Access cookie lifetime.
   * - ``REFRESH_TOKEN_EXPIRE_DAYS``
     - ``30``
     - Refresh cookie lifetime.
   * - ``BOOTSTRAP_ADMIN_MATRICULE``
     - empty
     - Account made administrator at startup when no active one exists.
   * - ``BOOTSTRAP_ADMIN_PASSWORD``
     - empty
     - Password used only when that account is first created.
   * - ``COOKIE_SECURE``
     - ``false``
     - Set ``true`` when served over HTTPS.
   * - ``CORS_ORIGINS``
     - ``http://localhost:5173``
     - Comma-separated exact browser origins. Also restricts WebSocket origins.
       Do not use ``*``.

Database
--------

.. list-table::
   :header-rows: 1
   :widths: 34 16 50

   * - Variable
     - Default
     - Purpose
   * - ``DB_HOST``
     - ``localhost``
     - Server host (``db`` in Compose).
   * - ``DB_PORT``
     - ``5432``
     - Server port.
   * - ``DB_NAME``, ``DB_USER``, ``DB_PASSWORD``
     - ``webapp``
     - Database name and credentials.
   * - ``DB_CONNECT_TIMEOUT``
     - ``5``
     - Connection timeout in seconds.

The connection pool (20, plus 10 overflow) and the 30-second statement and lock
timeouts are fixed in code.

Files and OCR
-------------

.. list-table::
   :header-rows: 1
   :widths: 34 20 46

   * - Variable
     - Default
     - Purpose
   * - ``PDF_STORAGE_DIR``
     - ``data/pdfs``
     - Where uploaded files are stored.
   * - ``PDF_MAX_BYTES``
     - ``26214400``
     - Largest accepted PDF (25 MiB).
   * - ``OCR_LOW_CONFIDENCE``
     - ``0.85``
     - Recognition score below which text is marked as uncertain for the model
       and the review screen.
   * - ``PDF_MAX_PAGES``
     - ``50``
     - Most pages a document may have to be extracted.
   * - ``PDF_MAX_PAGE_PIXELS``
     - ``50000000``
     - Largest page image at 200 dpi.
   * - ``LLM_MAX_DOCUMENT_PARTS``
     - ``20``
     - Most model calls a long document may be split into, not counting
       retries.
   * - ``ENABLE_FILE_LOGGING``
     - ``false``
     - Also write ``webapp-template-backend.log`` (10 MB, 5 rotations).

``OCR_DEVICE`` is ``auto`` (default), ``gpu`` or ``cpu``; ``auto`` uses a GPU
when PaddlePaddle was built for CUDA and finds one.

``PDF_OCR_LANGUAGE`` is defined but not used. The OCR language is a runtime
setting.

Language model
--------------

.. list-table::
   :header-rows: 1
   :widths: 34 28 38

   * - Variable
     - Default
     - Purpose
   * - ``LLM_BASE_URL``
     - ``http://llama:8080/v1``
     - OpenAI-compatible server used for extraction.
   * - ``LLM_TIMEOUT_SECONDS``
     - ``300``
     - Longest wait for the first token or between tokens. Not a total limit.
   * - ``LLM_MODEL_NAME``
     - ``qwen3.5-4b``
     - Initial model ID, until one is saved on the Model page.
   * - ``LLM_MODEL_PATH``
     - ``models/Qwen3.5-4B``
     - Transformers model for the ``/v1`` endpoints only.
   * - ``LLM_MAX_MEMORY_MB``
     - ``8192``
     - Stored but not enforced.
   * - ``LLM_CONFIG_PATH``
     - ``data/llm-config.json``
     - Location of the runtime model settings.
   * - ``LLM_MODELS_DIR``
     - ``<repository>/models/gguf``
     - Where uploaded GGUF files are stored.
   * - ``LLM_MODEL_UPLOAD_MAX_GB``
     - ``24``
     - Per-file upload limit.
   * - ``HF_TOKEN``
     - empty
     - Hugging Face token.
   * - ``HF_HOME``
     - library default
     - Model cache. Compose sets ``/app/data/hf-cache``.

.. _rag-settings:

Retrieval (RAG)
---------------

.. list-table::
   :header-rows: 1
   :widths: 36 24 40

   * - Variable
     - Default
     - Purpose
   * - ``RAG_ENABLED``
     - ``true``
     - Turn retrieval and indexing on or off.
   * - ``RAG_EMBEDDING_MODEL``
     - ``intfloat/multilingual-e5-small``
     - Embedding model. After changing it, re-index
       (:ref:`reindexing`).
   * - ``RAG_EMBEDDING_DIMENSIONS``
     - ``384``
     - Vector size. Changing it also requires a database migration.
   * - ``RAG_DEVICE``
     - ``cpu``
     - ``cpu`` or ``cuda``. Compose does not give the backend a GPU.
   * - ``RAG_CHUNK_SIZE``
     - ``900`` (min 200)
     - Characters per chunk.
   * - ``RAG_CHUNK_OVERLAP``
     - ``150``
     - Overlap when a long block is split.
   * - ``RAG_INDEX_MAX_CHUNKS``
     - ``400``
     - Above this, chunks are made wider.
   * - ``RAG_DOCUMENT_CHAR_BUDGET``
     - ``12000`` (min 2000)
     - Document characters per model call. Applies even when RAG is off.
   * - ``RAG_REFERENCE_TOP_K``
     - ``6``
     - Most reference passages per extraction.
   * - ``RAG_REFERENCE_QUERIES``
     - ``4``
     - Chunks used as search queries, least certain first.
   * - ``RAG_REFERENCE_MIN_SIMILARITY``
     - ``0.85``
     - Minimum cosine similarity. Not yet calibrated on real data.
   * - ``RAG_REFERENCE_CHAR_BUDGET``
     - ``4000``
     - Characters allowed for all references. The best passage is always kept.
   * - ``RAG_MAX_PASSAGES_PER_PDF``
     - ``2``
     - Most passages from one source document.

Compose variables
-----------------

.. list-table::
   :header-rows: 1
   :widths: 38 34 28

   * - Variable
     - Default
     - Purpose
   * - ``DB_EXTERNAL_PORT``
     - ``5432``
     - Published database port
   * - ``BACKEND_EXTERNAL_PORT``
     - ``8000``
     - Published API port
   * - ``FRONTEND_EXTERNAL_PORT``
     - ``3000``
     - Published web port
   * - ``LLAMA_EXTERNAL_PORT``
     - ``8080``
     - Published llama.cpp port
   * - ``POSTGRES_IMAGE``
     - ``pgvector/pgvector:pg16``
     - Must include pgvector
   * - ``LLAMA_IMAGE``
     - ``ghcr.io/ggml-org/llama.cpp:server``
     - Use ``:server-cuda`` for NVIDIA
   * - ``LLAMA_MODEL_PATH_IN_CONTAINER``
     - ``/models/qwen3.5-4b-q4_k_m.gguf``
     - Model loaded by llama.cpp
   * - ``LLAMA_CTX_SIZE``
     - ``16384``
     - Context window
   * - ``LLAMA_N_GPU_LAYERS``
     - ``0``
     - Layers on the GPU (``-1`` for all)
   * - ``LLAMA_CACHE_RAM``
     - ``1024``
     - Prompt cache in RAM, in MiB. llama.cpp's own default (8 GB) can exhaust a Docker VM and get the server killed.
   * - ``BACKEND_IMAGE``, ``FRONTEND_IMAGE``
     - ``pdf-llm-*:latest``
     - Image names
   * - ``COMPOSE_FILE``
     - unset
     - Add the GPU override file (set in ``.env.example``)

Frontend
--------

``VITE_API_URL`` is the public address of the API, without a path. It is
**compiled into the browser bundle at build time**, from
``frontend/.env.local``. Changing it in the root ``.env`` has no effect. Edit
``frontend/.env.local`` and rebuild the frontend.

``VITE_APP_NAME`` and ``VITE_APP_VERSION`` are written by the scripts, but the
application does not read them.

Runtime model settings
----------------------

The JSON file at ``LLM_CONFIG_PATH``:

.. code-block:: json

   {
     "model_path": "models/Qwen3.5-4B",
     "model_name": "qwen3.5-4b-q4_k_m.gguf",
     "max_memory_mb": 8192,
     "ocr_language": "fr",
     "extraction_prompt": "Extract useful information ...\n\nPDF TEXT:\n{text}",
     "max_pdf_files_per_upload": 10
   }

An unreadable or invalid file is silently ignored and defaults are used. Docker
and a host-run backend keep **separate** copies of this file.
