from __future__ import annotations

import httpx
import pytest

from agent.llm.client import SUPPORTED_PROVIDERS, LLMClient, LLMConfig, _norm_provider
from agent.nodes.job_requirement_extractor import _extract_json, job_requirement_extractor_async
from agent.state import AgentState

MAJOR = {
    "openai",
    "openai-compatible",
    "nvidia",
    "azure-openai",
    "anthropic",
    "gemini",
    "bedrock",
    "cohere",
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


def test_supported_major_providers() -> None:
    assert set(SUPPORTED_PROVIDERS) >= MAJOR


def test_provider_aliases() -> None:
    assert _norm_provider("azure") == "azure-openai"
    assert _norm_provider("claude") == "anthropic"
    assert _norm_provider("google") == "gemini"
    assert _norm_provider("aws") == "bedrock"


def test_nvidia_is_default_provider_and_uses_its_api_key(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for env in (
        "LLM_PROVIDER",
        "LLM_API_KEY",
        "LLM_BASE_URL",
        "LLM_MODEL",
        "NVIDIA_API_KEY",
        "OPENAI_BASE_URL",
        "AZURE_OPENAI_ENDPOINT",
    ):
        monkeypatch.delenv(env, raising=False)
    monkeypatch.setenv("NVIDIA_API_KEY", "dummy")

    config = LLMConfig.from_env()

    assert config.provider == "nvidia"
    assert config.api_key == "dummy"
    assert config.base_url == "https://integrate.api.nvidia.com/v1"
    assert config.model == "meta/llama-3.1-8b-instruct"


def test_is_configured_keyless_and_keyed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    keyed = LLMClient(LLMConfig(api_key=None, base_url="x", model="m", provider="openai"))
    assert not keyed.is_configured()
    keyless = LLMClient(
        LLMConfig(api_key=None, base_url="http://localhost:11434/v1", model="m", provider="ollama")
    )
    assert keyless.is_configured()
    azure = LLMClient(
        LLMConfig(
            api_key="k", base_url="https://x.openai.azure.com", model="m", provider="azure-openai"
        )
    )
    assert azure.is_configured()


def test_extract_json_strips_fences() -> None:
    assert _extract_json('```json\n{"title":"x"}\n```') == '{"title":"x"}'
    assert _extract_json('noise {"title":"x"} trailing') == '{"title":"x"}'


async def test_job_extractor_async_deterministic_fallback_when_unconfigured(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.delenv("JOB_EXTRACTOR_API_KEY", raising=False)
    monkeypatch.setenv("JOB_EXTRACTOR_PROVIDER", "openai")
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    state = AgentState(
        job_description="Python Engineer\nRequired: Python, FastAPI", candidate_facts=[]
    )
    out = await job_requirement_extractor_async(state)
    req = out["requirements"]
    assert req.required_skills and "Python" in req.required_skills
    assert "invented" not in req.model_dump()  # no invented fields


async def test_job_extractor_async_falls_back_on_http_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.delenv("JOB_EXTRACTOR_API_KEY", raising=False)
    monkeypatch.setenv("JOB_EXTRACTOR_PROVIDER", "openai")
    monkeypatch.setenv("OPENAI_API_KEY", "dummy")

    async def boom(*args: object, **kwargs: object) -> str:
        raise httpx.ConnectError("network down")

    monkeypatch.setattr(LLMClient, "complete", boom)
    state = AgentState(job_description="Python Engineer\nRequired: Python", candidate_facts=[])
    out = await job_requirement_extractor_async(state)
    assert "Python" in out["requirements"].required_skills
    assert any("deterministic fallback" in e for e in out["errors"])


def test_job_extractor_inherits_global_provider(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("JOB_EXTRACTOR_PROVIDER", raising=False)
    monkeypatch.delenv("JOB_EXTRACTOR_BASE_URL", raising=False)
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.setenv("LLM_PROVIDER", "anthropic")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "dummy")
    client = LLMClient.for_job_extractor()
    assert client.provider == "anthropic"
    assert client.config.base_url == "https://api.anthropic.com"
