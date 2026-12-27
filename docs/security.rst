Security and Privacy
====================

PDF LLM is built for a trusted internal network. Exposing it more widely
requires the controls listed here.

Authentication
--------------

* Passwords are hashed with bcrypt.
* Sign-in sets two HTTP-only, ``SameSite=Lax`` cookies: a 15-minute access token
  and a 30-day refresh token. Bearer tokens are not accepted.
* Each refresh issues a new refresh token and revokes the old one. Presenting a
  replaced token again, more than 10 seconds later, ends that session.
* A refresh token is not accepted as an access token, and an access token issued
  before an account was created is refused.
* Disabling an account takes effect on the next request.
* Signing out, ending a session, or changing a password revokes refresh tokens.
  An access token already issued stays valid until it expires.
* Only administrators can create accounts.
* Sign-ins, account deletions, and restores are recorded in the ``auth_logs``
  table. Deleted accounts are kept.

Authorization
-------------

Ownership and scopes are checked in each route (see the table in
:doc:`overview`). There is no central policy layer, so new routes must do their
own checks.

Data handling
-------------

.. list-table::
   :header-rows: 1
   :widths: 35 65

   * - Data
     - Where it is kept
   * - Original PDFs
     - ``PDF_STORAGE_DIR``, not encrypted by the application
   * - OCR text, raw OCR output, analyses, corrections
     - PostgreSQL
   * - Search chunks and vectors
     - PostgreSQL
   * - Appearance preference
     - The user's browser

Documents are processed locally. Outbound connections are used to download
packages and model weights.

.. important::

   **Retrieval crosses users by design.** Data extracted from one user's documents,
   with the source file name, may be placed in the model prompt for another
   user's extraction, and the model could repeat them. Do not use PDF LLM where
   users' documents must be kept apart. ``RAG_ENABLED=false`` stops this.

An administrator can export the records of verified documents and import them on
another deployment (:ref:`moving-rag-data`). The file is not encrypted or signed,
and imported text goes into model prompts: protect exports like documents, and
import only your own.

Deleting a document removes its file, extractions, and search chunks. It does
not remove copies from backups, exports, or imports on other deployments. There is no automatic retention period.

Exposed by default
------------------

Address these before the service is reachable by untrusted users.

.. list-table::
   :header-rows: 1
   :widths: 45 55

   * - Behaviour
     - Mitigation
   * - An access token follows the matricule. If an account is renamed to a
       matricule freed in the last 15 minutes, the previous holder's token is
       accepted for it until it expires.
     - Do not give a matricule to another account.
   * - ``/v1/models``, ``/v1/chat/completions``, and ``/v1/completions`` need no
       authentication and can consume large resources.
     - Block ``/v1/`` at the proxy.
   * - llama.cpp and PostgreSQL ports are published.
     - Bind to loopback or firewall them.
   * - ``SECRET_KEY`` has a public default and startup does not refuse it.
     - Always set a random value.
   * - Only sign-in and health are rate limited, per address as
       reported by ``X-Forwarded-For``.
     - Have the proxy overwrite that header and add its own limits.
   * - Extractions are limited per user but not in total, and one document within the page and
       size limits can still occupy the service for a long time.
     - Allow only trusted users, lower the limits (:doc:`configuration`), and
       set container memory limits.
   * - Administrators can read the Hugging Face token in clear text.
     - Use a read-only token.

Secrets
-------

Keep ``.env`` out of version control (it is ignored by Git).
``frontend/.env.local`` **is** tracked: put no secrets in it, or in any
``VITE_`` variable, because those are visible to every browser.
