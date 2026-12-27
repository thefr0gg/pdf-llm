HTTP API
========

The running backend publishes the exact schema at ``/openapi.json`` and an
interactive reference at ``/docs``.

Conventions
-----------

* Base address in the examples: ``http://localhost:8000``.
* Authentication uses the ``access_token`` cookie set by sign-in. Bearer tokens
  are not accepted.
* Bodies are JSON unless marked multipart.
* Errors have the form ``{"detail": "..."}``; validation errors (``422``) may
  return a list in ``detail``.

Access levels used below: **Public**, **User** (signed in), **Owner**,
**Reviewer** (includes administrators), **Admin**.

Walkthrough
-----------

.. code-block:: powershell

   # Sign in and keep the cookies
   curl.exe -c cookies.txt -H "Content-Type: application/json" `
     --data-binary '{\"matricule\":\"admin\",\"password\":\"your-password\"}' `
     http://localhost:8000/api/v1/auth/login

   # Upload; note the returned "id"
   curl.exe -b cookies.txt -F "file=@C:\docs\sample.pdf" `
     http://localhost:8000/api/v1/pdfs

   # Extract
   curl.exe -b cookies.txt -X POST `
     http://localhost:8000/api/v1/pdfs/<pdf_id>/extract

   # Extract with instructions for this document only
   curl.exe -b cookies.txt -H "Content-Type: application/json" `
     --data-binary '{\"custom_prompt\":\"List every VAT rate.\"}' `
     http://localhost:8000/api/v1/pdfs/<pdf_id>/extract

The cookie file grants access to your account; delete it afterwards.

Health
------

``GET /api/v1/`` (Public) returns ``{"status_code": 200}``. Limited to 10
requests per 5 seconds.

Authentication
--------------

Prefix ``/api/v1/auth``.

.. list-table::
   :header-rows: 1
   :widths: 34 14 52

   * - Request
     - Access
     - Behaviour
   * - ``POST /login``
     - Public
     - ``{matricule, password}``. Sets cookies. 10 per minute.
   * - ``POST /refresh``
     - Cookie
     - Rotates the refresh token and sets new cookies.
   * - ``POST /logout``
     - Public
     - Revokes the refresh token and clears cookies.
   * - ``GET /me``
     - User
     - Current account.
   * - ``POST /password``
     - User
     - ``{old_password, new_password}``. Signs out all sessions.
   * - ``GET /sessions``
     - User
     - Active sessions, with ``is_current``.
   * - ``DELETE /sessions/{token_id}``
     - User
     - Revokes one own session.
   * - ``DELETE /sessions``
     - User
     - Revokes all own sessions.

Account object:

.. code-block:: json

   {"matricule": "E1234", "first_name": "Ada", "family_name": "Martin",
    "is_active": true, "scopes": "reviewer",
    "created_at": "2026-12-27T09:00:00Z"}

Users
-----

Prefix ``/api/v1/users``.

.. list-table::
   :header-rows: 1
   :widths: 34 14 52

   * - Request
     - Access
     - Behaviour
   * - ``POST /``
     - Admin
     - ``{matricule, password, first_name?, family_name?, is_active?,
       is_admin?, is_reviewer?}``
   * - ``GET /?limit=20&offset=0``
     - Admin
     - ``{items, total, limit, offset}``
   * - ``GET /{matricule}``
     - Self, Admin
     - One account.
   * - ``PATCH /{matricule}``
     - Admin
     - ``{matricule?, first_name?, family_name?, is_active?, is_reviewer?, is_admin?,
       new_password?}``
   * - ``DELETE /{matricule}``
     - Admin
     - Returns ``204`` and removes the account's documents, files, sessions, and
       sign-in history. ``403`` for administrators.

Documents
---------

Prefix ``/api/v1/pdfs``.

.. list-table::
   :header-rows: 1
   :widths: 40 14 46

   * - Request
     - Access
     - Behaviour
   * - ``POST`` (no suffix)
     - User
     - Multipart ``file``. ``201``, or ``200`` with ``duplicate: true``.
   * - ``POST /batch``
     - User
     - Multipart ``files``. Returns ``{results: [{filename, pdf, error}]}``.
   * - ``GET /upload-limit``
     - User
     - ``{max_files_per_upload}``
   * - ``GET`` (no suffix)
     - User
     - Own documents.
   * - ``GET /overview``
     - User
     - Paged list and totals. ``limit`` 1–100 (10), ``offset``, ``search``,
       ``user_id``. Admins see all users, others only themselves. Items carry
       ``status`` (``not_extracted``, ``pending``, ``verified``), totalled in
       ``status_counts``.
   * - ``GET /{pdf_id}``
     - Owner, Reviewer
     - Download the file.
   * - ``GET /{pdf_id}/pages/{n}``
     - Owner, Reviewer
     - Page ``n`` (from 1) as PNG at 200 dpi. Cached privately for one hour.
   * - ``DELETE /{pdf_id}``
     - Owner, Admin
     - ``204``. Removes file, extractions, and chunks.
   * - ``POST /{pdf_id}/extract``
     - Owner
     - Optional ``{custom_prompt}`` (up to 2,000 characters).
   * - ``GET /{pdf_id}/extractions``
     - Owner, Reviewer
     - All extractions, newest first.
   * - ``GET /review-queue?reviewed=false``
     - Reviewer
     - Latest extraction per document, up to 100.
   * - ``GET /review-overview``
     - Reviewer
     - Pending and own-reviewed totals, the 10 longest-waiting documents, and
       the caller's 10 latest reviews.
   * - ``PUT /{pdf_id}/extractions/{extraction_id}/review``
     - Reviewer
     - Body is a complete analysis object, plus optional ``corrected_pages`` (the
       text of every page). Returns the extraction.

Upload rules: ``.pdf`` name, PDF signature, at most ``PDF_MAX_BYTES``.
Duplicates are detected per user by SHA-256. Both upload routes answer ``403``
to a reviewer who is not also an administrator.

An extraction response contains the columns in :doc:`data_model`. ``analysis``
and ``corrected_analysis`` are **strings containing JSON**; parse them, and
prefer ``corrected_analysis`` when it is not null.

Review queue entry:

.. code-block:: json

   {"pdf_id": "…", "extraction_id": "…", "original_name": "invoice.pdf",
    "uploader_name": "Ada Martin", "extracted_at": "2026-12-27T09:00:00Z",
    "reviewed_by": null, "reviewed_at": null}

.. _extraction-progress-websocket:

Extraction progress
-------------------

``WS /api/v1/pdfs/{pdf_id}/extraction-progress/ws`` (Owner). The cookie
authenticates the handshake. A snapshot is sent immediately, then each change:

.. code-block:: json

   {"type": "progress", "pdf_id": "…", "status": "running", "stage": "ocr",
    "current_page": 2, "total_pages": 5}

``status`` is ``idle``, ``running``, ``completed``, or ``failed``. ``stage`` is
one of ``reading_pdf``, ``initializing_ocr``, ``ocr``, ``preparing_text``,
``retrieval``, ``llm``, ``indexing``, ``saving``, or null. The server closes
after ``completed`` or ``failed``.

.. list-table::
   :header-rows: 1
   :widths: 20 80

   * - Close code
     - Meaning
   * - ``4401``
     - Missing or expired cookie
   * - ``4403``
     - Inactive account
   * - ``4404``
     - Document not found or not yours
   * - ``1008``
     - Origin not in ``CORS_ORIGINS``

Model administration
--------------------

Prefix ``/api/v1/llm``. All routes are Admin only.

.. list-table::
   :header-rows: 1
   :widths: 30 70

   * - Request
     - Behaviour
   * - ``GET /installed-models``
     - ``{models: [...]}`` from llama.cpp.
   * - ``POST /model-files``
     - Multipart ``files``: 1–32 GGUF files.
   * - ``GET /config``
     - Runtime model settings.
   * - ``PUT /config``
     - ``model_path`` and ``model_name`` are required. **Omitted fields return to
       their defaults**, so send the whole object.
   * - ``GET /hf-token``
     - The token in clear text.
   * - ``PUT /hf-token``
     - ``{hf_token}``. Updates memory and a local ``.env`` if the backend can
       see one; in Compose the change does not survive a restart.

RAG transfer
------------

Prefix ``/api/v1/rag``. All routes are Admin only. See :ref:`moving-rag-data`.

.. list-table::
   :header-rows: 1
   :widths: 30 70

   * - Request
     - Behaviour
   * - ``GET /export``
     - Downloads ``{format, version, exported_at, skipped, records}``; each
       record is ``{sha256, name, record}``. ``skipped`` counts verified
       documents that could not be included.
   * - ``GET /imported``
     - ``{documents, last_imported_at}``
   * - ``POST /import``
     - Multipart ``file``: an export. Returns ``{added, replaced}``. 413 over
       50 MB, 422 if it is not an export file; on failure nothing changes.
   * - ``DELETE /imported``
     - Removes every imported record. 204.

Generation endpoints
--------------------

These use the in-process Transformers model and require **no authentication**.

.. list-table::
   :header-rows: 1
   :widths: 34 66

   * - Request
     - Behaviour
   * - ``GET /v1/models``
     - Models reported by llama.cpp.
   * - ``POST /v1/chat/completions``
     - ``{messages, temperature?, top_p?, max_tokens?, stream?}``
   * - ``POST /v1/completions``
     - ``{prompt, temperature?, top_p?, max_tokens?}``

``usage`` token counts are always zero on these endpoints.

Status codes
------------

.. list-table::
   :header-rows: 1
   :widths: 14 86

   * - Code
     - Meaning
   * - ``400``
     - Invalid upload, matricule already used, or invalid settings
   * - ``401``
     - Not signed in, wrong credentials, or revoked refresh token
   * - ``403``
     - Inactive account or missing role
   * - ``404``
     - Not found, or not visible to you
   * - ``409``
     - Model file already exists
   * - ``413``
     - Model file too large
   * - ``422``
     - Invalid request, unreadable PDF, no text found, or a size limit
   * - ``429``
     - Rate limit (see ``Retry-After``), or too many extractions in progress
   * - ``500``
     - Unexpected error, save failure, or local generation failure
   * - ``502``
     - OCR or language model failure
   * - ``503``
     - No model configured for generation endpoints
   * - ``504``
     - Language model timeout
   * - ``507``
     - Model file could not be stored
