Deployment
==========

Topology
--------

.. image:: images/deployment.svg
   :alt: Docker Compose topology. The browser loads the app from the frontend and
      calls the backend directly. The backend uses llama, the database, and the
      pdf_uploads, llm_data, paddleocr_cache, and models storage.
   :width: 100%

The browser talks to the backend directly, so the backend address must be
reachable from users' machines.

Run **one** backend process. Progress updates, rate limiting, and the OCR and
model caches live in process memory.

Sizing
------

* **CPU and memory:** OCR runs on the GPU when the backend has one (see
  :ref:`gpu-inference`), else on the CPU. It is serialized within the backend
  process, so documents are processed one at a time.
* **GPU:** optional, used by llama.cpp. The default 4B model with a 16,384-token
  context has been run on an 8 GB RTX 5060.
* **Disk:** images, model files, and the growing PDF volume and database.

.. _gpu-inference:

GPU inference
-------------

``.env.example`` uses the GPU by default with these settings. Without the
override file the container has no GPU and llama.cpp silently uses the CPU.

.. code-block:: ini

   LLAMA_IMAGE=ghcr.io/ggml-org/llama.cpp:server-cuda
   LLAMA_N_GPU_LAYERS=-1
   # Set explicitly so the same line works on Windows, Linux, and macOS
   COMPOSE_PATH_SEPARATOR=,
   COMPOSE_FILE=docker-compose.yml,docker-compose.gpu.yml

**Without an NVIDIA GPU**, set ``LLAMA_IMAGE=ghcr.io/ggml-org/llama.cpp:server``
and ``LLAMA_N_GPU_LAYERS=0``, and comment out the two ``COMPOSE_`` lines.
Otherwise the llama.cpp container does not start.

The same override file gives the backend the GPU for OCR and builds its image
with the CUDA 12.9 PaddlePaddle wheel (``PADDLE_VARIANT`` picks another one).
Rebuild after adding or removing it. ``OCR_DEVICE=cpu`` keeps OCR on the CPU,
for instance when the model leaves too little GPU memory.

Apply and confirm:

.. code-block:: powershell

   docker compose up -d --build --force-recreate llama backend
   docker compose logs llama
   nvidia-smi

The log should report the CUDA device, and ``nvidia-smi`` should show the
additional memory in use.

Production checklist
--------------------

- [ ] ``SECRET_KEY``, ``DB_PASSWORD``, and ``BOOTSTRAP_ADMIN_PASSWORD`` are
  private, random values.
- [ ] The application is served over HTTPS by a reverse proxy, and
  ``COOKIE_SECURE=true``.
- [ ] ``CORS_ORIGINS`` lists only the real web address.
- [ ] ``frontend/.env.local`` holds the public API address, and the frontend was
  rebuilt.
- [ ] Ports 5432 and 8080 are not reachable from the network.
- [ ] ``/v1/*`` is blocked at the proxy unless you need it (:doc:`security`).
- [ ] The proxy forwards WebSocket upgrades, sets ``X-Forwarded-For`` itself,
  and has long enough timeouts for extraction.
- [ ] The proxy accepts request bodies as large as your upload limits.
- [ ] OCR and embedding models are warmed up.
- [ ] Backups are scheduled and a restore has been tried (:doc:`operations`).

Compose publishes ports on all interfaces. To keep a service local, bind it to
loopback in an override file, for example ``127.0.0.1:5432:5432``.

Scripted deployment
-------------------

.. code-block:: powershell

   python scripts/deploy.py              # asks for each value
   python scripts/deploy.py --no-build   # reuse existing images
   python scripts/deploy.py --no-prompt  # keep current settings

The script uses the values in ``.env`` as defaults, changes only what you
change, and saves the previous file as ``.env.bak``. That file holds secrets and
is ignored by Git and Docker.

.. warning::

   With no ``.env``, ``--no-prompt`` uses known passwords and must not be used
   in production.

Building and publishing images
------------------------------

.. code-block:: powershell

   python scripts/build_images.py
   python scripts/build_images.py --no-prompt --push

The script writes ``frontend/.env.local`` before building.

Offline installation
--------------------

Provision while connected: build the images, pull the database and llama.cpp
images, place the GGUF file in ``models/gguf``, and run both warm-up scripts.
Then transfer the images, the model directory, and the ``llm_data`` and
``paddleocr_cache`` volumes.
