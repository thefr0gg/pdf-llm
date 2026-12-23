Using the Backend
=================

Base URL and API reference
--------------------------

Examples below use ``http://localhost:8000``. The running service also exposes
Swagger UI at ``http://localhost:8000/docs`` and OpenAPI JSON at
``http://localhost:8000/openapi.json``.

Using the web interface
-----------------------

Open the frontend at ``http://localhost:3000`` in the Docker Compose
deployment, or ``http://localhost:5173`` when running the frontend separately.
Sign in with an account created by an administrator or through public
registration.

The **Documents** page is the main PDF workflow: upload one or more PDFs,
review per-file upload results, and use **Extract all** to process the files
uploaded during the current page session. Open a PDF's history to inspect
previous successful extractions, download the original, or delete it and its
history. Batch size is controlled by the administrator's Model settings.

The **Overview** page summarizes uploads and extraction activity. Regular users
see their own PDFs; administrators can search and filter uploads across users,
inspect the latest extraction metrics, and review a PDF's extraction history.
Administrators also have **Users** for account administration and **Model** for
LLM/OCR settings and GGUF uploads. Uploading a GGUF file does not activate it;
see :doc:`configuration` and :doc:`api` for model routing and activation.

In **Settings**, users can change the appearance, update their password, and
review or revoke active sessions. Changing a password signs out all sessions.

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

The Documents page also supports selecting multiple PDFs at once. Its default
batch limit is 10; administrators can change the maximum in the Models tab.
The API accepts repeated multipart ``files`` fields:

.. code-block:: powershell

   curl.exe -b .cookies.txt -c .cookies.txt `
     -F "files=@C:\path\to\first.pdf" `
     -F "files=@C:\path\to\second.pdf" `
     http://localhost:8000/api/v1/pdfs/batch

The batch response reports success or an error for each file, so a failed file
does not discard other successful uploads. In the Documents page, use
**Extract all** to process the PDFs uploaded during the current page session.
They are extracted sequentially and each successful result is saved in history.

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

The ``analysis`` field is a pretty-printed JSON string with this fixed shape:

.. code-block:: json

   {
     "document_type": "invoice",
     "title": "Invoice 1042",
     "summary": "Invoice for consulting services.",
     "parties": [
       {"name": "Example Ltd", "role": "issuer"},
       {"name": "Taylor Smith", "role": "customer"}
     ],
     "dates": [
       {"label": "Issue date", "value": "2025-02-14"}
     ],
     "amounts": [
       {"label": "Total", "value": "125.00", "currency": "EUR"}
     ],
     "identifiers": [
       {"type": "Invoice number", "value": "1042"}
     ],
     "key_values": [
       {"label": "Payment terms", "value": "Net 30"}
     ]
   }

``analysis`` is a string containing this JSON object; API clients should parse
the string before reading fields. Every top-level key is required:

* ``document_type``, ``title``, and ``summary`` are strings or ``null``.
* ``parties`` is an array of objects with ``name`` (string) and ``role``
  (string or ``null``). It can contain people and organizations.
* ``dates`` is an array of objects with ``label`` and ``value`` strings.
  Values preserve the date as recognized from the document; they are not
  guaranteed to use a normalized date format.
* ``amounts`` is an array of objects with ``label`` and ``value`` strings and
  ``currency`` (string or ``null``). The value preserves the amount as
  recognized; a currency is supplied when it can be identified.
* ``identifiers`` is an array of objects with ``type`` and ``value`` strings.
* ``key_values`` is an array of objects with ``label`` and ``value`` strings
  for other useful facts that do not fit the dedicated collections.

Collections without entries are empty arrays. Do not omit top-level keys or
item properties, even when their value is unknown. The generation request uses
the schema as a constrained JSON response format, and the backend validates
the result before saving it. A response that is empty or does not match the
schema fails the extraction instead of creating a history entry.

The UI displays the parsed values in grouped sections by default. Expand
**Show raw LLM JSON** to inspect or copy the serialized response. Older saved
responses that predate this schema are shown as generic fields.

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
the LLM to prioritize relevant information. The fixed extraction schema is
enforced separately, so a custom prompt cannot alter the response structure.

Manage sessions and accounts
----------------------------

Use ``POST /api/v1/auth/refresh`` to rotate a refresh cookie,
``POST /api/v1/auth/logout`` to clear/revoke it, and
``POST /api/v1/auth/password`` to change the current user's password. Session
list/revoke endpoints are available under ``/api/v1/auth/sessions``.

Administrators can create, list, update, and delete accounts under
``/api/v1/users``. Regular users may view their own account but cannot manage
other accounts.
