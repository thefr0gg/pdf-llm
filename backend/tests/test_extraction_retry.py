import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from backend.rag import ReferencePassage
from backend.routes import pdf_route

REFERENCE = ReferencePassage("other", "other.pdf", 1, "Party: Elsewhere", 0.95)
CONFIG = {"model_name": "qwen3.5-4b", "extraction_prompt": "{text}"}


class CutOffAnswerTests(unittest.IsolatedAsyncioTestCase):
    async def ask(self, references, *finish_reasons):
        answers = [SimpleNamespace(finish_reason=reason) for reason in finish_reasons]
        model = AsyncMock(side_effect=answers)
        with patch.object(pdf_route, "chat_completion", model):
            completion = await pdf_route._ask_model(
                "TOTAL 5,40",
                config=CONFIG,
                custom_prompt="",
                references=references,
                part_number=1,
                part_count=1,
            )
        prompts = [str(call.kwargs["messages"]) for call in model.await_args_list]
        return completion.finish_reason, ["Elsewhere" in prompt for prompt in prompts]

    async def test_retries_without_references_after_every_temperature(self):
        cut = ["length"] * len(pdf_route.TEMPERATURES)

        reason, with_reference = await self.ask([REFERENCE], *cut, "stop")

        self.assertEqual(reason, "stop")
        self.assertEqual(with_reference, [True] * len(cut) + [False])

    async def test_one_call_when_the_first_answer_is_whole(self):
        self.assertEqual(await self.ask([REFERENCE], "stop"), ("stop", [True]))

    async def test_gives_back_the_cut_off_answer_when_nothing_helps(self):
        cut = ["length"] * len(pdf_route.TEMPERATURES)

        reason, _ = await self.ask([], *cut)

        self.assertEqual(reason, "length")


if __name__ == "__main__":
    unittest.main()
