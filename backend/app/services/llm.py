"""Chat completions through a chain of OpenAI-compatible providers.

Groq, Cerebras, OpenRouter, Ollama, vLLM and Gemini (its /v1beta/openai endpoint) all accept the same
`POST {base_url}/chat/completions` call, so one client covers them. Providers are tried in the order of
LLM_PROVIDERS; one that is rate limited (429), failing (5xx), slow or cut short is skipped and the next
is tried. A provider that answered 429 is left alone for a while so it is not hammered.

Configuration, per provider NAME listed in LLM_PROVIDERS (e.g. "groq,gemini"):
    LLM_<NAME>_BASE_URL, LLM_<NAME>_API_KEY, LLM_<NAME>_MODEL
and LLM_TIMEOUT_SECONDS for the whole chain. Without LLM_PROVIDERS, a GEMINI_API_KEY keeps working as
before. Several Gemini keys used to be rotated to stretch free quotas; that breaks Google's terms, so only
the first key is used now.
"""

import logging
import os
import re
import time
from collections.abc import Callable
from dataclasses import dataclass
from urllib.parse import urlparse

import httpx

log = logging.getLogger('edushift.llm')

GEMINI_OPENAI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai'
DEFAULT_GEMINI_MODEL = 'gemini-2.0-flash'
DEFAULT_COOLDOWN = 60.0
MAX_COOLDOWN = 600.0

# Provider name -> monotonic time until which it is skipped (per worker process).
_cooldown_until: dict[str, float] = {}


@dataclass(frozen=True)
class Provider:
    name: str
    base_url: str
    api_key: str
    model: str

    @property
    def ready(self) -> bool:
        return bool(self.base_url and self.model and (self.api_key or _is_local(self.base_url)))


@dataclass(frozen=True)
class Completion:
    text: str
    provider: str


def _is_local(url: str) -> bool:
    """Self-hosted servers (Ollama, vLLM on this machine or a compose service) often run without a key."""
    host = urlparse(url).hostname or ''
    return host in {'localhost', '127.0.0.1', '::1'} or (bool(host) and '.' not in host)


def _env(name: str) -> str:
    return os.getenv(name, '').strip()


def configured_providers() -> list[Provider]:
    names = [item.strip().lower() for item in re.split(r'[,;\s]+', _env('LLM_PROVIDERS')) if item.strip()]
    if names:
        providers = []
        for name in dict.fromkeys(names):
            prefix = 'LLM_' + re.sub(r'\W', '_', name).upper() + '_'
            base_url = _env(prefix + 'BASE_URL') or (GEMINI_OPENAI_URL if name == 'gemini' else '')
            providers.append(
                Provider(name, base_url.rstrip('/'), _env(prefix + 'API_KEY'), _env(prefix + 'MODEL'))
            )
        return providers
    # Older deployments only set GEMINI_API_KEY (or a list in GEMINI_API_KEYS).
    keys = [item.strip() for item in re.split(r'[,;\n]+', _env('GEMINI_API_KEYS')) if item.strip()]
    key = _env('GEMINI_API_KEY') or (keys[0] if keys else '')
    if len(keys) > 1:
        log.warning('GEMINI_API_KEYS lists %d keys; only the first is used.', len(keys))
    if not key:
        return []
    return [Provider('gemini', GEMINI_OPENAI_URL, key, _env('GEMINI_MODEL') or DEFAULT_GEMINI_MODEL)]


def cooling_down(name: str) -> float:
    """Seconds left before a rate-limited provider is tried again (0 when it can be used)."""
    return max(0.0, _cooldown_until.get(name, 0.0) - time.monotonic())


def _cool(name: str, response: httpx.Response | None) -> None:
    wait = DEFAULT_COOLDOWN
    if response is not None:
        try:
            wait = float(response.headers.get('retry-after', DEFAULT_COOLDOWN))
        except ValueError:
            pass
    _cooldown_until[name] = time.monotonic() + min(max(wait, 1.0), MAX_COOLDOWN)


def complete(
    messages: list[dict[str, str]],
    *,
    max_tokens: int = 700,
    temperature: float = 0.5,
    on_attempt: Callable[[str, bool], None] | None = None,
    providers: list[Provider] | None = None,
) -> Completion | None:
    """Ask each ready provider in turn; None when every one failed or none is configured."""
    chain = [item for item in (providers if providers is not None else configured_providers()) if item.ready]
    try:
        budget = float(_env('LLM_TIMEOUT_SECONDS') or 10)
    except ValueError:
        budget = 10.0
    deadline = time.monotonic() + budget
    for provider in chain:
        if cooling_down(provider.name):
            continue
        remaining = deadline - time.monotonic()
        if remaining <= 0.5:
            break
        started = time.monotonic()
        response = None
        try:
            response = httpx.post(
                provider.base_url + '/chat/completions',
                headers={'Authorization': 'Bearer ' + provider.api_key} if provider.api_key else {},
                json={
                    'model': provider.model,
                    'messages': messages,
                    'max_tokens': max_tokens,
                    'temperature': temperature,
                },
                timeout=min(8.0, remaining),
            )
            if response.status_code == 429:
                _cool(provider.name, response)
                raise httpx.HTTPStatusError('rate limited', request=response.request, response=response)
            response.raise_for_status()
            choice = response.json()['choices'][0]
            text = (choice.get('message') or {}).get('content') or ''
            text = text.replace('**', '').replace('__', '').strip()
            # A reply cut off by the token limit ends mid-sentence: better to try the next provider.
            if not text or choice.get('finish_reason') == 'length':
                raise ValueError('empty or cut-off reply')
            log.info('llm provider=%s ok %.1fs', provider.name, time.monotonic() - started)
            if on_attempt:
                on_attempt(provider.name, True)
            return Completion(text, provider.name)
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
            status = response.status_code if response is not None else '-'
            log.warning(
                'llm provider=%s failed status=%s %.1fs: %s',
                provider.name,
                status,
                time.monotonic() - started,
                type(exc).__name__,
            )
            if on_attempt:
                on_attempt(provider.name, False)
    return None
