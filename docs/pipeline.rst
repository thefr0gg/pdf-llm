Extraction Pipeline
===================

``POST /api/v1/pdfs/{pdf_id}/extract`` runs the whole pipeline in one request.

.. image:: images/pipeline.svg
   :alt: Extraction pipeline: read, OCR, prepare text, retrieve, model, index, save.
      A failure ends the request and saves no result, except in retrieval and
      indexing, which are optional.
   :width: 100%

Limits
------

A document is refused with ``422`` if it has more than ``PDF_MAX_PAGES`` pages,
a page whose image would exceed ``PDF_MAX_PAGE_PIXELS``, or enough text to need
more than ``LLM_MAX_DOCUMENT_PARTS`` model parts.

Stages
------

.. list-table::
   :header-rows: 1
   :widths: 24 76

   * - Progress stage
     - Work
   * - ``reading_pdf``
     - Check ownership, find the file, count pages (``pypdf``).
   * - ``initializing_ocr``, ``ocr``
     - Render each page at 200 dpi and run PaddleOCR.
   * - ``preparing_text``
     - Build page text and confidence.
   * - ``retrieval``
     - Chunk the OCR text and search the corpus with it.
   * - ``llm``
     - Call the model for each part, then validate and merge.
   * - ``indexing``
     - Replace this document's record in the corpus.
   * - ``saving``
     - Insert the ``pdf_extractions`` row.

OCR
---

Orientation correction, unwarping, and text-line orientation are **off**, so
rotated or curved scans read poorly. OCR runs on the CPU, one request at a time.

Row rebuilding
~~~~~~~~~~~~~~

PaddleOCR returns separate text boxes. Boxes that overlap vertically by at least
half their height, and barely overlap horizontally, are joined into one row,
ordered left to right. Each box is compared with its nearest neighbour so that
slightly tilted photographs still group correctly. This keeps a label with its
amount.

Confidence marking
~~~~~~~~~~~~~~~~~~

Text scoring below ``OCR_LOW_CONFIDENCE`` that contains a letter or digit is
followed by a marker in the model's copy only:

.. code-block:: text

   TOTAL  58,9 ⟨?0.62⟩

The system prompt explains the marker and forbids copying it; any that slip
through are removed. Unmarked text is used for history and search.

Corpus
------

The corpus holds each document's **organised data**, never its OCR text: one
labelled line per title, party, date, amount, identifier, and other fact, plus
the type and summary.

Before a reviewer verifies a document, *doubtful* values are left out: those
taken from low-confidence text, or not found in the OCR text at all (the ones
the review screen flags). The summary is left out too if anything was, since it
can repeat the value, or if it contains uncertain text or a figure the OCR never
read. Labels, roles, and the document type are the model's own words and are not
checked. A record is cut off at ``RAG_INDEX_MAX_CHUNKS`` chunks. Verification replaces the record with every corrected
value, marked as verified. A new extraction replaces it with a filtered record
again. Verifying an older, replaced extraction changes nothing.

Retrieval
---------

1. The new document's OCR pages are split into chunks of up to
   ``RAG_CHUNK_SIZE`` characters. They are used to search and are not stored.
2. The chunks with the most uncertain lines are embedded as search queries. E5
   models receive the ``query:`` prefix.
3. Candidates come from all users' documents, excluding this one, made by the
   current embedding model.
4. Results are de-duplicated, filtered by similarity, limited per document, and
   fitted to the character budget.

The prompt presents these as *reference records*: for resolving unclear
characters only, never as a source of values. This is an instruction to the
model, not a guarantee.

If retrieval fails, extraction continues without it. If storing the record
fails, the extraction or review is still saved; :ref:`reindexing` adds it later.

Model call
----------

* Text longer than ``RAG_DOCUMENT_CHAR_BUDGET`` is split between rows into
  parts. A single longer row is cut.
* Each part is sent with the system prompt, the administrator's prompt, any
  per-request instructions, and the references.
* Output is limited to 4,096 tokens and constrained to the JSON schema.
* Temperature is 0.1. A cut-off answer, usually a repetition loop, is retried
  once at 0.5. Continuations are not used because they would restart the schema.
* Models whose name starts with ``qwen3`` are asked not to "think".

Merging parts
~~~~~~~~~~~~~

The first non-null value wins for document type, title, and summary. Lists are
combined and exact duplicates removed. Near-duplicates remain, and the summary
describes only the part that supplied it.

Validation
----------

The answer must match the schema exactly: all keys present and no extra keys.
An empty, cut-off, or invalid answer fails the request. Validation checks the
**shape**, not the truth of the values.

Saving and metrics
------------------

Each success adds a row; earlier results are kept. Stored ``extracted_text`` is
limited to 16,000 characters (``extracted_text_chars`` records the full
length), while ``ocr_data`` holds every page. Total duration ends when the model
finishes and excludes indexing and saving. CPU and memory figures describe the
backend process during OCR, sampled every 100 ms, not llama.cpp.

Review
------

``PUT .../review`` stores ``corrected_analysis``, ``reviewed_by``, and
``reviewed_at``, then updates the document's corpus record. The review screen draws rectangles from the stored ``rec_boxes``
over page images rendered at the same scale, so no re-processing is needed.

Progress
--------

The route publishes each stage to an in-memory broker, which forwards it to
WebSocket clients watching that document. Only the current running state is
kept, so a client connecting after completion sees ``idle``.
