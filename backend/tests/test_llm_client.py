import json
import unittest
from unittest.mock import patch

import httpx

from backend.llm.client import chat_completion


def sse(*payloads, done=True):
    lines = [": keep-alive", ""]
    for payload in payloads:
        text = payload if isinstance(payload, str) else json.dumps(payload)
        lines.append(f"data: {text}")
        lines.append("")
    if done:
        lines.append("data: [DONE]")
    return lines


def delta_chunk(
    content=None,
    *,
    finish_reason=None,
    usage=None,
    reasoning_content=None,
):
    delta = {}
    if content is not None:
        delta["content"] = content
    if reasoning_content is not None:
        delta["reasoning_content"] = reasoning_content
    payload = {
        "choices": [
            {
                "delta": delta,
                "finish_reason": finish_reason,
            }
        ]
    }
    if usage is not None:
        payload["usage"] = usage
    return payload


class FakeStreamResponse:
    def __init__(self, lines, *, status_code=200, stream_error=None):
        self.lines = lines
        self.status_code = status_code
        self.stream_error = stream_error

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc_value, traceback):
        return None

    @property
    def is_error(self):
        return self.status_code >= 400

    async def aread(self):
        return b""

    def raise_for_status(self):
        if self.is_error:
            request = httpx.Request("POST", "http://llama/v1/chat/completions")
            response = httpx.Response(self.status_code, request=request)
            raise httpx.HTTPStatusError(
                "error", request=request, response=response
            )

    async def aiter_lines(self):
        if self.stream_error is not None:
            raise self.stream_error
        for line in self.lines:
            yield line


class FakeAsyncClient:
    def __init__(self, *responses, **kwargs):
        self.responses = iter(responses)
        self.timeout = kwargs.get("timeout")
        self.requests = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc_value, traceback):
        return None

    def stream(self, method, url, json):
        self.requests.append({"method": method, "url": url, "json": json})
        return next(self.responses)


class ChatCompletionTests(unittest.IsolatedAsyncioTestCase):
    async def test_streams_content_usage_and_request_options(self):
        client = FakeAsyncClient(
            FakeStreamResponse(
                sse(
                    delta_chunk(
                        "res",
                        reasoning_content="This stays hidden",
                    ),
                    delta_chunk("ult", finish_reason="stop"),
                    {
                        "choices": [],
                        "usage": {"prompt_tokens": 23, "completion_tokens": 5},
                    },
                )
            )
        )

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
        self.assertEqual(result.finish_reason, "stop")
        self.assertEqual(result.continuation_count, 0)
        self.assertEqual(len(client.requests), 1)
        request = client.requests[0]
        self.assertEqual(request["method"], "POST")
        self.assertEqual(request["url"], "http://llama/v1/chat/completions")
        self.assertTrue(request["json"]["stream"])
        self.assertEqual(
            request["json"]["stream_options"],
            {"include_usage": True},
        )
        self.assertEqual(
            request["json"]["chat_template_kwargs"],
            {"enable_thinking": False},
        )
        self.assertEqual(
            request["json"]["response_format"],
            {"type": "json_object", "schema": {"type": "object"}},
        )

    async def test_configures_connect_read_write_and_pool_timeouts(self):
        captured = {}
        client = FakeAsyncClient(
            FakeStreamResponse(
                sse(delta_chunk("result", finish_reason="stop"))
            )
        )

        def factory(*args, **kwargs):
            captured.update(kwargs)
            return client

        with patch("backend.llm.client.httpx.AsyncClient", side_effect=factory):
            await chat_completion(
                base_url="http://llama/v1",
                model="test-model",
                messages=[{"role": "user", "content": "prompt"}],
                timeout_seconds=77,
            )

        timeout = captured["timeout"]
        self.assertIsInstance(timeout, httpx.Timeout)
        self.assertEqual(timeout.connect, 10.0)
        self.assertEqual(timeout.read, 77)
        self.assertEqual(timeout.write, 77)
        self.assertEqual(timeout.pool, 77)

    async def test_continues_truncated_output_and_sums_usage(self):
        client = FakeAsyncClient(
            FakeStreamResponse(
                sse(
                    delta_chunk(
                        '{"title":',
                        finish_reason="length",
                        reasoning_content="This stays hidden",
                    ),
                    {
                        "choices": [],
                        "usage": {"prompt_tokens": 20, "completion_tokens": 100},
                    },
                )
            ),
            FakeStreamResponse(
                sse(
                    delta_chunk('"Report"}', finish_reason="stop"),
                    {
                        "choices": [],
                        "usage": {"prompt_tokens": 30, "completion_tokens": 4},
                    },
                )
            ),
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
            FakeStreamResponse(
                sse(
                    delta_chunk(
                        None,
                        finish_reason="length",
                        reasoning_content="This stays hidden",
                    )
                )
            ),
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
        responses = [
            FakeStreamResponse(
                sse(delta_chunk("part", finish_reason="length"))
            )
            for _ in range(3)
        ]
        client = FakeAsyncClient(*responses)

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
        client = FakeAsyncClient(
            FakeStreamResponse(
                sse(
                    delta_chunk("result", finish_reason="stop"),
                    {
                        "choices": [],
                        "usage": {"prompt_tokens": -1, "completion_tokens": True},
                    },
                )
            )
        )

        with patch("backend.llm.client.httpx.AsyncClient", return_value=client):
            result = await chat_completion(
                base_url="http://llama/v1",
                model="test-model",
                messages=[{"role": "user", "content": "prompt"}],
            )

        self.assertEqual(result.content, "result")
        self.assertIsNone(result.prompt_tokens)
        self.assertIsNone(result.completion_tokens)

    async def test_stream_timeout_is_propagated(self):
        request = httpx.Request("POST", "http://llama/v1/chat/completions")
        client = FakeAsyncClient(
            FakeStreamResponse(
                [],
                stream_error=httpx.ReadTimeout("timed out", request=request),
            )
        )

        with patch("backend.llm.client.httpx.AsyncClient", return_value=client):
            with self.assertRaises(httpx.ReadTimeout):
                await chat_completion(
                    base_url="http://llama/v1",
                    model="test-model",
                    messages=[{"role": "user", "content": "prompt"}],
                )

    async def test_embedded_stream_error_raises(self):
        client = FakeAsyncClient(
            FakeStreamResponse(
                sse({"error": {"message": "boom"}}, done=False)
            )
        )

        with patch("backend.llm.client.httpx.AsyncClient", return_value=client):
            with self.assertRaisesRegex(RuntimeError, "boom"):
                await chat_completion(
                    base_url="http://llama/v1",
                    model="test-model",
                    messages=[{"role": "user", "content": "prompt"}],
                )

    async def test_http_error_raises_status_error(self):
        client = FakeAsyncClient(FakeStreamResponse([], status_code=500))

        with patch("backend.llm.client.httpx.AsyncClient", return_value=client):
            with self.assertRaises(httpx.HTTPStatusError):
                await chat_completion(
                    base_url="http://llama/v1",
                    model="test-model",
                    messages=[{"role": "user", "content": "prompt"}],
                )


if __name__ == "__main__":
    unittest.main()
