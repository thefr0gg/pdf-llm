Reviewer Guide
==============

Reviewers confirm that extracted data matches the document. Administrators can
review as well. A reviewer account cannot upload documents and has no
**Documents** page.

Your overview
-------------

**Vue générale** (Overview) shows how many documents await review, how many you
have verified in total and in the last 7 days, the 10 that have waited longest,
and your 10 latest verifications. Open any of them from there.

The review queue
----------------

Open **Vérification** (Review). The queue lists, newest first, the latest
extraction of each document that has not been verified, up to 100 entries.

* **Vérifier** (Review) opens an entry.
* **Voir les vérifiées** (Show verified) switches to verified entries, which you
  can edit again with **Modifier** (Edit).
* **Voir la file d’attente** (Show queue) switches back.

If a document is extracted again, its new result appears in the queue even if an
older one was verified.

The review screen
-----------------

The screen has two panes.

**Left: the document**

* **PDF** shows each page as an image. Use the buttons to zoom or to download
  the original. Orange numbered rectangles surround text that OCR read with low
  confidence.
* **Texte OCR (n)** shows the recognized text with the same pieces highlighted.

**Right: the fields**

* **À contrôler (n)** (To check) lists the uncertain text with its page and
  confidence. Click an entry to jump to its rectangle.
* The editable fields follow. You can change values, add rows with **Ajouter
  une ligne**, and delete rows.

.. list-table:: Field hints
   :header-rows: 1
   :widths: 25 75

   * - Appearance
     - Meaning
   * - Orange highlight
     - The value comes from text OCR was unsure about.
   * - Red outline
     - The value does not appear word for word in the OCR text. It may have been
       reformatted or restored by the model, or it may be wrong.

How to verify
-------------

1. Go through the **À contrôler** list and compare each rectangle with the field
   that uses it.
2. Check every red-outlined field.
3. Check totals, dates, and identifiers even when nothing is flagged.
4. Add anything important that is missing.
5. Choose **Marquer comme vérifiée** (Mark as verified).

The corrected version is saved with your matricule and the time. The model's
original answer is kept unchanged.

Cleaning the OCR text
---------------------

In the **Texte OCR** tab, **Modifier le texte** (Edit text) lets you remove
gibberish and stray symbols, page by page. **Terminer** (Done) returns to the
highlighted view, where removed text no longer appears in the list to check.
**Rétablir l’original** (Restore original) undoes your changes. The text is saved
when you mark the document verified, and the OCR's own reading is kept.

Cleaning the text does not re-run the model or change its fields: correct those
on the right. Only the fields, never the text, are used as reference for later
documents.

Your corrected values are also what later extractions of similar documents see.
Until you verify a document, its doubtful values are kept out of that reference
data, so check them carefully: once verified they are trusted.

.. important::

   **An empty "À contrôler" list does not mean the result is correct.** OCR can
   be confidently wrong, and the model can misplace or omit a correctly read
   value.

Known quirks
------------

* Decorative rows (asterisks, dotted lines) are sometimes misread as characters
  and boxed. Ignore them.
* The flagging threshold is set by the administrator (``OCR_LOW_CONFIDENCE``,
  default 0.85). Results keep the threshold in force when they were extracted.
* Verified corrections are stored but are **not yet used** to improve later
  extractions.
