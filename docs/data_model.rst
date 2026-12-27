Data Model
==========

Relationships
-------------

.. image:: images/data-model.svg
   :alt: Table relationships. One user has many refresh tokens, sign-in records, and
      uploaded PDFs. One uploaded PDF has many extractions and many text chunks.
   :width: 100%

Identifiers other than ``matricule`` are UUID strings. Timestamps include a time
zone and are stored by the application in UTC.

users
-----

``matricule`` (primary key), ``first_name``, ``family_name``,
``password_hash``, ``is_active``, ``scopes`` (comma-separated: ``admin``,
``reviewer``), ``created_at``, ``updated_at``, ``deleted_at``, ``deleted_by``,
``restored_at``. Deleted accounts keep their row.

refresh_tokens
--------------

``token_id``, ``user_id``, ``device_id`` (address and browser), ``expires_at``,
``revoked``, ``replaced_by``, ``rotated_at``, ``created_at``.

auth_logs
---------

``id``, ``user_id``, ``event_type``, ``ip``, ``user_agent``, ``timestamp``.

uploaded_pdfs
-------------

``id``, ``user_id``, ``original_name``, ``stored_name`` (file name on disk),
``content_type``, ``size_bytes``, ``content_sha256``, ``created_at``.
(``user_id``, ``content_sha256``) is unique.

pdf_extractions
---------------

.. list-table::
   :header-rows: 1
   :widths: 46 54

   * - Columns
     - Content
   * - ``id``, ``pdf_id``, ``page_count``, ``created_at``
     - Identity
   * - ``extracted_text``
     - OCR text, first 16,000 characters
   * - ``analysis``
     - Model output (JSON text)
   * - ``ocr_data``
     - Per-page OCR data (below)
   * - ``corrected_pages``
     - The reviewer's cleaned OCR text, one string per page; null if unchanged
   * - ``corrected_analysis``, ``reviewed_by``, ``reviewed_at``
     - Review
   * - ``pdf_size_bytes``, ``extracted_text_chars``, ``analysis_chars``
     - Sizes
   * - ``total_duration_ms``, ``ocr_duration_ms``, ``llm_duration_ms``,
       ``rag_duration_ms``
     - Timings
   * - ``ocr_process_cpu_time_ms``, ``ocr_process_peak_rss_bytes``,
       ``ocr_process_peak_rss_delta_bytes``
     - Resource use during OCR
   * - ``llm_model``, ``ocr_language``, ``llm_prompt_tokens``,
       ``llm_completion_tokens``
     - Model run
   * - ``rag_reference_count``, ``rag_reference_docs``, ``rag_indexed_chunks``
     - Retrieval

Metric columns are null on rows created before they were introduced.

pdf_text_chunks
---------------

``id``, ``pdf_id``, ``user_id``, ``page_number``, ``chunk_index``, ``content``,
``embedding`` (vector), ``ocr_avg_confidence``, ``embedding_model``,
``created_at``. ``content`` is part of the document's organised record (see
:doc:`pipeline`), and ``page_number`` is always 1. An HNSW index serves cosine
searches. Rows are replaced on each successful extraction and verification.

rag_imported_chunks
-------------------

``id``, ``content_sha256``, ``original_name``, ``chunk_index``, ``content``,
``embedding`` (vector), ``embedding_model``, ``imported_at``. Records imported
from another deployment (see :ref:`moving-rag-data`). They refer to no document
or account here; the PDF's hash identifies each one.

OCR data
--------

As stored in ``pdf_extractions.ocr_data``:

.. code-block:: json

   [
     {
       "page": 1,
       "text": "TOTAL  58,93",
       "marked_text": "TOTAL  58,93",
       "low_confidence": [],
       "predictions": [
         {"res": {"rec_texts": ["TOTAL", "58,93"],
                  "rec_scores": [0.99, 0.97],
                  "rec_boxes": [[40, 900, 180, 940], [600, 900, 720, 940]]}}
       ]
     }
   ]

Boxes are ``[left, top, right, bottom]`` in pixels of the page rendered at
200 dpi. ``predictions`` contains further PaddleOCR fields. The API returns
``page``, ``text``, ``predictions``, and ``low_confidence`` (null on old
results), but not ``marked_text``.

Analysis schema
---------------

.. code-block:: json

   {
     "document_type": "invoice",
     "title": "Invoice 1042",
     "summary": "Invoice for consulting services.",
     "parties": [{"name": "Example Ltd", "role": "issuer"}],
     "dates": [{"label": "Issue date", "value": "14/02/2025"}],
     "amounts": [{"label": "Total", "value": "125,00", "currency": "EUR"}],
     "identifiers": [{"type": "Invoice number", "value": "1042"}],
     "key_values": [{"label": "Payment terms", "value": "Net 30"}]
   }

All eight top-level keys are required. ``document_type``, ``title``,
``summary``, ``role``, and ``currency`` may be null. Values keep the document's
wording; dates and amounts are not normalized.

Migrations
----------

.. list-table::
   :header-rows: 1
   :widths: 34 66

   * - Revision
     - Change
   * - ``0001_initial_schema``
     - Users, sessions, auth log, uploads
   * - ``0002_matricule_primary_key``
     - Matricule replaces email and ID
   * - ``0003_user_names``
     - First and family names
   * - ``0004_matricule_update_cascade``
     - Matricule changes propagate to related rows
   * - ``0005_pdf_hash_extractions``
     - File hashes and extraction history
   * - ``0006_pdf_ocr_json``
     - Raw OCR data
   * - ``0007_pdf_extraction_metrics``
     - Processing metrics
   * - ``0008_ocr_resource_metrics``
     - CPU and memory metrics
   * - ``0009_pdf_rag_vectors``
     - pgvector, chunks, retrieval metrics
   * - ``0010_extraction_review``
     - Review columns
   * - ``0011_refresh_token_chain``
     - Which refresh token replaced which
   * - ``0012_keep_deleted_accounts``
     - Deletion and restore markers on users
   * - ``0013_rag_organised_records``
     - Empties the corpus, which held OCR text; re-index to refill it
   * - ``0014_corrected_ocr_text``
     - Reviewer's cleaned OCR text
   * - ``0015_rag_imported_records``
     - Records imported from another deployment

A matricule change does not update ``pdf_text_chunks.user_id`` or
``pdf_extractions.reviewed_by``, which have no foreign key.
