import unittest

from backend.extraction import build_messages, merge_extractions, split_document
from backend.llm.extraction_schema import LLMExtractionData
from backend.pdf_ocr import layout_text


def page(*lines: tuple[str, float, list[int]]) -> list[dict]:
    return [
        {
            "res": {
                "rec_texts": [text for text, _, _ in lines],
                "rec_scores": [score for _, score, _ in lines],
                "rec_boxes": [box for _, _, box in lines],
            }
        }
    ]


def extraction(**values) -> LLMExtractionData:
    data = {
        "document_type": None,
        "title": None,
        "summary": None,
        "parties": [],
        "dates": [],
        "amounts": [],
        "identifiers": [],
        "key_values": [],
    }
    data.update(values)
    return LLMExtractionData.model_validate(data)


class LayoutTextTests(unittest.TestCase):
    def test_puts_a_label_and_its_amount_on_one_row(self):
        # Recognition order lists the labels first, then the prices.
        text, _, _ = layout_text(
            page(
                ("Coffee", 0.99, [10, 10, 100, 30]),
                ("Total", 0.99, [10, 40, 100, 60]),
                ("2,50", 0.99, [300, 12, 360, 32]),
                ("2,50", 0.99, [300, 42, 360, 62]),
            )
        )
        self.assertEqual(text, "Coffee  2,50\nTotal  2,50")

    def test_follows_a_tilted_row(self):
        text, _, _ = layout_text(
            page(
                ("a", 0.99, [0, 0, 100, 20]),
                ("b", 0.99, [110, 8, 210, 28]),
                ("c", 0.99, [220, 16, 320, 36]),
            )
        )
        self.assertEqual(text, "a  b  c")

    def test_marks_only_low_confidence_text(self):
        text, marked, uncertain = layout_text(
            page(
                ("Total", 0.99, [10, 10, 100, 30]),
                ("1?0", 0.52, [300, 10, 360, 30]),
            ),
            low_confidence=0.85,
        )
        self.assertEqual(text, "Total  1?0")
        self.assertEqual(marked, "Total  1?0 \u27e8?0.52\u27e9")
        self.assertEqual(uncertain, ["1?0"])


class SplitDocumentTests(unittest.TestCase):
    def test_short_documents_stay_whole(self):
        self.assertEqual(split_document(["a\nb", "c"], 100), ["a\nb\n\nc"])

    def test_long_documents_lose_nothing(self):
        pages = ["\n".join(f"line {n}" for n in range(50)), "x" * 130]
        parts = split_document(pages, 60)
        self.assertTrue(all(len(part) <= 60 for part in parts))
        self.assertEqual(
            "".join(parts).replace("\n", ""), "".join(pages).replace("\n", "")
        )


class BuildMessagesTests(unittest.TestCase):
    def test_explains_markers_only_when_present(self):
        saved_without_placeholder = build_messages(
            "abc", extraction_prompt="Extract totals."
        )
        self.assertEqual(
            saved_without_placeholder[1]["content"], "Extract totals.\n\nPDF TEXT:\nabc"
        )
        plain = build_messages("abc", extraction_prompt="{text}")
        marked = build_messages("abc \u27e8?0.40\u27e9", extraction_prompt="{text}")
        self.assertNotIn("low confidence", plain[0]["content"])
        self.assertIn("low confidence", marked[0]["content"])


class MergeExtractionsTests(unittest.TestCase):
    def test_merges_parts_and_strips_markers(self):
        total = {"label": "Total", "value": "10 \u27e8?0.50\u27e9", "currency": None}
        merged = merge_extractions(
            [
                extraction(title="Invoice", amounts=[total]),
                extraction(title="Other", amounts=[total]),
            ]
        )
        self.assertEqual(merged.title, "Invoice")
        self.assertEqual([item.value for item in merged.amounts], ["10"])


if __name__ == "__main__":
    unittest.main()
