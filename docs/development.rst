Development
===========

Setup
-----

From the repository root:

.. code-block:: powershell

   Copy-Item .env.example .env
   poetry install
   poetry run python -m pip install paddlepaddle==3.2.0 -i https://www.paddlepaddle.org.cn/packages/stable/cpu/
   # On an NVIDIA GPU, install this build instead (never both):
   # poetry run python -m pip install paddlepaddle-gpu==3.2.0 -i https://www.paddlepaddle.org.cn/packages/stable/cu129/
   npm install --prefix frontend

Running
-------

With devp
~~~~~~~~~

``devp`` (installed by ``poetry install``) reads ``devp.toml`` and starts a
separate development database on port 5433, the backend on 8000, and the
frontend on 5173. A documentation preview on port 9000 is available but not
started automatically.

``devp`` does **not** start a language model, and the default
``LLM_BASE_URL`` only resolves inside Compose. Start llama.cpp and point the
backend at it:

.. code-block:: powershell

   docker compose up -d --no-deps llama

Set ``LLM_BASE_URL=http://localhost:8080/v1`` in the root ``.env`` while
developing this way (Compose overrides it for its own backend), then run
``devp``.

By hand
~~~~~~~

.. code-block:: powershell

   docker compose up -d db llama
   $env:DB_HOST = "localhost"
   $env:LLM_BASE_URL = "http://localhost:8080/v1"
   Set-Location backend
   poetry run uvicorn backend.api:api --reload --log-config .\uvicorn.ini

In a second terminal, run ``npm run dev --prefix frontend``.

Paths are relative to ``backend/``, so uploads go to ``backend/data/pdfs``.

Tests
-----

Tests use ``unittest``. Run them from ``backend/``:

.. code-block:: powershell

   poetry run python -m unittest discover -s tests
   poetry run python -m unittest tests.test_pdf_history

They use SQLite and fakes, so they need no database, model, or network. As a
result, PostgreSQL-specific behaviour (migrations, vector search, foreign keys)
is **not** covered and should be checked against a real database.

Checks before committing
------------------------

.. code-block:: powershell

   poetry run ruff check backend scripts/eval_extraction.py
   poetry run ruff format --check backend
   poetry run python -m compileall -q backend/backend scripts
   docker compose config --quiet
   npm run lint --prefix frontend
   npm run typecheck --prefix frontend
   npm run build --prefix frontend

For changes to OCR, prompts, or the model, also run the :doc:`evaluation`.

Common changes
--------------

A new database field or metric
    Update the ORM table, add a migration, then ``route_models/pdf.py`` and
    ``services/pdf.service.ts``. A field missing from the response model is
    silently removed from API responses.

A new table
    Export it from ``database/tables/__init__.py`` so Alembic sees it.

A new progress stage
    Update ``route_models/pdf.py``, ``pdf/pipeline.py``, ``pdf.service.ts``, and
    ``features/documents/extraction-stages.tsx``. A step that cannot continue
    raises ``ExtractionError``.

A new route
    Take the account from ``require_user``, ``require_admin``,
    ``require_reviewer``, or ``require_uploader`` (``auth/dependency.py``). In
    ``routes/pdf/`` the order in ``__init__.py`` keeps fixed paths ahead of
    ``/{pdf_id}``.

Migrations
----------

.. code-block:: powershell

   Set-Location backend
   poetry run alembic revision --autogenerate -m "describe change"
   poetry run alembic upgrade head

Review generated files before committing. The backend also applies pending
migrations at startup.

Building this documentation
---------------------------

.. code-block:: powershell

   poetry run sphinx-build -W -b html docs docs/_build/html
   poetry run sphinx-autobuild docs docs/_build/html --port 9000

Conventions
-----------

* Commit messages follow Conventional Commits (``feat:``, ``fix:``, ``docs:``).
* Do not commit ``.env``, model weights, or anything under ``data/`` or
  ``archive/``.
* The project is licensed under the GNU General Public License v3.0.

Utility scripts
---------------

.. list-table::
   :header-rows: 1
   :widths: 38 62

   * - Script in ``scripts/``
     - Purpose
   * - ``download_models.py``
     - Download the GGUF model and cache the OCR and embedding models in Docker
       (``llm``, ``ocr``, ``rag``; all three by default)
   * - ``benchmark_rag.py``
     - Measure speed, accuracy and confidence on a directory of PDFs as the
       corpus grows, and chart the results with matplotlib
   * - ``deploy.py``
     - Configure and start the stack
   * - ``build_images.py``
     - Build and optionally push images
   * - ``eval_extraction.py``
     - Measure extraction accuracy
   * - ``build_backend_docs.py``
     - Build or serve this documentation
