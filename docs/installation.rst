Installation
============

This chapter gets PDF LLM running on one machine. For a production setup, also
follow :doc:`deployment`.

Requirements
------------

.. list-table::
   :header-rows: 1
   :widths: 30 70

   * - Purpose
     - Software
   * - Running the full stack
     - Docker Desktop, or Docker Engine with Compose v2
   * - Helper scripts and development
     - Python 3.12 or 3.13 (``>=3.12,<3.14``) and Poetry
   * - Frontend development
     - Node.js 20 or newer
   * - GPU inference (optional)
     - An NVIDIA GPU with a driver and container support

The first build downloads large packages (PyTorch and PaddlePaddle) and the
first run downloads model weights. Allow for tens of gigabytes of disk space.

Quick start with Docker Compose
-------------------------------

Run these commands from the repository root in PowerShell.

1. Create the environment file:

   .. code-block:: powershell

      Copy-Item .env.example .env

2. Edit ``.env``. At minimum:

   * Set private values for ``SECRET_KEY``, ``DB_PASSWORD``, and
     ``BOOTSTRAP_ADMIN_PASSWORD``.
   * Set ``CORS_ORIGINS=http://localhost:3000``. The example file lists only the
     development address (port 5173), so sign-in from the Compose frontend
     fails until you change it.
   * The example selects the CUDA llama.cpp image. On a machine without an
     NVIDIA GPU, set ``LLAMA_IMAGE=ghcr.io/ggml-org/llama.cpp:server``. To use
     a GPU, see :ref:`gpu-inference`.

3. Install the helper dependencies and download the default model to
   ``models/gguf``:

   .. code-block:: powershell

      poetry install
      poetry run python scripts/download_llm.py --output-dir models/gguf

4. Build the images and cache the OCR and embedding models:

   .. code-block:: powershell

      docker compose build
      python scripts/download_ocr_models.py --language fr
      python scripts/download_rag_models.py

   French is the default OCR language. The warm-up script defaults to English,
   so pass the language you will use.

5. Start the stack:

   .. code-block:: powershell

      docker compose config --quiet
      docker compose up -d

6. Open http://localhost:3000 and sign in with ``BOOTSTRAP_ADMIN_MATRICULE``
   and ``BOOTSTRAP_ADMIN_PASSWORD``.

7. In **Modèle** (Model), select the model ID reported by llama.cpp and save.
   See :doc:`admin_guide`.

.. list-table:: Default addresses
   :header-rows: 1
   :widths: 40 60

   * - Service
     - Address
   * - Web interface
     - http://localhost:3000
   * - API and interactive API reference
     - http://localhost:8000 and http://localhost:8000/docs
   * - llama.cpp
     - http://localhost:8080
   * - PostgreSQL
     - ``localhost:5432``

llama.cpp can take some time to load the model after its container starts.
Watch ``docker compose logs -f llama`` before the first extraction.

Local development setup
-----------------------

See :doc:`development` to run the backend and frontend directly on the host with
automatic reload.
