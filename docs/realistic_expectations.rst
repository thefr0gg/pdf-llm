Limitations and Known Issues
============================

State of the project as of 27 December 2026.

What to expect from results
---------------------------

* Results assist people; they are not authoritative records. Verify financial,
  legal, identity, and medical information.
* The schema guarantees the shape of the answer, not its truth. The model can
  misread, omit, misfile, or invent.
* A word with a missing letter can often be restored from context. A missing
  **digit usually cannot**; the model may still produce a plausible one.
* OCR confidence is a weak signal. Most mistakes are not necessarily
  low-confidence.

Documents that work poorly
--------------------------

Handwriting, faint or blurred print, rotated or curved pages, complex tables,
multi-column layouts, text under stamps, and languages other than the configured
OCR language.

Known defects
-------------

.. list-table::
   :header-rows: 1
   :widths: 55 45

   * - Defect
     - Workaround
   * - Decorative rows can be misread and flagged as uncertain.
     - Ignore those rectangles.

Current limitations
-------------------

**Scale**
    One backend process. OCR runs on the CPU, one document at a time.

**Resource limits**
    Pages, page size, model calls per document, and extractions in progress per
    user are limited; the total across users is not. Extraction runs inside the
    HTTP request and has no queue or cancellation.

**Long documents**
    Parts are processed independently. Information spanning two parts can be
    lost, near-duplicate rows can appear, and the summary covers one part.

**Retrieval**
    It does not yet use verified corrections. The similarity threshold has not
    been calibrated, and its effect on accuracy has not been measured.

**Review**
    The queue shows 100 entries without paging, and two reviewers can edit the
    same entry, in which case the last save wins.

**Accounts**
    The administrator role can only be set at creation, and administrator
    accounts cannot be disabled or deleted. There is no password reset by email.
    Deleted accounts and their data cannot be purged from the application.

**Interface**
    French only. The search and uploader filters on the Overview page appear
    only for administrators.

**Testing**
    Automated tests use SQLite and fakes. There are no frontend tests.
