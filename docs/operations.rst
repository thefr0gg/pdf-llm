Operations
==========

Run these commands from the repository root. Try each procedure in a test
environment before relying on it.

Daily commands
--------------

.. code-block:: powershell

   docker compose ps
   docker compose up -d
   docker compose stop
   docker compose logs -f backend
   docker compose logs -f llama

.. danger::

   ``docker compose down -v`` deletes all volumes: database, uploaded PDFs,
   settings, and model caches.

Health and monitoring
---------------------

``GET /api/v1/`` returns ``200`` when the backend process is up. It does **not**
check the database, llama.cpp, or OCR. To check the model server, query
``http://localhost:8080/health`` or ``GET /v1/models``.

Useful signals:

* backend log lines ``PDF extraction completed`` and ``PDF ... failed``;
* per-extraction durations and memory figures (:doc:`data_model`);
* free disk space on the Docker host.

Logs go to standard output. They include matricules, client addresses, and file
identifiers, so restrict access to them.

Backup
------

A complete backup contains the database **and** the PDF files; each is useless
without the other. Stop uploads while taking it.

.. code-block:: powershell

   New-Item -ItemType Directory -Force backup
   docker compose exec db pg_dump -U webapp -d webapp -Fc -f /tmp/webapp.dump
   docker compose cp db:/tmp/webapp.dump backup/webapp.dump
   docker compose cp backend:/app/data/pdfs backup/pdfs
   docker compose cp backend:/app/data/llm-config.json backup/llm-config.json
   Copy-Item .env backup/env

Replace ``webapp`` if you changed ``DB_USER`` or ``DB_NAME``.
``llm-config.json`` exists only after settings have been saved once. The backup
holds personal data and secrets; encrypt it. Model files and caches can be
downloaded again.

Restore
-------

On an empty installation with the same ``.env``:

.. code-block:: powershell

   docker compose up -d db
   docker compose cp backup/webapp.dump db:/tmp/webapp.dump
   docker compose exec db pg_restore -U webapp -d webapp --clean --if-exists /tmp/webapp.dump
   docker compose up -d
   docker compose cp backup/pdfs/. backend:/app/data/pdfs
   docker compose cp backup/llm-config.json backend:/app/data/llm-config.json

Sign in, open an old document, and confirm that it downloads.

Upgrade
-------

1. Back up.
2. Get the new code and compare ``.env.example`` with your ``.env``.
3. ``docker compose build``
4. ``docker compose up -d``
5. Watch the backend log. Database migrations run at startup, and a failed
   migration stops the backend.
6. Re-index if the embedding model changed.

Rollback
--------

Migrations are applied forward automatically. To return to an earlier version,
check out that version and restore the backup taken before the upgrade. Do not
start older code against a newer database.

.. _reindexing:

Re-indexing the corpus
----------------------

Required after changing ``RAG_EMBEDDING_MODEL``, and once after upgrading to
migration ``0013``, which empties the corpus. Retrieval ignores chunks made by
another model until this is done.

.. code-block:: powershell

   docker compose exec backend python -m backend.rag.reindex

It rebuilds each document's record from its latest stored extraction, using the
reviewer's version where there is one. Imported records are embedded again from
their stored text. Neither OCR nor the model is run again.
It is safe to run more than once.

Changing the vector **size** additionally needs a migration that alters
``pdf_text_chunks.embedding``, ``rag_imported_chunks.embedding``, and their
indexes.

.. _moving-rag-data:

Moving RAG data between deployments
-----------------------------------

One deployment can be used to build up good records and another for daily work.
Both need the version that includes migration ``0015``.

1. On the tuning deployment, process documents and have a reviewer verify them.
2. There, sign in as an administrator, open **Modèle**, and under **Données
   RAG** click **Exporter les données vérifiées**.
3. On the production deployment, open the same card, click **Importer un
   fichier**, and choose the downloaded file. No restart is needed.

The file has one entry for every document whose latest result was verified: the
PDF's SHA-256, its file name, and the record text. It holds no PDF, OCR text,
account, or vector. It does hold extracted values, so protect it like the
documents and delete it after use. Only import files from your own
deployments, because their text is given to the model.

* Importing again adds new documents and replaces those already imported. It
  never removes one, so a document dropped from the tuning deployment stays
  until you remove the imported data and import afresh.
* Imported records are stored apart from production's own documents, reviews,
  and records, which are not changed. **Supprimer les données importées**
  deletes all of them.
* An imported record is not used while its own PDF is being extracted, or once
  production has verified that PDF itself.
* Production's export holds only its own documents, not imported ones.
* The import is all or nothing. The limit is 50 MB.

A database dump cannot be used for this: a restore replaces production's data,
and corpus rows refer to documents and accounts that production does not have.

Removing a departed user
------------------------

1. Disable the account, or delete it through the API
   (``DELETE /api/v1/users/{matricule}``). Both end its sessions and keep its
   history. Administrator accounts are refused.
2. If the documents must be removed, delete them from the Overview page. This
   also removes their files and search chunks.

Rotating secrets
----------------

``SECRET_KEY``
    Change it and restart the backend. Existing tokens become invalid and users
    sign in again.

``DB_PASSWORD``
    PostgreSQL applies the environment password only when the volume is first
    created. Change the role's password with ``ALTER ROLE``, then update
    ``.env`` and recreate the backend.

Bootstrap password
    Changing the variable does not change an existing account. Change the
    password in the interface.
