import sys
import unittest
from pathlib import Path
from types import ModuleType
from unittest.mock import patch

from backend.pdf_ocr import recognize_pdf_pages


class FakeRenderedPage:
    def to_pil(self):
        return self

    def copy(self):
        return self

    def save(self, _path):
        pass


class FakePdfPage:
    def get_size(self):
        return 595, 842

    def render(self, scale):
        return FakeRenderedPage()


class FakePdfDocument:
    def __enter__(self):
        return self

    def __exit__(self, _exc_type, _exc_value, _traceback):
        pass

    def __len__(self):
        return 3

    def __getitem__(self, _page_number):
        return FakePdfPage()


class FakeOcrPipeline:
    def predict(self, _image_path):
        return []


class PdfOcrProgressTests(unittest.TestCase):
    def test_reports_completed_pages(self):
        pdfium = ModuleType("pypdfium2")
        pdfium.PdfDocument = lambda _path: FakePdfDocument()
        progress = []

        with (
            patch.dict(sys.modules, {"pypdfium2": pdfium}),
            patch("backend.pdf_ocr._get_ocr_pipeline", return_value=FakeOcrPipeline()),
        ):
            result = recognize_pdf_pages(
                Path("sample.pdf"),
                [0, 1, 2],
                progress_callback=lambda current, total: progress.append(
                    (current, total)
                ),
            )

        self.assertEqual(list(result), [0, 1, 2])
        self.assertEqual(progress, [(1, 3), (2, 3), (3, 3)])


if __name__ == "__main__":
    unittest.main()
