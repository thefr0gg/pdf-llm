Troubleshooting
===============

Backend does not start
----------------------

* Check ``docker compose logs -f backend`` or the local Uvicorn output for the
  first startup error.
* For database connection failures, verify PostgreSQL is healthy and check
  ``DB_HOST``, ``DB_PORT``, ``DB_USER``, ``DB_PASSWORD``, and ``DB_NAME``.
  Inside Compose, use ``DB_HOST=db``; from the host, use ``localhost`` and the
  published port.
* Database migrations run before requests are accepted. A migration failure
  prevents startup; inspect the full Alembic error before changing the schema.
* Confirm the backend environment uses a supported Python version and that
  PaddlePaddle, PaddleOCR, and ``pypdfium2`` installed successfully.

Browser reports CORS or authentication errors
----------------------------------------------

* ``CORS_ORIGINS`` must contain the browser's exact origin, including scheme
  and port (for example ``http://localhost:3000``). Separate multiple origins
  with commas and do not append URL paths.
* The frontend API URL is compiled into the frontend bundle. For remote
  deployments, set ``VITE_API_URL`` in ``frontend/.env.local`` before building,
  or use ``scripts/deploy.py`` to generate it.
* Login uses cookies. Keep the cookie jar/browser session between requests. If
  ``COOKIE_SECURE=true``, serve the app over HTTPS; secure cookies will not
  work over plain HTTP.
* A ``401`` usually means no valid access cookie. Use login or refresh. A
  ``403`` indicates an inactive account or insufficient administrator scope.

LLM requests fail
-----------------

* In Compose, ``LLM_BASE_URL`` must normally be
  ``http://llama:8080/v1``. From a host-run backend, use the host-published URL,
  such as ``http://localhost:8080/v1``.
* Ensure the llama.cpp container is running and has finished loading the model.
  Compose orders the backend after the llama container starts, but does not
  wait for model loading to complete.
* Query ``GET /api/v1/llm/installed-models`` as an administrator and configure
  ``model_name`` to an ID returned by llama.cpp. A filename or Hugging Face
  repository name may not match the served model ID.
* Verify ``LLAMA_MODEL_PATH_IN_CONTAINER`` points to an existing file under
  the mounted ``/models`` directory. For projector-based models, pass the
  required ``--mmproj`` argument.
* ``502`` from PDF extraction means OCR or the configured LLM request failed;
  inspect backend logs for the stage-specific exception. The default LLM
  timeout is 120 seconds.

OCR fails or finds no text
--------------------------

* Make sure the OCR language in the administrator Model settings has been
  warmed and is supported by the installed PaddleOCR models. With the default
  application configuration, use
  ``python scripts/download_ocr_models.py --language fr``. The warmup script
  defaults to ``en``, so specify the language explicitly.
* The warmup script uses Docker Compose and the ``paddleocr_cache`` volume.
  Re-run it after building the backend image or changing the OCR language.
* ``422`` with “OCR did not detect any text” means the OCR stage completed but
  returned no usable text. Check scan quality, rotation, contrast, and language.
* ``422`` while reading the PDF means the file could not be parsed. Re-upload a
  valid, unencrypted PDF.
* If the backend logs show ``ImportError: libGL.so.1: cannot open shared object
  file`` (or ``RuntimeError: PaddleOCR is unavailable; install the OCR
  dependencies``), the Docker image is missing OpenGL system libraries that
  PaddleOCR's OpenCV dependency requires. The backend ``Dockerfile`` now
  installs ``libgl1`` and ``libglib2.0-0`` in the runtime stage — rebuild the
  backend image with ``docker compose build --no-cache backend`` and restart
  the stack.

* If the backend logs show ``RuntimeError: PDX has already been initialized.
  Reinitialization is not supported.`` during OCR, a previous PaddleOCR/paddlex
  import partially ran and left an initialization marker in the shared
  ``paddleocr_cache`` volume (mounted at ``/root/.paddlex``). The backend now
  clears stale PDX state automatically on the next OCR call. If the error
  persists, remove the volume so the marker is wiped:

  .. code-block:: powershell

     docker compose down -v
     docker compose up --build -d

  Note that ``-v`` deletes the OCR model cache, so models will be re-downloaded
  on the next OCR request (or re-run ``python scripts/download_ocr_models.py``
  to warm them again).

Upload or model-file errors
---------------------------

* PDF upload ``400``: confirm the filename ends in ``.pdf``, the file begins
  with a PDF signature, and it is within ``PDF_MAX_BYTES``.
* A successful PDF upload with ``duplicate=true`` means the same user already
  uploaded byte-identical content; reuse that record's ID.
* GGUF upload ``400``: use a plain ``.gguf`` filename and a real GGUF file.
* GGUF upload ``409``: a file with that name already exists. Use a new name or
  remove the existing file through the host filesystem after stopping any
  process using it.
* GGUF upload ``413``: the per-file upload limit was exceeded. Increase
  ``LLM_MODEL_UPLOAD_MAX_GB`` only if the host has sufficient disk space.
* GGUF upload ``507``: check free space and write permissions on
  ``LLM_MODELS_DIR``.

Slow startup or requests
------------------------

The first OCR call can download or initialize PaddleOCR weights. Warm the
configured language ahead of time. llama.cpp must load the GGUF into memory
before inference; model size, context size, CPU/GPU, and available RAM strongly
affect startup and response times. Check ``docker compose logs -f llama`` and
``docker compose logs -f backend`` before increasing timeouts or changing
resource settings.

Useful commands
---------------

.. code-block:: powershell

   docker compose ps
   docker compose logs -f backend
   docker compose logs -f llama
   docker compose logs -f db
   docker compose config --quiet
