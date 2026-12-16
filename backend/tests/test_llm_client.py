import unittest
from unittest.mock import patch

from backend.llm.client import chat_completion


class FakeResponse:
    def __init__(self, payload):
        self.payload = payload

    def raise_for_status(self):
        pass

    def json(self):
        return self.payload


class FakeAsyncClient:
    def __init__(self, *payloads):
        self.payloads = iter(payloads)
        self.request = None
        self.requests = []
        self.exit_args = None

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc_value, traceback):
        self.exit_args = (exc_type, exc_value, traceback)
        return None

    async def post(self, url, json):
        self.request = {"url": url, "json": json}
        self.requests.append(self.request)
        return FakeResponse(next(self.payloads))


class ChatCompletionTests(unittest.IsolatedAsyncioTestCase):
    async def test_returns_content_and_token_usage(self):
        payload = {
            "choices": [{"message": {"content": "result"}}],
            "usage": {"prompt_tokens": 23, "completion_tokens": 5},
        }
        client = FakeAsyncClient(payload)

        with patch("backend.llm.client.httpx.AsyncClient", return_value=client):
            result = await chat_completion(
                base_url="http://llama/v1",
                model="test-model",
                messages=[{"role": "user", "content": "prompt"}],
                chat_template_kwargs={"enable_thinking": False},
                response_format={
                    "type": "json_object",
                    "schema": {"type": "object"},
                },
            )

        self.assertEqual(result.content, "result")
        self.assertEqual(result.prompt_tokens, 23)
        self.assertEqual(result.completion_tokens, 5)
        self.assertIsNone(result.finish_reason)
        self.assertEqual(result.continuation_count, 0)
        self.assertEqual(client.request["url"], "http://llama/v1/chat/completions")
        self.assertEqual(
            client.request["json"]["chat_template_kwargs"],
            {"enable_thinking": False},
        )
        self.assertEqual(
            client.request["json"]["response_format"],
            {"type": "json_object", "schema": {"type": "object"}},
        )
        self.assertEqual(client.exit_args, (None, None, None))

    async def test_continues_truncated_output_and_sums_usage(self):
        client = FakeAsyncClient(
            {
                "choices": [
                    {
                        "message": {
                            "content": '{"title":',
                            "reasoning_content": "This stays hidden",
                        },
                        "finish_reason": "length",
                    }
                ],
                "usage": {"prompt_tokens": 20, "completion_tokens": 100},
            },
            {
                "choices": [
                    {
                        "message": {"content": '"Report"}'},
                        "finish_reason": "stop",
                    }
                ],
                "usage": {"prompt_tokens": 30, "completion_tokens": 4},
            },
        )

        with patch("backend.llm.client.httpx.AsyncClient", return_value=client):
            result = await chat_completion(
                base_url="http://llama/v1",
                model="test-model",
                messages=[{"role": "user", "content": "prompt"}],
                max_tokens=100,
                max_continuations=1,
            )

        self.assertEqual(result.content, '{"title":"Report"}')
        self.assertEqual(result.finish_reason, "stop")
        self.assertEqual(result.continuation_count, 1)
        self.assertEqual(result.prompt_tokens, 50)
        self.assertEqual(result.completion_tokens, 104)
        continuation_messages = client.requests[1]["json"]["messages"]
        self.assertEqual(
            continuation_messages[-2],
            {"role": "assistant", "content": '{"title":'},
        )
        self.assertIn("Continue exactly", continuation_messages[-1]["content"])
        self.assertNotIn("This stays hidden", result.content)

    async def test_stops_after_empty_truncated_response(self):
        client = FakeAsyncClient(
            {
                "choices": [
                    {
                        "message": {
                            "content": None,
                            "reasoning_content": "This stays hidden",
                        },
                        "finish_reason": "length",
                    }
                ],
            },
        )

        with patch("backend.llm.client.httpx.AsyncClient", return_value=client):
            result = await chat_completion(
                base_url="http://llama/v1",
                model="test-model",
                messages=[{"role": "user", "content": "prompt"}],
                max_tokens=100,
                max_continuations=1,
            )

        self.assertEqual(result.content, "")
        self.assertEqual(result.finish_reason, "length")
        self.assertEqual(result.continuation_count, 0)
        self.assertEqual(len(client.requests), 1)
        self.assertNotIn(
            "This stays hidden",
            str(client.requests[0]["json"]["messages"]),
        )

    async def test_stops_after_the_configured_continuation_limit(self):
        truncated_response = {
            "choices": [
                {
                    "message": {"content": "part"},
                    "finish_reason": "length",
                }
            ],
        }
        client = FakeAsyncClient(
            truncated_response,
            truncated_response,
            truncated_response,
        )

        with patch("backend.llm.client.httpx.AsyncClient", return_value=client):
            result = await chat_completion(
                base_url="http://llama/v1",
                model="test-model",
                messages=[{"role": "user", "content": "prompt"}],
                max_tokens=100,
                max_continuations=2,
            )

        self.assertEqual(len(client.requests), 3)
        self.assertEqual(result.content, "partpartpart")
        self.assertEqual(result.finish_reason, "length")
        self.assertEqual(result.continuation_count, 2)

    async def test_missing_or_invalid_token_usage_is_unavailable(self):
        payload = {
            "choices": [{"message": {"content": "result"}}],
            "usage": {"prompt_tokens": -1, "completion_tokens": True},
        }
        client = FakeAsyncClient(payload)

        with patch("backend.llm.client.httpx.AsyncClient", return_value=client):
            result = await chat_completion(
                base_url="http://llama/v1",
                model="test-model",
                messages=[{"role": "user", "content": "prompt"}],
            )

        self.assertIsNone(result.prompt_tokens)
        self.assertIsNone(result.completion_tokens)


if __name__ == "__main__":
    unittest.main()
