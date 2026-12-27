"""Lazy local LLM loading and text generation."""

from threading import Lock
from typing import Iterator


class LocalLLM:
    def __init__(self, model_path: str, max_memory_mb: int) -> None:
        self.model_path = model_path
        self.max_memory_mb = max_memory_mb
        self.model = None
        self.tokenizer = None
        self._load_lock = Lock()

    def load(self) -> None:
        if self.model is not None:
            return

        with self._load_lock:
            if self.model is not None:
                return

            import torch
            from transformers import AutoModelForCausalLM, AutoTokenizer

            tokenizer = AutoTokenizer.from_pretrained(
                self.model_path,
                trust_remote_code=True,
            )
            model = AutoModelForCausalLM.from_pretrained(
                self.model_path,
                trust_remote_code=True,
                torch_dtype="auto",
                device_map="auto",
            )
            model.eval()

            self.tokenizer = tokenizer
            self.model = model

    def chat(
        self,
        messages: list[dict[str, str]],
        *,
        temperature: float,
        top_p: float,
        max_tokens: int,
    ) -> str:
        self.load()
        assert self.tokenizer is not None
        assert self.model is not None

        import torch

        prompt = self.tokenizer.apply_chat_template(
            messages,
            tokenize=True,
            add_generation_prompt=True,
            return_tensors="pt",
        )
        device = getattr(self.model, "device", None)
        if device is not None:
            prompt = prompt.to(device)

        with torch.inference_mode():
            output = self.model.generate(
                prompt,
                max_new_tokens=max_tokens,
                temperature=temperature,
                top_p=top_p,
                do_sample=temperature > 0,
                pad_token_id=self.tokenizer.eos_token_id,
            )

        generated = output[0][prompt.shape[-1] :]
        return self.tokenizer.decode(generated, skip_special_tokens=True).strip()

    def chat_stream(
        self,
        messages: list[dict[str, str]],
        *,
        temperature: float,
        top_p: float,
        max_tokens: int,
    ) -> Iterator[str]:
        self.load()
        assert self.tokenizer is not None
        assert self.model is not None

        import threading
        import torch
        from transformers import TextIteratorStreamer

        prompt = self.tokenizer.apply_chat_template(
            messages,
            tokenize=True,
            add_generation_prompt=True,
            return_tensors="pt",
        )
        device = getattr(self.model, "device", None)
        if device is not None:
            prompt = prompt.to(device)

        streamer = TextIteratorStreamer(
            self.tokenizer,
            skip_prompt=True,
            skip_special_tokens=True,
        )

        def generate() -> None:
            with torch.inference_mode():
                self.model.generate(
                    prompt,
                    max_new_tokens=max_tokens,
                    temperature=temperature,
                    top_p=top_p,
                    do_sample=temperature > 0,
                    pad_token_id=self.tokenizer.eos_token_id,
                    streamer=streamer,
                )

        thread = threading.Thread(target=generate, daemon=True)
        thread.start()

        for text in streamer:
            yield text


_llm: LocalLLM | None = None
_llm_lock = Lock()


def get_llm(model_path: str, max_memory_mb: int) -> LocalLLM:
    global _llm
    with _llm_lock:
        if _llm is None:
            _llm = LocalLLM(model_path, max_memory_mb)
        elif _llm.model_path != model_path or _llm.max_memory_mb != max_memory_mb:
            _llm = LocalLLM(model_path, max_memory_mb)
        return _llm


def reset_llm() -> None:
    global _llm
    with _llm_lock:
        _llm = None
