from __future__ import annotations

import asyncio
import os
from dataclasses import dataclass, field
from typing import Any

import httpx


class LLMNotConfigured(RuntimeError):
    """Provider not configured. Deterministic fallbacks should be used."""


# OpenAI-compatible providers share /v1/chat/completions (some need no key locally).
OPENAI_COMPATIBLE = {
    "openai",
    "openai-compatible",
    "nvidia",
    "ollama",
    "vllm",
    "lmstudio",
    "openrouter",
    "groq",
    "together",
    "fireworks",
    "mistral",
    "deepseek",
    "perplexity",
    "litellm",
}
NATIVE = {
    "azure-openai",
    "azure",
    "anthropic",
    "claude",
    "gemini",
    "google",
    "bedrock",
    "aws",
    "cohere",
}
SUPPORTED_PROVIDERS: tuple[str, ...] = tuple(sorted(OPENAI_COMPATIBLE | NATIVE))

PROVIDER_DEFAULT_BASE_URLS: dict[str, str] = {
    "openai": "https://api.openai.com/v1",
    "nvidia": "https://integrate.api.nvidia.com/v1",
    "openrouter": "https://openrouter.ai/api/v1",
    "groq": "https://api.groq.com/openai/v1",
    "together": "https://api.together.xyz/v1",
    "fireworks": "https://api.fireworks.ai/inference/v1",
    "mistral": "https://api.mistral.ai/v1",
    "deepseek": "https://api.deepseek.com",
    "perplexity": "https://api.perplexity.ai",
    "ollama": "http://localhost:11434/v1",
    "vllm": "http://localhost:8000/v1",
    "lmstudio": "http://localhost:1234/v1",
    "litellm": "http://localhost:4000/v1",
    "anthropic": "https://api.anthropic.com",
    "gemini": "https://generativelanguage.googleapis.com",
    "cohere": "https://api.cohere.com",
}

PROVIDER_DEFAULT_MODELS: dict[str, str] = {
    "openai": "gpt-4o-mini",
    "nvidia": "meta/llama-3.1-8b-instruct",
    "openrouter": "openai/gpt-4o-mini",
    "groq": "llama-3.1-8b-instant",
    "together": "meta-llama/Llama-3.1-8B-Instruct-Turbo",
    "fireworks": "accounts/fireworks/models/llama-v3p1-8b-instruct",
    "mistral": "mistral-small-latest",
    "deepseek": "deepseek-chat",
    "perplexity": "sonar",
    "ollama": "llama3.1",
    "vllm": "meta-llama/Llama-3.1-8B-Instruct",
    "lmstudio": "local-model",
    "litellm": "gpt-4o-mini",
    "anthropic": "claude-3-5-sonnet-latest",
    "gemini": "gemini-1.5-flash",
    "cohere": "command-r-plus",
    "bedrock": "anthropic.claude-3-5-sonnet-20240620-v1:0",
}

# provider -> env vars checked for API key (first match wins; LLM_API_KEY always last)
PROVIDER_API_KEY_ENV: dict[str, tuple[str, ...]] = {
    "openai": ("OPENAI_API_KEY",),
    "nvidia": ("NVIDIA_API_KEY",),
    "azure-openai": ("AZURE_OPENAI_API_KEY", "AZURE_OPENAI_KEY"),
    "azure": ("AZURE_OPENAI_API_KEY", "AZURE_OPENAI_KEY"),
    "anthropic": ("ANTHROPIC_API_KEY", "CLAUDE_API_KEY"),
    "claude": ("ANTHROPIC_API_KEY", "CLAUDE_API_KEY"),
    "gemini": ("GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENAI_API_KEY"),
    "google": ("GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENAI_API_KEY"),
    "openrouter": ("OPENROUTER_API_KEY",),
    "groq": ("GROQ_API_KEY",),
    "together": ("TOGETHER_API_KEY",),
    "fireworks": ("FIREWORKS_API_KEY",),
    "mistral": ("MISTRAL_API_KEY",),
    "deepseek": ("DEEPSEEK_API_KEY",),
    "perplexity": ("PERPLEXITY_API_KEY",),
    "cohere": ("COHERE_API_KEY",),
    "bedrock": ("AWS_ACCESS_KEY_ID",),  # boto3 also uses AWS_SECRET_ACCESS_KEY / IAM
}

KEYLESS_PROVIDERS = {"ollama", "vllm", "lmstudio", "litellm", "openai-compatible", "bedrock"}


def _norm_provider(p: str) -> str:
    p = p.strip().lower()
    aliases = {"azure": "azure-openai", "claude": "anthropic", "google": "gemini", "aws": "bedrock"}
    return aliases.get(p, p)


@dataclass
class LLMConfig:
    api_key: str | None
    base_url: str
    model: str
    provider: str = "nvidia"
    timeout: float = 60.0
    api_version: str | None = None
    region: str | None = None
    extra_headers: dict[str, str] = field(default_factory=dict)
    extra_params: dict[str, Any] = field(default_factory=dict)

    @classmethod
    def from_env(
        cls,
        *,
        model_env: str = "LLM_MODEL",
        base_url_env: str = "LLM_BASE_URL",
        provider_env: str = "LLM_PROVIDER",
    ) -> LLMConfig:
        raw_provider = os.environ.get(provider_env)
        if not raw_provider and provider_env != "LLM_PROVIDER":
            # Provider-specific override falls back to the global provider.
            raw_provider = os.environ.get("LLM_PROVIDER")
        provider = _norm_provider(raw_provider or "nvidia")
        api_key = _api_key_from_env(provider)
        base_url = (
            os.environ.get(base_url_env)
            or os.environ.get("LLM_BASE_URL")
            or os.environ.get("OPENAI_BASE_URL")
            or os.environ.get("AZURE_OPENAI_ENDPOINT")
            or PROVIDER_DEFAULT_BASE_URLS.get(provider, "")
        ).rstrip("/")
        model = (
            os.environ.get(model_env)
            or os.environ.get("LLM_MODEL")
            or PROVIDER_DEFAULT_MODELS.get(provider, "gpt-4o-mini")
        )
        api_version = os.environ.get("AZURE_OPENAI_API_VERSION") or os.environ.get(
            "OPENAI_API_VERSION"
        )
        region = (
            os.environ.get("AWS_REGION")
            or os.environ.get("AWS_DEFAULT_REGION")
            or os.environ.get("BEDROCK_REGION")
        )
        return cls(
            api_key=api_key,
            base_url=base_url,
            model=model,
            provider=provider,
            api_version=api_version,
            region=region,
        )


def _api_key_from_env(provider: str) -> str | None:
    if os.environ.get("LLM_API_KEY"):
        return os.environ["LLM_API_KEY"]
    for env in PROVIDER_API_KEY_ENV.get(provider, ()):
        if os.environ.get(env):
            return os.environ[env]
    return None


class LLMClient:
    """Provider-agnostic chat client. Every call wrapped with LLMOps tracing.

    Supports OpenAI + all major providers natively (Anthropic, Gemini, Azure OpenAI, AWS Bedrock, Cohere)
    plus any OpenAI-compatible endpoint (Ollama, vLLM, LM Studio, OpenRouter, Groq, Together, Fireworks,
    Mistral, DeepSeek, Perplexity, LiteLLM proxy, local LoRA serving).
    """

    def __init__(self, config: LLMConfig | None = None, tracer: Any | None = None) -> None:
        self.config = config or LLMConfig.from_env()
        self.tracer = tracer

    @classmethod
    def for_job_extractor(cls, tracer: Any | None = None) -> LLMClient:
        cfg = LLMConfig.from_env(
            model_env="JOB_EXTRACTOR_MODEL",
            base_url_env="JOB_EXTRACTOR_BASE_URL",
            provider_env="JOB_EXTRACTOR_PROVIDER",
        )
        if os.environ.get("JOB_EXTRACTOR_API_KEY"):
            cfg.api_key = os.environ["JOB_EXTRACTOR_API_KEY"]
        return cls(cfg, tracer)

    @property
    def provider(self) -> str:
        return self.config.provider

    def is_configured(self) -> bool:
        if self.config.provider in KEYLESS_PROVIDERS:
            return bool(self.config.base_url) or self.config.provider == "bedrock"
        return bool(self.config.api_key)

    async def complete(
        self,
        prompt: str,
        *,
        system: str | None = None,
        model: str | None = None,
        purpose: str = "completion",
        temperature: float = 0.0,
        max_tokens: int = 2048,
    ) -> str:
        if not self.is_configured():
            raise LLMNotConfigured(
                f"Provider '{self.config.provider}' not configured. Set LLM_API_KEY / provider key + LLM_BASE_URL + model."
            )
        used_model = model or self.config.model
        messages: list[dict[str, str]] = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})

        trace = self._start_trace(purpose=purpose, model=used_model, prompt=prompt, system=system)
        try:
            content, usage = await self._dispatch(
                messages, model=used_model, temperature=temperature, max_tokens=max_tokens
            )
            self._end_trace(trace, output=content, usage=usage, error=None)
            return content
        except Exception as exc:
            self._end_trace(trace, output=None, usage={}, error=str(exc))
            raise

    async def _dispatch(
        self, messages: list[dict[str, str]], *, model: str, temperature: float, max_tokens: int
    ) -> tuple[str, dict[str, Any]]:
        p = self.config.provider
        if p == "azure-openai":
            return await self._azure_openai(
                messages, model=model, temperature=temperature, max_tokens=max_tokens
            )
        if p == "anthropic":
            return await self._anthropic(
                messages, model=model, temperature=temperature, max_tokens=max_tokens
            )
        if p == "gemini":
            return await self._gemini(
                messages, model=model, temperature=temperature, max_tokens=max_tokens
            )
        if p == "bedrock":
            return await self._bedrock(
                messages, model=model, temperature=temperature, max_tokens=max_tokens
            )
        if p == "cohere":
            return await self._cohere(
                messages, model=model, temperature=temperature, max_tokens=max_tokens
            )
        if p == "litellm":
            return await self._litellm(
                messages, model=model, temperature=temperature, max_tokens=max_tokens
            )
        return await self._openai_compatible(
            messages, model=model, temperature=temperature, max_tokens=max_tokens
        )

    async def _openai_compatible(
        self, messages: list[dict[str, str]], *, model: str, temperature: float, max_tokens: int
    ) -> tuple[str, dict[str, Any]]:
        headers = {"Content-Type": "application/json", **self.config.extra_headers}
        if self.config.api_key:
            headers["Authorization"] = f"Bearer {self.config.api_key}"
        body: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            **self.config.extra_params,
        }
        async with httpx.AsyncClient(timeout=self.config.timeout) as client:
            resp = await client.post(
                f"{self.config.base_url}/chat/completions", headers=headers, json=body
            )
            resp.raise_for_status()
            data: dict[str, Any] = resp.json()
        content = str(data["choices"][0]["message"]["content"])
        return content, data.get("usage", {})

    async def _azure_openai(
        self, messages: list[dict[str, str]], *, model: str, temperature: float, max_tokens: int
    ) -> tuple[str, dict[str, Any]]:
        base = self.config.base_url.rstrip("/")
        if "/openai/deployments/" not in base:
            base = f"{base}/openai/deployments/{model}"
        api_version = self.config.api_version or "2024-06-01"
        headers = {
            "Content-Type": "application/json",
            "api-key": self.config.api_key or "",
            **self.config.extra_headers,
        }
        body = {
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            **self.config.extra_params,
        }
        async with httpx.AsyncClient(timeout=self.config.timeout) as client:
            resp = await client.post(
                f"{base}/chat/completions?api-version={api_version}", headers=headers, json=body
            )
            resp.raise_for_status()
            data = resp.json()
        content = str(data["choices"][0]["message"]["content"])
        return content, data.get("usage", {})

    async def _anthropic(
        self, messages: list[dict[str, str]], *, model: str, temperature: float, max_tokens: int
    ) -> tuple[str, dict[str, Any]]:
        system = "\n".join(m["content"] for m in messages if m["role"] == "system") or None
        conv = [
            {"role": m["role"], "content": m["content"]} for m in messages if m["role"] != "system"
        ]
        headers = {
            "Content-Type": "application/json",
            "x-api-key": self.config.api_key or "",
            "anthropic-version": "2023-06-01",
            **self.config.extra_headers,
        }
        body: dict[str, Any] = {
            "model": model,
            "max_tokens": max_tokens,
            "messages": conv,
            "temperature": temperature,
            **self.config.extra_params,
        }
        if system:
            body["system"] = system
        async with httpx.AsyncClient(timeout=self.config.timeout) as client:
            resp = await client.post(
                f"{self.config.base_url}/v1/messages", headers=headers, json=body
            )
            resp.raise_for_status()
            data = resp.json()
        text = "".join(
            block.get("text", "")
            for block in data.get("content", [])
            if block.get("type") == "text"
        )
        return text, data.get("usage", {})

    async def _gemini(
        self, messages: list[dict[str, str]], *, model: str, temperature: float, max_tokens: int
    ) -> tuple[str, dict[str, Any]]:
        system = "\n".join(m["content"] for m in messages if m["role"] == "system") or None
        contents = [
            {"role": "user" if m["role"] == "user" else "model", "parts": [{"text": m["content"]}]}
            for m in messages
            if m["role"] != "system"
        ]
        body: dict[str, Any] = {
            "contents": contents,
            "generationConfig": {"temperature": temperature, "maxOutputTokens": max_tokens},
            **self.config.extra_params,
        }
        if system:
            body["systemInstruction"] = {"parts": [{"text": system}]}
        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": self.config.api_key or "",
            **self.config.extra_headers,
        }
        url = f"{self.config.base_url}/v1beta/models/{model}:generateContent"
        async with httpx.AsyncClient(timeout=self.config.timeout) as client:
            resp = await client.post(url, headers=headers, json=body)
            resp.raise_for_status()
            data = resp.json()
        parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
        text = "".join(p.get("text", "") for p in parts)
        return text, data.get("usageMetadata", {})

    async def _cohere(
        self, messages: list[dict[str, str]], *, model: str, temperature: float, max_tokens: int
    ) -> tuple[str, dict[str, Any]]:
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {self.config.api_key or ''}",
            **self.config.extra_headers,
        }
        body = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
            **self.config.extra_params,
        }
        async with httpx.AsyncClient(timeout=self.config.timeout) as client:
            resp = await client.post(f"{self.config.base_url}/v2/chat", headers=headers, json=body)
            resp.raise_for_status()
            data = resp.json()
        msg = data.get("message", {})
        content = msg.get("content", [])
        if isinstance(content, str):
            text = content
        else:
            text = "".join(c.get("text", "") for c in content if isinstance(c, dict))
        return text, data.get("usage", {})

    async def _bedrock(
        self, messages: list[dict[str, str]], *, model: str, temperature: float, max_tokens: int
    ) -> tuple[str, dict[str, Any]]:
        try:
            import boto3
        except ImportError as exc:
            raise LLMNotConfigured(
                "AWS Bedrock requires optional 'boto3'. pip install boto3"
            ) from exc
        system = [{"text": m["content"]} for m in messages if m["role"] == "system"]
        conv = [
            {"role": m["role"], "content": [{"text": m["content"]}]}
            for m in messages
            if m["role"] != "system"
        ]
        region = (
            self.config.region
            or os.environ.get("AWS_REGION")
            or os.environ.get("AWS_DEFAULT_REGION")
        )
        kwargs: dict[str, Any] = {
            "modelId": model,
            "messages": conv,
            "inferenceConfig": {"temperature": temperature, "maxTokens": max_tokens},
        }
        if system:
            kwargs["system"] = system
        client = boto3.client("bedrock-runtime", region_name=region)
        resp = await asyncio.to_thread(client.converse, **kwargs)
        out = resp.get("output", {}).get("message", {}).get("content", [])
        text = "".join(c.get("text", "") for c in out)
        return text, resp.get("usage", {})

    async def _litellm(
        self, messages: list[dict[str, str]], *, model: str, temperature: float, max_tokens: int
    ) -> tuple[str, dict[str, Any]]:
        try:
            import litellm
        except ImportError:
            # Fall back to OpenAI-compatible LiteLLM proxy.
            return await self._openai_compatible(
                messages, model=model, temperature=temperature, max_tokens=max_tokens
            )
        resp = await litellm.acompletion(
            model=model, messages=messages, temperature=temperature, max_tokens=max_tokens
        )
        content = str(resp.choices[0].message.content)
        usage = getattr(resp, "usage", {}) or {}
        return content, dict(usage) if not isinstance(usage, dict) else usage

    def _start_trace(self, *, purpose: str, model: str, prompt: str, system: str | None) -> Any:
        try:
            if self.tracer is None:
                return None
            return self.tracer.trace(
                name=purpose, metadata={"model": model, "provider": self.config.provider}
            ).generation(name=purpose, model=model, input={"prompt": prompt, "system": system})
        except Exception:
            return None

    def _end_trace(
        self, trace: Any, *, output: str | None, usage: dict[str, Any], error: str | None
    ) -> None:
        try:
            if trace is None:
                return
            trace.end(output=output, usage=usage, metadata={"error": error})
        except Exception:
            return
