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
    def __init__(self, payload):
        self.payload = payload
        self.request = None
        self.exit_args = None

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc_value, traceback):
        self.exit_args = (exc_type, exc_value, traceback)
        return None

    async def post(self, url, json):
        self.request = {"url": url, "json": json}
        return FakeResponse(self.payload)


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
            )

        self.assertEqual(result.content, "result")
        self.assertEqual(result.prompt_tokens, 23)
        self.assertEqual(result.completion_tokens, 5)
        self.assertEqual(client.request["url"], "http://llama/v1/chat/completions")
        self.assertEqual(client.exit_args, (None, None, None))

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
