Realistic Expectations
======================

Extraction quality
------------------

OCR quality depends on scan resolution, skew, contrast, compression, font,
language configuration, page layout, and handwriting. PaddleOCR is intended
for printed text; do not assume reliable recognition of handwriting, faint
marks, unusual scripts, complex tables, multi-column layouts, stamps, or
rotated pages. Review important values against the source PDF.

The current route OCRs all pages, then concatenates recognized text. It does
not preserve a semantic table structure for the LLM. Raw PaddleOCR JSON
contains recognizer outputs such as text, confidence scores, and coordinates,
but it is not a guaranteed normalized document schema.

LLM output
----------

The extraction prompt requests JSON and asks the model to identify useful
fields. The backend returns the model response as text; it does not parse,
validate, or repair JSON. A response can be incomplete, malformed, omit fields,
or infer facts that are not in the document. Treat results as assistance, not
as authoritative records. Validate high-impact financial, legal, identity, or
medical information manually.

Input length is capped at 16,000 OCR characters before the LLM call. Text after
that limit is not sent, so a long document may have later pages or sections
omitted. The saved ``extracted_text`` field is capped to the same length, though
``extracted_text_chars`` reports the full OCR character count. The extraction
call requests at most 2,048 output tokens. It does not automatically split a
document into chunks or reconcile multiple model responses.

Performance and capacity
------------------------

An extraction requires rendering every page and running OCR, followed by one
LLM request. Time and memory increase with page count, image complexity,
resolution, model size, and hardware. CPU-only llama.cpp can be substantially
slower than a compatible GPU build.

The first OCR request for a language may include model initialization and
weight loading. Pre-warm the exact language used by the saved Model settings
when operating offline. The OCR pipeline uses a process-wide lock, so OCR
requests in one backend process are serialized rather than processed in
parallel.

The default PDF upload limit is 25 MiB. The LLM request timeout defaults to 120
seconds. A request can still fail if the model takes longer, the backend cannot
reach the LLM service, or the host runs out of memory or disk space.

Extraction metrics describe the processing work, not the complete browser
round-trip. ``total_duration_ms`` covers PDF parsing through the LLM response,
but excludes database persistence and network time between the browser and
backend. Token counts depend on the LLM server returning usage metadata; they
are unavailable when the server omits it.

Offline operation
-----------------

Offline inference is possible only after all required software, images, model
weights, and OCR language data have been provisioned. The backend Docker image
must already be built with its Python dependencies, PostgreSQL and llama.cpp
images must be present, the selected GGUF (and any projector) must be on the
model volume, and PaddleOCR weights for the selected language must be in
``paddleocr_cache``.

Uploading a GGUF file does not install or activate it in a running llama.cpp
process. Configure the model path and restart the llama.cpp service. The
optional ``--mmproj`` setting must also be supplied for models that require a
projector.

Persistence and privacy
-----------------------

The backend stores uploaded PDFs and extraction results, including OCR text,
raw OCR JSON, and LLM responses. The configured user interface displays these
records in PDF history. Protect the database, persistent volumes, backups, and
application logs accordingly.

PDF deduplication compares exact bytes and is per user. Re-saving a PDF with
different metadata changes its hash and is treated as a different upload.
Deleting a PDF removes its extraction rows and stored file.

Authentication cookies are HTTP-only. The sample configuration is intended for
local development, not as a hardened public deployment. The in-memory cache
and rate limiter are per backend process; counters reset on restart and are
not shared between multiple replicas. The OpenAI-compatible generation routes
do not enforce cookie authentication, so do not expose them to an untrusted
network without an access-control layer. Compose publishes the backend,
database, and llama.cpp ports on the host; CORS is not a network firewall.
Restrict published ports and place public deployments behind HTTPS and an
appropriate access-control layer.
