Architecture
============

Context and goals
-----------------

* Keep documents and inference on local infrastructure.
* Produce a predictable structure that people can verify.
* Run on one modest server with one consumer GPU.
* Improve reading of unclear text by reusing the organization's earlier
  documents.

Components
----------

.. code-block:: text

   ┌──────────────┐   HTTPS / WebSocket   ┌──────────────────────────────┐
   │ Web browser  │ ────────────────────► │ FastAPI backend              │
   └──────────────┘                       │  routes ─► auth              │
                                          │  pdf_ocr  (PaddleOCR)        │
   ┌──────────────┐                       │  rag      (embed, retrieve)  │
   │ frontend     │  serves the app       │  extraction (prompt, merge)  │
   │ (Node, SSR)  │                       │  llm.client ──────────┐      │
   └──────────────┘                       └───┬──────────┬────────┼──────┘
                                              │          │        │
                                        PostgreSQL    PDF files  llama.cpp
                                        + pgvector

Backend layout
--------------

All paths are under ``backend/backend/``.

.. list-table::
   :header-rows: 1
   :widths: 32 68

   * - Module
     - Responsibility
   * - ``api.py``
     - Application, startup sequence, CORS, request logging
   * - ``settings.py``
     - Environment configuration
   * - ``routes/``
     - HTTP and WebSocket endpoints; the pipeline is orchestrated in
       ``pdf_route.py``
   * - ``route_models/``
     - Request and response schemas
   * - ``auth/``
     - Passwords, tokens, current user
   * - ``database/``
     - Connection, migrations at startup, ORM tables
   * - ``storage/``
     - PDF files on disk
   * - ``pdf_ocr.py``
     - Page rendering, OCR, row rebuilding, confidence marking
   * - ``extraction.py``
     - Splitting, prompt assembly, merging; shared with the evaluation script
   * - ``rag/``
     - Chunking, embeddings, pgvector storage and search, re-indexing
   * - ``llm/``
     - llama.cpp client, output schema, runtime settings, in-process model
   * - ``extraction_progress.py``
     - Publishes progress to WebSocket clients
   * - ``resource_monitor.py``
     - CPU time and peak memory during OCR
   * - ``rate_limiter/``, ``cache/``
     - In-memory rate limiting

Startup sequence
----------------

1. Initialize the cache and rate limiter.
2. Connect to PostgreSQL and apply Alembic migrations to head. A database from
   before Alembic is first stamped at the initial revision.
3. Create or re-promote the bootstrap administrator.
4. Serve requests. OCR, embedding, and in-process models load on first use.

Two separate model paths
------------------------

.. list-table::
   :header-rows: 1
   :widths: 20 40 40

   * -
     - Document extraction
     - ``/v1`` generation endpoints
   * - Runs in
     - llama.cpp server
     - Backend process (Transformers)
   * - Model chosen by
     - ``model_name`` and the llama.cpp command
     - ``model_path``
   * - Authentication
     - Required
     - None

Key decisions
-------------

.. list-table::
   :header-rows: 1
   :widths: 24 38 38

   * - Decision
     - Reason
     - Trade-off
   * - OCR every page
     - One path for scanned and digital files
     - Slower than reading embedded text, and can introduce errors
   * - Schema-constrained output
     - Results always have the same shape
     - Information outside the schema goes into ``key_values``
   * - Never truncate a document
     - Data on later pages was previously lost
     - Long documents mean many model calls, and very long ones are refused
   * - Retrieval across users
     - One organization with similar documents
     - No separation between users' content
   * - Retrieval and indexing are best effort
     - A search problem must not lose an extraction
     - Failures are visible only in logs
   * - Corrections stored separately
     - Keeps the model output for audit and evaluation
     - Readers must prefer the corrected version
   * - State in process memory
     - No extra services to run
     - Only one backend process
   * - Page images for review
     - Rectangles can be drawn exactly on the OCR coordinates
     - No text selection in the page view

Possible next steps
-------------------

These are ideas, not commitments: use verified corrections as retrieval
examples; flag restored or unverifiable values on the server; re-read unclear
regions with a vision model; and queue extractions with a concurrency limit.
