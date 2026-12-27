import unittest

from backend.ocr_noise import clean_line, is_cjk_page
from backend.pdf_ocr import layout_text


def _clean(line, cjk_page=False):
    return clean_line(line, cjk_page=cjk_page)


class CleanLineTests(unittest.TestCase):
    def test_removes_printed_rules(self):
        for line in ("**********", "======", "+-+-+-"):
            self.assertEqual(_clean(line), "")

    def test_keeps_short_marks_and_masked_fields(self):
        for line in ("**", "€", "##/##", "************2825"):
            self.assertEqual(_clean(line), line)

    def test_removes_rules_misread_as_cjk(self):
        for line in (
            "******冰*************木***冰***",
            "*火火****",
            "本本本本本本",
            "米米",
        ):
            self.assertEqual(_clean(line), "")

    def test_strips_cjk_from_a_masked_number_and_keeps_its_digits(self):
        self.assertEqual(_clean("花花科林#祛林特林排林0908"), "#0908")

    def test_keeps_cjk_beside_other_text(self):
        for line in ("890元", "Wok 火锅 House", "总额"):
            self.assertEqual(_clean(line), line)

    def test_leaves_a_cjk_page_alone(self):
        for line in ("总额", "谢谢", "****冰****"):
            self.assertEqual(_clean(line, cjk_page=True), line)


class CjkPageTests(unittest.TestCase):
    def test_misread_rules_do_not_make_a_page_cjk(self):
        self.assertFalse(is_cjk_page(["TOTAL", "5,40", "**冰**", "*木*", "#米#0908"]))

    def test_two_lines_on_a_short_page_do_not(self):
        self.assertFalse(is_cjk_page(["TOTAL", "米米"]))

    def test_chinese_text_does(self):
        self.assertTrue(is_cjk_page(["总额", "小计", "付款", "88.00"]))


class LayoutTests(unittest.TestCase):
    def test_noise_leaves_the_text_and_the_uncertain_list(self):
        prediction = {
            "rec_texts": ["TOTAL", "米米", "******"],
            "rec_scores": [0.99, 0.3, 0.4],
            "rec_boxes": [[0, 0, 10, 10], [0, 20, 10, 30], [0, 40, 10, 50]],
        }

        text, marked, uncertain = layout_text([prediction], low_confidence=0.85)

        self.assertEqual((text, marked, uncertain), ("TOTAL", "TOTAL", []))


if __name__ == "__main__":
    unittest.main()
