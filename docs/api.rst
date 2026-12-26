HTTP API
========

Interactive schema
------------------

The backend publishes the complete generated schema at ``/openapi.json`` and
Swagger UI at ``/docs``. Use these endpoints to inspect exact response schemas
for the version currently running.

Unless noted otherwise, protected routes require the HTTP-only
``access_token`` cookie established by ``POST /api/v1/auth/login``. The backend
does not accept a bearer token in place of that cookie.

Health and status
-----------------

``GET /api/v1/`` returns ``{"status_code": 200}``. This route is rate-limited to
10 requests every 5 seconds per client/path. It is a basic process response,
not a full dependency-readiness check.

Authentication: ``/api/v1/auth``
--------------------------------

.. list-table::
   :header-rows: 1
   :widths: 35 25 40

   * - Method and path
     - Access
     - Behavior
   * - ``POST /register``
     - Public
     - Creates a regular user; limited to 5 requests per minute.
   * - ``POST /login``
     - Public
     - Checks credentials and sets access/refresh cookies; limited to 10
       requests per minute.
   * - ``POST /logout``
     - Public
     - Revokes the refresh token when possible and clears cookies.
   * - ``POST /refresh``
     - Refresh cookie
     - Rotates the refresh token and issues new cookies.
   * - ``POST /password``
     - Signed-in user
     - Changes the current user's password and invalidates their sessions.
   * - ``GET /me``
     - Signed-in user
     - Returns the current account.
   * - ``GET /sessions``
     - Signed-in user
     - Lists the current user's active sessions.
   * - ``DELETE /sessions/{token_id}``
     - Signed-in user
     - Revokes one of the current user's sessions.
   * - ``DELETE /sessions``
     - Signed-in user
     - Revokes all of the current user's sessions.

Registration requires a ``matricule`` and a password of 8 to 128 characters.
Registration creates a non-admin account.

Users: ``/api/v1/users``
------------------------

.. list-table::
   :header-rows: 1
   :widths: 35 25 40

   * - Method and path
     - Access
     - Behavior
   * - ``POST /``
     - Administrator
     - Creates an account. ``is_admin`` optionally grants administrator scope.
   * - ``GET /?limit=20&offset=0``
     - Administrator
     - Returns paginated accounts.
   * - ``GET /{matricule}``
     - Account owner or administrator
     - Returns one account.
   * - ``PATCH /{matricule}``
     - Account owner or administrator
     - Updates allowed account fields. Sensitive account changes are
       administrator-only; use the auth password route for self-service password
       changes.
   * - ``DELETE /{matricule}``
     - Administrator
     - Deletes the account and dependent database records. Uploaded PDF files
       may remain in ``PDF_STORAGE_DIR``; delete a user's PDFs before deleting
       the account if those files must also be removed.

PDFs: ``/api/v1/pdfs``
----------------------

All PDF endpoints require a signed-in user. Standard users see only their own
PDF records. Administrators can use the overview endpoint to view all users'
uploads and can inspect extraction history for any PDF.

.. list-table::
   :header-rows: 1
   :widths: 35 25 40

   * - Method and path
     - Body
     - Behavior
   * - ``POST /``
     - Multipart ``file``
     - Stores a PDF. Returns 201 for a new upload or 200 with
       ``duplicate=true`` when that user already uploaded identical bytes.
   * - ``POST /batch``
     - Multipart ``files`` (up to the configured per-upload maximum)
     - Uploads multiple PDFs and returns an individual success or error result
       for each file. The default maximum is 10 and administrators can change
       it in the Models tab.
   * - ``GET /upload-limit``
     - —
     - Returns the current maximum number of PDFs accepted by ``POST /batch``.
   * - ``GET /``
     - —
     - Lists the current user's uploaded PDFs.
   * - ``GET /overview``
     - Query: ``limit`` (1–100, default 10), ``offset`` (default 0), optional
       ``search`` and ``user_id``
     - Returns a paginated upload overview, total PDF count and storage,
       matching-result count, and per-user upload counts. Administrators see
       all users; standard users see only their own uploads. Each row includes
       uploader identity and admin status, plus metrics from the latest
       extraction: OCR duration and average PaddleOCR recognition confidence
       (the mean of available ``rec_scores``), process CPU time, and peak RSS
       memory. Search matches PDF filenames; ``user_id`` filters by uploader
       matricule.
   * - ``POST /{pdf_id}/extract``
     - —
     - OCRs the PDF, calls the configured LLM, and saves a successful run.
   * - ``WS /{pdf_id}/extraction-progress/ws``
     - —
     - Streams extraction pipeline progress for one PDF. The connection uses
       the ``access_token`` cookie, verifies PDF ownership once during the
       handshake, and immediately sends the current progress snapshot. See
       :ref:`extraction-progress-websocket` for the message format.
   * - ``GET /{pdf_id}/extractions``
     - —
     - Lists successful extraction-history entries, newest first. The PDF owner
       or an administrator may access these results.
   * - ``GET /{pdf_id}``
     - —
     - Downloads the original PDF.
   * - ``DELETE /{pdf_id}``
     - —
     - Deletes the original PDF and its extraction history. Users may delete
       their own PDFs; administrators may delete any user's PDF.

An upload must have a ``.pdf`` filename, start with the PDF signature, and not
exceed ``PDF_MAX_BYTES`` (25 MiB by default). Duplicate detection is based on
the SHA-256 of exact file bytes and is scoped to the uploading user.

.. _extraction-progress-websocket:

Extraction progress WebSocket
-----------------------------

``WS /api/v1/pdfs/{pdf_id}/extraction-progress/ws`` pushes extraction status
instead of requiring repeated HTTP polling. Browsers authenticate with the
same HTTP-only ``access_token`` cookie used by the REST API, and the server
verifies ownership before subscribing the connection. The server sends an
initial snapshot immediately, then one message for every pipeline update::

    {
      "type": "progress",
      "pdf_id": "<uuid>",
      "status": "idle | running | completed | failed",
      "stage": "reading_pdf | initializing_ocr | ocr | preparing_text | llm | saving | null",
      "current_page": 1,
      "total_pages": 5
    }

Only ``running`` snapshots are retained for later subscribers. ``completed``
and ``failed`` are terminal events sent to currently connected clients before
the server closes the socket; a reconnect after completion therefore receives
an ``idle`` snapshot. The connection is rejected with close code ``4401`` when
the cookie is missing or expired, ``4403`` for an inactive account, ``4404``
when the PDF is missing or not owned by the user, and ``1008`` for a browser
origin outside ``CORS_ORIGINS``. Progress uses an in-process broker, matching
the single-Uvicorn-worker deployment; multi-process deployments would require
an external pub/sub transport.

LLM discovery and administration
--------------------------------

``GET /v1/models`` queries ``LLM_BASE_URL`` and returns the model IDs reported
by that OpenAI-compatible server.

The following configuration and file-management endpoints require an
administrator cookie:

.. list-table::
   :header-rows: 1
   :widths: 40 25 35

   * - Method and path
     - Body
     - Behavior
   * - ``GET /api/v1/llm/installed-models``
     - —
     - Lists model IDs returned by the configured llama.cpp endpoint.
   * - ``POST /api/v1/llm/model-files``
     - Multipart ``files``
     - Stores 1 to 32 GGUF files. Per-file size is limited by
       ``LLM_MODEL_UPLOAD_MAX_GB`` (24 GiB by default).
   * - ``GET /api/v1/llm/config``
     - —
     - Reads persisted runtime model configuration.
   * - ``PUT /api/v1/llm/config``
     - JSON
     - Updates model path/name, memory setting, OCR language, and extraction
       prompt.
   * - ``GET /api/v1/llm/hf-token``
     - —
     - Reads the configured Hugging Face token.
   * - ``PUT /api/v1/llm/hf-token``
     - JSON ``{"hf_token":"..."}``
     - Updates the runtime token and attempts to update a local ``.env`` file.

Model files must have a plain ``.gguf`` filename, start with the GGUF magic
header, and not conflict with an existing filename. Uploading does not restart
llama.cpp or select a model. See :doc:`usage`.

OpenAI-compatible generation routes
------------------------------------

The backend also exposes:

* ``POST /v1/chat/completions``
* ``POST /v1/completions``

These routes load the in-process Transformers model configured by
``model_path``. They are distinct from the PDF pipeline, which sends requests
to ``LLM_BASE_URL``. No authentication dependency is attached to these
generation routes or to ``GET /v1/models``. Restrict access at the network
boundary if they must not be public.

Common error responses
----------------------

Errors use FastAPI's JSON ``detail`` response. Common status codes include:

* ``400``: invalid upload, duplicate matricule, or invalid configuration.
* ``401``: missing/invalid login cookie or credentials.
* ``403``: inactive account or insufficient permissions.
* ``404``: PDF, account, or session not found (or not owned by the caller).
* ``409``: a GGUF filename already exists.
* ``413``: a GGUF file exceeds its configured per-file limit.
* ``422``: invalid request data, unreadable PDF, or OCR found no text.
* ``429``: a rate limit was exceeded; check the ``Retry-After`` header.
* ``500``: local LLM generation or database persistence failure.
* ``502``: PDF OCR or the configured external LLM endpoint failed.
* ``503``: local model is not configured.
* ``507``: model files could not be stored, commonly because disk space is low.
