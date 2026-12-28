Administrator Guide
===================

The first administrator
-----------------------

If ``BOOTSTRAP_ADMIN_MATRICULE`` and ``BOOTSTRAP_ADMIN_PASSWORD`` are both set,
the backend creates that account as an administrator at startup, but only while
no active administrator exists. Otherwise the variables are ignored, so removing
the account's role or renaming it survives a restart.

If every administrator has been lost (for example through a direct database
edit), restart the backend: the configured account is re-activated and given the
``admin`` scope, and its earlier sessions end. A deleted or disabled account
also gets the configured password; otherwise it keeps its own. This is recorded
as ``admin_recovered`` in the sign-in history.

Managing accounts
-----------------

In **Utilisateurs** (Users):

Create
    **Créer un compte**: matricule, name, family name, password, and optionally
    **Administrateur** and **Réviseur** (Reviewer).

Role and status
    Choose them from the lists on the account's row. Making an account a
    reviewer stops it uploading documents; earlier uploads are kept. Granting
    or removing **Admin** asks for confirmation, and the only active
    administrator cannot lose it.

Edit
    Change the matricule, names, or password.
    Setting a new password signs the user out.

Disable
    Set the row's status to **Inactif**. This revokes the account's sessions.
    Administrator accounts cannot be disabled.

Things to know:

* A role change applies on the user's next request.
* Only administrators can create accounts, and only they can change a matricule
  or a name.
* The trash button on a row deletes the account, after a confirmation. The
  account can no longer sign in and leaves the user list, while its sign-in
  history, documents, and extractions are kept. Administrator accounts cannot be
  deleted; change the role first.
* A deleted matricule stays reserved. To bring the person back, create the
  account again and tick **Restaurer un compte supprimé** (Restore a deleted
  account).

Model settings
--------------

In **Modèle** (Model configuration):

.. list-table::
   :header-rows: 1
   :widths: 28 72

   * - Setting
     - Effect
   * - Installed llama.cpp model ID
     - The model name sent with extraction requests. Select one that llama.cpp
       reports.
   * - Model path or repository
     - Used only by the separate ``/v1`` generation endpoints.
   * - Maximum memory (MB)
     - Stored, but not currently enforced.
   * - Maximum PDFs per user
     - 1 to 100, default 10. Limits both one upload and the extractions a user
       can have in progress.
   * - OCR language
     - Language for PaddleOCR. Warm up new languages before using them.
   * - Extraction prompt
     - Guides what the model prioritizes. It cannot change the output
       structure.
   * - Hugging Face token
     - Token for authenticated model downloads.

Click **Enregistrer la configuration du modèle** to save.

RAG data
--------

The **Données RAG** card on the same page exports the records of verified
documents and imports those exported by another deployment. See
:ref:`moving-rag-data`.

Writing the extraction prompt
-----------------------------

.. warning::

   The prompt **must contain** ``{text}``. That placeholder is replaced by the
   document text, and a prompt without it cannot be saved.

State what matters for your documents, for example "Always report the VAT rate
and VAT amount". Do not ask for fields outside the fixed structure; the model
cannot return them. Use ``key_values`` for additional facts.

Adding or changing a model
--------------------------

Uploading a model stores the file; it does **not** activate it.

1. Choose **Téléverser un modèle hors ligne** and select the GGUF files (up to
   32 files, 24 GB each by default).
2. Set ``LLAMA_MODEL_PATH_IN_CONTAINER=/models/<filename>`` in ``.env``. For a
   model with a vision projector, also add ``--mmproj /models/<file>`` to the
   llama.cpp command in ``docker-compose.yml``.
3. Recreate the service:

   .. code-block:: powershell

      docker compose up -d --force-recreate llama

4. In **Modèle**, refresh the model IDs, select the new one, and save.
5. Measure accuracy before and after (:doc:`evaluation`).
