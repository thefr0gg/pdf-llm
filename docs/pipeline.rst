PDF Extraction Pipeline
=======================

Request flow
------------

``POST /api/v1/pdfs/{pdf_id}/extract`` performs these steps:

1. Verifies that the authenticated user owns the PDF record and that the file
   still exists in ``PDF_STORAGE_DIR``.
2. Reads the PDF page count with ``pypdf``.
3. Renders each page to an image with ``pypdfium2`` and runs PaddleOCR.
4. Stores each page's recognized text and raw PaddleOCR prediction JSON in the
   result. Temporary image paths are removed from stored prediction JSON.
5. When RAG is enabled (``RAG_ENABLED=true``), chunks the per-page OCR text,
   embeds every chunk with the configured sentence-transformers model, selects
   the most representative chunks within ``RAG_DOCUMENT_CHAR_BUDGET``
   characters, and retrieves similar passages from the pgvector corpus
   (``pdf_text_chunks``) using cosine distance, excluding the PDF being
   extracted. Reference passages from previously processed documents are
   prepended to the prompt under ``REFERENCE PASSAGES`` and a system-prompt
   addendum instructs the model to use them only to clarify unclear text,
   never as a source of facts. When RAG is disabled or unavailable, the
   plain OCR text truncated to 16,000 characters is used instead.
6. Joins the OCR text in page order. The text passed to the LLM and the
   ``extracted_text`` stored in history are limited to the first 16,000
   characters (or the RAG-selected text plus references). ``extracted_text_chars``
   records the full OCR character count before truncation.
7. Sends a chat-completion request to ``LLM_BASE_URL`` with the configured
   ``model_name``, extraction prompt, a 2,048-token output limit, and a
   constrained JSON response schema.
8. Validates and normalizes the model response against the extraction schema.
   Invalid or empty responses fail the request and are not saved.
9. When RAG was used, the document's fresh chunks and embeddings replace the
   earlier corpus rows for this PDF, so later extractions can retrieve them.
   Indexing is best-effort: an indexing failure never fails an otherwise
   successful extraction.
10. Saves a valid result and its metrics as a ``pdf_extractions`` row, including
    RAG observability metrics (reference count, reference documents, indexed
    chunks, RAG duration).

OCR is run on every page, including digitally generated PDFs. There is no
separate embedded-text extraction path that bypasses OCR.

LLM routing
-----------

The PDF extraction endpoint calls ``{LLM_BASE_URL}/chat/completions``. In the
default Compose stack this is ``http://llama:8080/v1/chat/completions``. The
configured ``model_name`` must be accepted by that server; use the installed
model-ID endpoint to confirm it.

PDF responses use a fixed schema with ``document_type``, ``title``, ``summary``,
``parties``, ``dates``, ``amounts``, ``identifiers``, and ``key_values``.
The backend sends this schema to llama.cpp as a constrained JSON response
format, then validates and pretty-prints the result before saving it. The
administrator's extraction prompt can guide which information to prioritize,
but cannot change the response shape. Qwen 3 models are requested with thinking
disabled for this extraction task.

The backend's own ``/v1/chat/completions`` and ``/v1/completions`` endpoints
instead use a lazily loaded Transformers model at ``model_path``. That path
must be accessible to the backend process or resolvable as a model repository.
Changing ``model_path`` does not change the GGUF loaded by the separate
llama.cpp container.

Stored records
--------------

Uploaded PDF bytes are stored in ``PDF_STORAGE_DIR``. Their database records
include the owner, original name, byte size, content type, SHA-256 digest, and
upload timestamp. The SHA-256 uniqueness check is per user; identical bytes
uploaded by different users create different records.

Each successful extraction is saved independently. Re-running extraction
creates another history row rather than replacing an earlier result. Rows
include:

* OCR text, raw per-page OCR JSON, LLM response text, page count, and timestamp.
* PDF byte size and total, OCR, and LLM processing durations in milliseconds.
* OCR language, configured LLM model name, text/output character counts, and
  prompt/completion token counts when the LLM server returns usage metadata.
* OCR-stage backend process CPU time, sampled peak resident memory (RSS), and
  the increase from the process memory baseline at OCR start.

The total duration starts before PDF parsing and ends after the LLM response;
it excludes the database write. The OCR duration includes OCR pipeline startup
on the first call for a language. Later calls may be faster when the pipeline
is already initialized.

Resource values describe the backend process during the OCR stage, not total
host usage or resources consumed by the separately configured LLM server.
Peak RSS is sampled every 100 milliseconds, so very brief memory spikes may be
missed. CPU time is process-wide; concurrent requests in the same worker can
contribute to it. Older extraction rows have null resource metrics.

Only successful extractions are stored in history. If parsing, OCR, LLM
inference, or persistence fails, the request returns an error and does not
create a completed extraction record. Existing history rows created before
metrics were added have ``null`` metric values; the UI can still display the
PDF size from the parent upload record.

Migrations and persistence
--------------------------

At startup, ``DatabaseHandler`` connects to PostgreSQL, detects the legacy
schema when necessary, and runs Alembic migrations through ``head`` before the
application accepts requests. The migration files are in ``backend/alembic``.
Do not delete or edit the PostgreSQL data volume to apply a migration.

In Compose:

* ``pgdata`` stores PostgreSQL data.
* ``pdf_uploads`` stores uploaded PDF bytes.
* ``llm_data`` stores the runtime LLM configuration.
* ``paddleocr_cache`` stores PaddleX/PaddleOCR weights.
* ``models/gguf`` on the host stores uploaded/downloaded GGUF files.

Back up both PostgreSQL and the PDF storage volume. The database references
files by stored name; a database backup without the corresponding files is not
a complete backup.
