Configuration
=============

Configuration sources
---------------------

The backend reads environment variables and ``.env`` files. In the Docker
deployment, the repository-root ``.env`` is supplied to the backend container.
For local development, the backend also checks ``backend/.env`` and the
repository-root ``.env``. Process environment variables take precedence.

Compose networking uses service DNS names: ``DB_HOST=db`` and
``LLM_BASE_URL=http://llama:8080/v1``. A backend running directly on the host
normally needs ``DB_HOST=localhost`` and ``LLM_BASE_URL=http://localhost:8080/v1``.

Backend environment variables
-----------------------------

Authentication and cookies
~~~~~~~~~~~~~~~~~~~~~~~~~~

.. list-table::
   :header-rows: 1
   :widths: 28 24 48

   * - Variable
     - Default
     - Purpose
   * - ``SECRET_KEY``
     - ``CHANGE_ME``
     - JWT signing key. Set a random, private value before deployment.
   * - ``ALGORITHM``
     - ``HS256``
     - JWT signing algorithm.
   * - ``ACCESS_TOKEN_EXPIRE_MINUTES``
     - ``15``
     - Access-cookie lifetime.
   * - ``REFRESH_TOKEN_EXPIRE_DAYS``
     - ``30``
     - Refresh-cookie lifetime.
   * - ``BOOTSTRAP_ADMIN_MATRICULE``
     - empty
     - If both bootstrap settings are set, this account is created or promoted
       to an active administrator during startup.
   * - ``BOOTSTRAP_ADMIN_PASSWORD``
     - empty
     - Password used only when creating the bootstrap account. Existing
       bootstrap users are not reset to this password.
   * - ``COOKIE_SECURE``
     - ``false``
     - Set to ``true`` when the application is accessed over HTTPS. Secure
       cookies will not be sent over plain HTTP.

Database
~~~~~~~~

.. list-table::
   :header-rows: 1
   :widths: 28 24 48

   * - Variable
     - Default
     - Purpose
   * - ``DB_HOST``
     - ``localhost``
     - PostgreSQL host; Compose overrides it to ``db`` for the backend.
   * - ``DB_PORT``
     - ``5432``
     - PostgreSQL port.
   * - ``DB_NAME``
     - ``webapp``
     - Database name.
   * - ``DB_USER``
     - ``webapp``
     - Database user.
   * - ``DB_PASSWORD``
     - ``webapp``
     - Database password. Use a unique secret outside development.
   * - ``DB_CONNECT_TIMEOUT``
     - ``5``
     - Connection timeout in seconds.

PDF, OCR, and model settings
~~~~~~~~~~~~~~~~~~~~~~~~~~~~

.. list-table::
   :header-rows: 1
   :widths: 28 30 42

   * - Variable
     - Default
     - Purpose
   * - ``PDF_STORAGE_DIR``
     - ``data/pdfs``
     - Directory for uploaded PDF files. Compose mounts the ``pdf_uploads``
       volume at ``/app/data/pdfs``.
   * - ``PDF_MAX_BYTES``
     - ``26214400`` (25 MiB)
     - Maximum accepted PDF upload size.
   * - ``LLM_MODEL_PATH``
     - ``models/Qwen3.5-4B``
     - Local model path used by the backend's in-process Transformers inference
       endpoints.
   * - ``LLM_MODEL_NAME``
     - ``qwen3.5-4b``
     - Default model name in the saved LLM configuration.
   * - ``LLM_MAX_MEMORY_MB``
     - ``8192``
     - Stored with the in-process model configuration. The current Transformers
       loader does not enforce this cap; model placement uses
       ``device_map="auto"`` and available hardware.
   * - ``LLM_CONFIG_PATH``
     - ``data/llm-config.json``
     - Persistent model configuration, including the PDF extraction prompt and
       OCR language and the maximum PDFs per upload batch (10 by default,
       configurable from 1 to 100 in the Models tab).
   * - ``LLM_BASE_URL``
     - ``http://llama:8080/v1``
     - OpenAI-compatible endpoint used by PDF extraction and model discovery.
   * - ``LLM_TIMEOUT_SECONDS``
     - ``300``
     - Idle timeout in seconds for the PDF pipeline's streamed
       chat-completion request. It bounds connection time, the wait before the
       first streamed token (prompt prefill), and the gap between streamed
       chunks, rather than the total generation time.
   * - ``LLM_MODELS_DIR``
     - ``<repository>/models/gguf``
     - Directory for admin-uploaded GGUF files. Compose overrides it to
       ``/models``.
   * - ``LLM_MODEL_UPLOAD_MAX_GB``
     - ``24``
     - Per-file GGUF upload limit in GiB.
   * - ``HF_TOKEN``
     - empty
     - Hugging Face token for model downloads that require authentication.

For Compose deployments, set ``HF_TOKEN`` in the root ``.env`` and restart the
backend when necessary. The admin token endpoint attempts to update a local
``.env`` file if one exists, but Compose normally injects environment values
without mounting that file into the backend container; an API update may
therefore not survive a container restart.

RAG (retrieval-augmented extraction)
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

When ``RAG_ENABLED=true`` (the default), PDF extraction augments the prompt
with similar passages retrieved from a pgvector corpus of previously processed
documents. The backend uses PostgreSQL with the pgvector extension
(``pgvector/pgvector:pg16`` in the default Compose stack). The embedding model
weights are downloaded from Hugging Face on first use unless pre-warmed with
``scripts/download_rag_models.py``; they live in the ``llm_data`` volume under
``HF_HOME=/app/data/hf-cache``.

.. list-table::
   :header-rows: 1
   :widths: 32 18 50

   * - Variable
     - Default
     - Purpose
   * - ``RAG_ENABLED``
     - ``true``
     - Enable retrieval-augmented extraction. Set to ``false`` to fall back to
       plain truncated-text extraction.
   * - ``OCR_LOW_CONFIDENCE``
     - ``0.85``
     - OCR lines scored below this are marked as uncertain for the LLM.
   * - ``RAG_EMBEDDING_MODEL``
     - ``intfloat/multilingual-e5-small``
     - Sentence-Transformers model id or local path used to embed chunks and
       retrieval queries.
   * - ``RAG_EMBEDDING_DIMENSIONS``
     - ``384``
     - Expected vector dimension. Must match the embedding model; changing it
       requires a migration and re-indexing. After changing the model, run
       ``python -m backend.rag.reindex``.
   * - ``RAG_DEVICE``
     - ``cpu``
     - Device passed to SentenceTransformer (``cpu`` or ``cuda``).
   * - ``RAG_CHUNK_SIZE``
     - ``900``
     - Maximum characters per OCR text chunk.
   * - ``RAG_CHUNK_OVERLAP``
     - ``150``
     - Overlap between consecutive character windows when splitting long text.
   * - ``RAG_INDEX_MAX_CHUNKS``
     - ``400``
     - Maximum chunks kept for a document; larger documents are re-chunked with
       wider chunks instead of producing thousands of tiny chunks.
   * - ``RAG_DOCUMENT_CHAR_BUDGET``
     - ``12000``
     - Characters of document text per LLM call. Longer documents are split
       into parts and the results merged; nothing is dropped.
   * - ``RAG_REFERENCE_TOP_K``
     - ``6``
     - Maximum reference passages retrieved from the corpus per extraction.
   * - ``RAG_REFERENCE_QUERIES``
     - ``4``
     - Number of chunks used as retrieval queries, least certain OCR first.
   * - ``RAG_REFERENCE_MIN_SIMILARITY``
     - ``0.85``
     - Minimum cosine similarity for a retrieved passage to be included.
   * - ``RAG_REFERENCE_CHAR_BUDGET``
     - ``4000``
     - Total characters allowed across all reference passages.
   * - ``RAG_MAX_PASSAGES_PER_PDF``
     - ``2``
     - Maximum passages taken from any single source document.

Retrieval excludes the PDF currently being extracted, deduplicates across
queries, caps repetition per source document, and fits the character budget.
Indexing replaces a document's earlier corpus rows on every re-extraction and
is best-effort: an indexing failure never fails an otherwise successful
extraction. Extraction history records RAG observability metrics
(``rag_reference_count``, ``rag_reference_docs``, ``rag_indexed_chunks``,
``rag_duration_ms``).

Logging and CORS
~~~~~~~~~~~~~~~~

``CORS_ORIGINS`` is a comma-separated list of exact browser origins, including
scheme and port, for example ``http://localhost:3000,http://localhost:5173``.
The backend enables credentialed CORS requests, so do not use ``*`` as an
origin.

``ENABLE_FILE_LOGGING`` defaults to ``false``. When enabled, the backend also
writes a rotating ``webapp-template-backend.log`` in its current working
directory. Standard output logging is always enabled and is usually the
preferred choice for Docker.

PDF OCR language is taken from ``ocr_language`` in ``LLM_CONFIG_PATH``, which
is changed in the administrator Model settings. If no saved configuration
exists, the current application default is ``fr``. Do not rely on
``PDF_OCR_LANGUAGE`` in a deployment environment to select the runtime
language; use the Model settings and warm the same OCR language.

Docker Compose variables
------------------------

These variables control published ports and the service images/arguments. The
defaults are defined in ``docker-compose.yml``.

.. list-table::
   :header-rows: 1
   :widths: 35 28 37

   * - Variable
     - Default
     - Purpose
   * - ``DB_EXTERNAL_PORT``
     - ``5432``
     - Host port published for PostgreSQL.
   * - ``BACKEND_EXTERNAL_PORT``
     - ``8000``
     - Host port published for FastAPI.
   * - ``FRONTEND_EXTERNAL_PORT``
     - ``3000``
     - Host port published for the frontend.
   * - ``LLAMA_EXTERNAL_PORT``
     - ``8080``
     - Host port published for llama.cpp.
   * - ``POSTGRES_IMAGE``
     - ``postgres:16-alpine``
     - PostgreSQL image.
   * - ``LLAMA_IMAGE``
     - ``ghcr.io/ggml-org/llama.cpp:server``
     - llama.cpp image. Select the CUDA variant for a compatible GPU host.
   * - ``LLAMA_MODEL_PATH_IN_CONTAINER``
     - ``/models/qwen3.5-4b-q4_k_m.gguf``
     - GGUF path passed to llama.cpp.
   * - ``LLAMA_CTX_SIZE``
     - ``16384``
     - llama.cpp context size.
   * - ``LLAMA_N_GPU_LAYERS``
     - ``0``
     - Number of model layers offloaded to the GPU.
   * - ``BACKEND_IMAGE`` / ``FRONTEND_IMAGE``
     - Local ``pdf-llm-*-latest`` tags
     - Image names used by Compose.

The frontend API URL is compiled into the browser bundle at build time. The
deployment script writes ``frontend/.env.local`` from the configured public
backend URL. If building manually for a remote deployment, set
``VITE_API_URL`` in ``frontend/.env.local`` before ``docker compose build``.

Runtime model configuration
---------------------------

The administrator Model settings are stored as JSON at ``LLM_CONFIG_PATH``.
They include:

* ``model_path`` and ``max_memory_mb`` for the backend's local Transformers
  inference endpoints.
* ``model_name`` for requests sent by PDF extraction to ``LLM_BASE_URL``.
  Configure this to an ID returned by the installed-models endpoint.
* ``ocr_language`` and ``extraction_prompt`` for PDF processing.

These are related but distinct LLM paths. The PDF extraction pipeline sends
requests to the configured OpenAI-compatible ``LLM_BASE_URL`` (llama.cpp in
the default Compose stack). The backend's public ``/v1/chat/completions`` and
``/v1/completions`` routes use the in-process model loaded from ``model_path``.

The GGUF upload endpoint only stores files; it does not change the running
llama.cpp model. See :doc:`api` and :doc:`usage` for activation steps.
