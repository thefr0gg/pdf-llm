Overview
========

Purpose
-------

Organizations accumulate receipts, invoices, and forms as PDF files whose data
is locked in page images. PDF LLM extracts that data into a consistent
structure and keeps a history of every run, so that people check results
instead of retyping them.

The system is designed for **one organization**: everyone works with similar
document types, and text from previously processed documents is deliberately
reused to help read new ones.

What it does
------------

* Uploads PDFs singly or in batches, with per-user duplicate detection.
* Runs PaddleOCR on every page, whether the PDF is scanned or digital.
* Rebuilds printed rows from text positions and marks text read with low
  confidence.
* Retrieves organised data from similar earlier documents (retrieval-augmented
  generation, or RAG).
* Asks a llama.cpp server for JSON that follows a fixed schema.
* Shows live progress and keeps every successful extraction with its metrics.
* Lets reviewers correct results beside the page images, with uncertain text
  boxed on the page.
* Manages accounts, roles, sessions, and model settings.

Roles
-----

.. list-table::
   :header-rows: 1
   :widths: 52 16 16 16

   * - Capability
     - User
     - Reviewer
     - Administrator
   * - Upload, extract, and delete own documents
     - Yes
     - No
     - Yes
   * - Read other users' documents and extractions
     - No
     - Yes
     - Yes
   * - Verify and correct extractions
     - No
     - Yes
     - Yes
   * - Delete other users' documents
     - No
     - No
     - Yes
   * - Manage accounts and model settings
     - No
     - No
     - Yes
   * - Export and import RAG data
     - No
     - No
     - Yes

Extraction can only be started by the document's owner, whatever their role.

Technology
----------

.. list-table::
   :header-rows: 1
   :widths: 25 75

   * - Layer
     - Components
   * - Web interface
     - React 19, React Router 7 (server rendered), Tailwind CSS 4, Vite 7,
       TypeScript. The interface is in French.
   * - API
     - Python 3.12 or 3.13, FastAPI, Uvicorn, SQLAlchemy 2, Alembic
   * - Data
     - PostgreSQL 16 with the pgvector extension; PDF files on disk
   * - OCR
     - PaddleOCR 3.8 on PaddlePaddle 3.2 (CPU), pypdfium2 for page rendering
   * - Language model
     - llama.cpp server with a GGUF model (default: Qwen3.5-4B, Q4_K_M)
   * - Retrieval
     - sentence-transformers (``intfloat/multilingual-e5-small``, 384
       dimensions)

Glossary
--------

Matricule
    The staff identifier used as the user name and primary key.

Extraction
    One successful run of OCR and the language model over a PDF. A PDF can have
    many.

Analysis
    The JSON produced by the model for an extraction.

Corrected analysis
    A reviewer's version of the analysis. The original is kept.

Scope
    A role flag stored on an account: ``admin`` or ``reviewer``.

GGUF
    The model file format used by llama.cpp.

Corpus
    The stored records of organised data, and their vectors, that retrieval
    searches.
