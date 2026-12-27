Troubleshooting
===============

Start with the logs:

.. code-block:: powershell

   docker compose ps
   docker compose logs -f backend
   docker compose logs -f llama

Startup
-------

``Database connection failed``
    Check that ``db`` is healthy and the ``DB_*`` values are right. Use
    ``DB_HOST=db`` in Compose and ``localhost`` on the host. A password changed
    after the volume was created is not applied to PostgreSQL.

``Database migration failed``
    Read the Alembic error above the message. A message about the ``vector``
    extension means the database image lacks pgvector; use
    ``pgvector/pgvector:pg16``.

llama.cpp keeps restarting
    Check that the file named by ``LLAMA_MODEL_PATH_IN_CONTAINER`` exists in
    ``models/gguf``. Out-of-memory errors mean a smaller model or
    ``LLAMA_CTX_SIZE`` is needed.

Signing in
----------

The browser shows a CORS error, or sign-in does nothing
    ``CORS_ORIGINS`` must contain the exact web address, including the port
    (``http://localhost:3000`` for Compose). Recreate the backend afterwards.

The web page cannot reach the server
    The API address is built into the frontend. Fix ``frontend/.env.local`` and
    rebuild.

Signed out immediately
    With ``COOKIE_SECURE=true`` the site must use HTTPS. The web and API
    addresses must also be same-site: do not mix ``localhost`` and
    ``127.0.0.1``.

``429 Too Many Requests``
    Wait for the time in ``Retry-After``. For "extractions in progress", wait
    for one to finish or ask an administrator to raise the limit.

Extraction
----------

.. list-table::
   :header-rows: 1
   :widths: 42 58

   * - Message or status
     - Cause and action
   * - ``404 PDF not found``
     - Only the owner can extract a document.
   * - ``422 Could not read PDF``
     - Damaged or password-protected file.
   * - ``422 ... pages; the limit is``, ``too large``, ``too much text``
     - The document exceeds a size limit. Split it, or raise
       ``PDF_MAX_PAGES``, ``PDF_MAX_PAGE_PIXELS``, or
       ``LLM_MAX_DOCUMENT_PARTS``.
   * - ``422 OCR did not detect any text``
     - Check scan quality, rotation, and OCR language.
   * - ``502 PDF OCR failed``
     - See the backend log; often missing OCR weights offline.
   * - ``502 LLM inference failed``
     - llama.cpp is down or still loading, or ``LLM_BASE_URL`` or the model ID
       is wrong.
   * - ``502 ... empty answer``
     - Check the model and its reasoning settings.
   * - ``502 ... answer was cut off``
     - Lower ``RAG_DOCUMENT_CHAR_BUDGET`` or raise ``LLAMA_CTX_SIZE``. The
       backend already retries once.
   * - ``502 ... did not match the required ... format``
     - The server did not enforce the JSON schema. Use a current llama.cpp.
   * - ``504``
     - No output within ``LLM_TIMEOUT_SECONDS``.

Extraction is very slow
    Confirm the GPU is used (:ref:`gpu-inference`). The first extraction after a
    start also loads OCR and embedding models.

Retrieval finds nothing
    Retrieval failures do not fail an extraction; look for ``PDF RAG retrieval
    failed``. After changing the embedding model, re-index. A high
    ``RAG_REFERENCE_MIN_SIMILARITY`` can also exclude everything.

OCR errors
----------

``libGL.so.1: cannot open shared object file``
    Rebuild the image: ``docker compose build --no-cache backend``.

``PDX has already been initialized``
    The backend clears stale state and retries. If it persists, remove only the
    OCR cache volume (find it with ``docker volume ls``), then warm up again. Do
    not use ``docker compose down -v``, which deletes your data.

Uploads
-------

PDF rejected
    The name must end in ``.pdf``, the content must be a PDF, and the size must
    be within ``PDF_MAX_BYTES``.

Model upload ``409`` / ``413`` / ``507``
    A file with that name exists / the file is too large / the server could not
    write it. For ``507`` check free space and permissions. Uploads also need a
    filesystem that supports hard links.
