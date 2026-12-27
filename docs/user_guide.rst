User Guide
==========

This guide is for people who upload documents and read the results. The
interface is in French; French labels are shown in **bold** with their meaning.

Signing in
----------

Open the address your administrator gave you and enter your matricule and
password. Accounts are normally created by an administrator.

Navigation
----------

.. list-table::
   :header-rows: 1
   :widths: 30 50 20

   * - Page
     - What it is for
     - Who sees it
   * - **Vue générale** (Overview)
     - Users: their documents and whether each is verified. Reviewers: what
       awaits review and what they verified. Administrators: everyone's uploads,
       storage, and OCR metrics
     - Everyone
   * - **Documents**
     - Upload, extract, and read results
     - Users, administrators
   * - **Vérification** (Review)
     - Check and correct extractions (:doc:`reviewer_guide`)
     - Reviewers, administrators
   * - **Utilisateurs** (Users)
     - Accounts (:doc:`admin_guide`)
     - Administrators
   * - **Modèle** (Model)
     - Model and OCR settings (:doc:`admin_guide`)
     - Administrators
   * - **Paramètres** (Settings)
     - Appearance, password, signed-in devices
     - Everyone

Uploading documents
-------------------

1. Open **Documents** and choose **Téléverser des PDF** (Upload PDFs).
2. Select one or more files. The default limit is 10 per upload, and 10
   extractions in progress at once; an administrator can change it.

Each file must have a ``.pdf`` name, be a real PDF, and be at most 25 MB by
default. Documents over 50 pages, or with unusually large pages or very much
text, cannot be extracted. Password-protected files cannot be read. If you upload a file identical
to one you already uploaded, the existing document is reused. Each file
succeeds or fails on its own, so one bad file does not block the rest.

Extracting data
---------------

* Use the extract button on a document to process it.
* Use **Tout extraire** (Extract all) to process, one after another, the files
  uploaded since you opened the page.

Progress shows the current stage: reading the file, starting OCR, OCR page by
page, preparing text, searching earlier documents, running the model, indexing,
and saving. Keep the page open until the batch finishes, because the batch is
driven by your browser.

Long documents take longer: a long text is processed by the model in several
parts that are then combined.

Reading results
---------------

Results are grouped into:

* document type, title, and summary;
* **parties** (people and organizations, with their roles);
* **dates**;
* **amounts** (with currency when known);
* **identifiers** (invoice numbers, tax numbers, and so on);
* **other details** as label and value pairs.

The raw JSON can be expanded. If a reviewer has corrected the result, the
history shows the corrected version with **Vérifié par** (verified by) and the
reviewer's matricule.

.. warning::

   Results are produced automatically and can be wrong or incomplete. Check
   important values against the original document.

History, download, and deletion
-------------------------------

* **Historique** (History) lists your uploads. Every successful extraction of a
  document is kept; running it again adds a new result.
* The download button returns the original file.
* The delete button permanently removes the file, all its extractions, and its
  contribution to the search corpus. This cannot be undone.

Settings
--------

**Apparence** (Appearance)
    Light, dark, or follow the system. Stored in this browser.

**Mot de passe** (Password)
    Change your password (8 to 128 characters). All your sessions are signed
    out.

**Appareils** (Devices)
    Lists active sessions. You can end one or all of them.

A signed-out session can keep working until its short-lived access token
expires (15 minutes by default).
