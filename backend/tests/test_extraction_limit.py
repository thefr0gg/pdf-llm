import asyncio
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import HTTPException

from backend.routes import pdf_route


def auth_for(matricule):
    return SimpleNamespace(
        get_current_user=lambda _: SimpleNamespace(matricule=matricule)
    )


class ExtractionSlotTests(unittest.TestCase):
    def test_each_user_is_limited_until_one_finishes(self):
        async def scenario():

            def slot(user):
                return pdf_route._extraction_slot(None, auth_for(user))

            first, second = slot("u1"), slot("u1")
            await anext(first)
            await anext(second)

            with self.assertRaises(HTTPException) as caught:
                await anext(slot("u1"))
            self.assertEqual(caught.exception.status_code, 429)

            other = slot("u2")
            await anext(other)

            await first.aclose()
            third = slot("u1")
            await anext(third)

            for held in (second, third, other):
                await held.aclose()

        with patch.object(
            pdf_route, "get_llm_config", return_value={"max_pdf_files_per_upload": 2}
        ):
            asyncio.run(scenario())
        self.assertEqual(pdf_route._active_extractions, {})


if __name__ == "__main__":
    unittest.main()
