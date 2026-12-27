import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend.llm.config import get_llm_config, set_llm_config


class LlmConfigTests(unittest.TestCase):
    def test_pdf_upload_limit_defaults_and_persists(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            config_path = Path(temp_dir) / "llm-config.json"
            with patch("backend.llm.config.settings.llm_config_path", str(config_path)):
                self.assertEqual(get_llm_config()["max_pdf_files_per_upload"], 10)

                saved = set_llm_config(
                    model_path="model.gguf",
                    model_name="test-model",
                    max_memory_mb=8192,
                    max_pdf_files_per_upload=4,
                )

                self.assertEqual(saved["max_pdf_files_per_upload"], 4)
                self.assertEqual(
                    json.loads(config_path.read_text(encoding="utf-8"))[
                        "max_pdf_files_per_upload"
                    ],
                    4,
                )

    def test_pdf_upload_limit_must_be_between_one_and_one_hundred(self):
        for limit in (0, 101):
            with self.subTest(limit=limit):
                with self.assertRaises(ValueError):
                    set_llm_config(
                        model_path="model.gguf",
                        model_name="test-model",
                        max_memory_mb=8192,
                        max_pdf_files_per_upload=limit,
                    )

    def test_prompt_without_the_text_placeholder_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "placeholder"):
            set_llm_config(
                model_path="model.gguf",
                model_name="test-model",
                max_memory_mb=8192,
                extraction_prompt="Extract the totals.",
            )


if __name__ == "__main__":
    unittest.main()
