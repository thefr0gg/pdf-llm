Using the Backend
=================

Base URL and API reference
--------------------------

Examples below use ``http://localhost:8000``. The running service also exposes
Swagger UI at ``http://localhost:8000/docs`` and OpenAPI JSON at
``http://localhost:8000/openapi.json``.

Authentication
--------------

Authentication uses HTTP-only ``access_token`` and ``refresh_token`` cookies.
The login response sets these cookies; protected endpoints expect the cookies
on subsequent requests. The examples use curl's cookie jar.

Register a regular account with ``POST /api/v1/auth/register`` or sign in with
an account created by the administrator:

.. code-block:: powershell

   curl.exe -c .cookies.txt `
     -H "Content-Type: application/json" `
     --data-binary '{"matricule":"admin","password":"replace-with-your-password"}' `
     http://localhost:8000/api/v1/auth/login

Confirm the current account:

.. code-block:: powershell

   curl.exe -b .cookies.txt http://localhost:8000/api/v1/auth/me

Keep the cookie jar private and remove it when finished. Do not put real
credentials in shell history or shared scripts.

Upload and extract a PDF
------------------------

Upload a PDF as multipart field ``file``. Replace the path with an existing
file. The file must have a ``.pdf`` filename, begin with a PDF signature, and
fit within ``PDF_MAX_BYTES``.

.. code-block:: powershell

   curl.exe -b .cookies.txt -c .cookies.txt `
     -F "file=@C:\path\to\sample.pdf" `
     http://localhost:8000/api/v1/pdfs

The response includes the PDF's ``id``, original filename, byte size,
SHA-256, upload timestamp, and a ``duplicate`` flag. Save the returned ``id``
as ``<pdf_id>``. Uploading the same bytes again for the same user returns the
existing record instead of storing a second copy.

Run OCR and LLM extraction:

.. code-block:: powershell

   curl.exe -b .cookies.txt -c .cookies.txt -X POST `
     http://localhost:8000/api/v1/pdfs/<pdf_id>/extract

A successful response contains OCR text, raw per-page OCR predictions, the
LLM analysis, page count, and operation metrics. For example, metric fields
include:

.. code-block:: json

   {
     "page_count": 3,
     "pdf_size_bytes": 382041,
     "total_duration_ms": 18420,
     "ocr_duration_ms": 10950,
     "llm_duration_ms": 7420,
     "extracted_text_chars": 2157,
     "analysis_chars": 684,
     "llm_prompt_tokens": 972,
     "llm_completion_tokens": 191,
     "llm_model": "model-id-from-llama",
     "ocr_language": "fr"
   }

The numbers above are illustrative. Token counts are ``null`` if the configured
LLM server does not report them. ``total_duration_ms`` measures PDF parsing,
OCR, and LLM response time; it does not include writing the extraction row to
the database.

Browse the user's PDFs and past successful extraction runs:

.. code-block:: powershell

   curl.exe -b .cookies.txt http://localhost:8000/api/v1/pdfs
   curl.exe -b .cookies.txt http://localhost:8000/api/v1/pdfs/<pdf_id>/extractions

Download or delete the PDF:

.. code-block:: powershell

   curl.exe -b .cookies.txt -o downloaded.pdf `
     http://localhost:8000/api/v1/pdfs/<pdf_id>
   curl.exe -b .cookies.txt -X DELETE `
     http://localhost:8000/api/v1/pdfs/<pdf_id>

Deleting a PDF also deletes its extraction-history database rows. It cannot be
undone.

Use the Models and settings APIs
--------------------------------

Administrator accounts can query the IDs currently returned by llama.cpp:

.. code-block:: powershell

   curl.exe -b .cookies.txt `
     http://localhost:8000/api/v1/llm/installed-models

The Models page's offline upload workflow stores one or more GGUF files in the
configured model directory. Uploaded files are **not** activated automatically.
To activate one, set ``LLAMA_MODEL_PATH_IN_CONTAINER`` to its path under
``/models`` and recreate the llama.cpp service:

.. code-block:: powershell

   docker compose up -d --force-recreate llama

For a model that requires a projector file, add the appropriate
``--mmproj /models/<projector-file>`` argument to the llama.cpp command in
``docker-compose.yml`` as well. Refresh installed model IDs after the server
finishes loading, then set the PDF pipeline's ``model_name`` to the ID it
returns.

The Model settings API also accepts ``model_path``, ``model_name``,
``max_memory_mb``, ``ocr_language``, and ``extraction_prompt``. The prompt asks
the LLM for JSON, but the backend returns the model's response as text and does
not validate that it is parseable JSON.

Manage sessions and accounts
----------------------------

Use ``POST /api/v1/auth/refresh`` to rotate a refresh cookie,
``POST /api/v1/auth/logout`` to clear/revoke it, and
``POST /api/v1/auth/password`` to change the current user's password. Session
list/revoke endpoints are available under ``/api/v1/auth/sessions``.

Administrators can create, list, update, and delete accounts under
``/api/v1/users``. Regular users may view their own account but cannot manage
other accounts.
