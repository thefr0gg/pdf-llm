Accuracy Evaluation
===================

Measure before and after any change to OCR, prompts, the model, or settings.
``scripts/eval_extraction.py`` uses the same splitting, prompt, merging, and
retry code as production, with the default prompt and without retrieval.

Preparing the expected answers
------------------------------

Create one JSON file per document in ``data/eval/gold/`` (not tracked by Git):

.. code-block:: json

   {
     "file": "archive/2024/de/receipt.pdf",
     "checked": true,
     "amounts": ["12.50"],
     "dates": ["2024-07-15"],
     "identifiers": ["DE123456789"],
     "parties": ["Example GmbH"]
   }

List only values printed on the document that must be extracted. Write dates as
``YYYY-MM-DD``. Set ``checked`` to ``true`` once a person has compared the file
with the document.

Running
-------

With llama.cpp running:

.. code-block:: powershell

   poetry run python scripts/eval_extraction.py --variant layout --base-url http://127.0.0.1:8080/v1

``--variant plain``
    Bare OCR lines.

``--variant layout``
    Rebuilt rows with confidence markers, as in production.

``--language``
    OCR language, default ``fr``.

``--model``
    Model ID, default ``qwen3.5-4b-q4_k_m.gguf``.

OCR output is cached in ``data/eval/ocr/``; delete it after changing OCR
settings or code that affects recognition. Reports are written to
``data/eval/report-<variant>.json``.

Reading the score
-----------------

The score is **recall**: the share of expected values found in the answer.

* It does not penalize wrong or invented extra values.
* A document that fails counts every value as missed.
* Results vary between runs. Run at least twice and distrust small differences.

Recorded results
----------------

27 December 2026, 20 receipts, Qwen3.5-4B Q4_K_M, values found out of 129:

.. list-table::
   :header-rows: 1
   :widths: 40 30 30

   * - Variant
     - Run 1
     - Run 2
   * - ``plain``
     - 126 (97.7%)
     - 124 (96.1%)
   * - ``layout``
     - 125 (96.9%)
     - 124 (96.1%)

No accuracy gain from the layout format was demonstrated on this set. The
expected answers had **not** been checked by a person, and the set is small and
limited to receipts. Treat these figures as a starting point, not as the
accuracy to expect on your documents. Effects of retrieval are not measured.
