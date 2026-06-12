from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Any, Dict

import requests


@dataclass(frozen=True)
class ServiceSignal:
    provider: str
    signal: str
    confidence: float
    reason: str
    source: str
    status: str


def aggregate_external_signals(mode: str, symbol: str, interval: str, period: str) -> Dict[str, Any]:
    multi = _fetch_multifactor_signal(mode=mode, symbol=symbol, interval=interval, period=period)
    sector = _fetch_sector_signal(mode=mode, symbol=symbol, interval=interval, period=period)
    combined = _combine(multi, sector)
    return {
        "mode": mode,
        "symbol": symbol,
        "providers": [multi.__dict__, sector.__dict__],
        "combined": combined,
    }


def _fetch_multifactor_signal(mode: str, symbol: str, interval: str, period: str) -> ServiceSignal:
    base = os.getenv("MULTIFACTOR_SERVICE_URL", "http://127.0.0.1:8501")
    endpoint = f"{base.rstrip('/')}/api/signals"
    payload = {"mode": mode, "symbol": symbol, "interval": interval, "period": period}
    return _fetch_or_mock("multi_factor", endpoint, payload, "BUY", 0.62, "model_stack_bias_up")


def _fetch_sector_signal(mode: str, symbol: str, interval: str, period: str) -> ServiceSignal:
    base = os.getenv("SECTOR_SERVICE_URL", "http://127.0.0.1:8502")
    endpoint = f"{base.rstrip('/')}/api/signals"
    payload = {"mode": mode, "symbol": symbol, "interval": interval, "period": period}
    return _fetch_or_mock("sector_based", endpoint, payload, "HOLD", 0.55, "sector_strength_neutral")


def _fetch_or_mock(
    provider: str,
    endpoint: str,
    payload: Dict[str, Any],
    mock_signal: str,
    mock_confidence: float,
    mock_reason: str,
) -> ServiceSignal:
    try:
        response = requests.post(endpoint, json=payload, timeout=3)
        response.raise_for_status()
        data = response.json()
        return ServiceSignal(
            provider=provider,
            signal=str(data.get("signal", "HOLD")).upper(),
            confidence=float(data.get("confidence", 0.5)),
            reason=str(data.get("reason", "external_service")),
            source=endpoint,
            status="live",
        )
    except Exception:
        return ServiceSignal(
            provider=provider,
            signal=mock_signal,
            confidence=mock_confidence,
            reason=f"mock:{mock_reason}",
            source=endpoint,
            status="mock",
        )


def _combine(a: ServiceSignal, b: ServiceSignal) -> Dict[str, Any]:
    score = 0.0
    for s in (a, b):
        if s.signal == "BUY":
            score += s.confidence
        elif s.signal == "SELL":
            score -= s.confidence
    if score > 0.20:
        signal = "BUY"
    elif score < -0.20:
        signal = "SELL"
    else:
        signal = "HOLD"
    return {
        "signal": signal,
        "score": round(score, 4),
        "reason": "weighted_vote",
    }


def external_service_url(provider: str) -> str:
    p = (provider or "").strip().lower()
    if p == "multi_factor":
        return os.getenv("MULTIFACTOR_SERVICE_URL", "http://127.0.0.1:8501").rstrip("/")
    if p == "sector_based":
        return os.getenv("SECTOR_SERVICE_URL", "http://127.0.0.1:8502").rstrip("/")
    raise ValueError("provider must be 'multi_factor' or 'sector_based'")


def proxy_external(
    provider: str, method: str, path: str, payload: Dict[str, Any] | None = None, timeout_s: int = 120
) -> Dict[str, Any]:
    base = external_service_url(provider)
    endpoint = f"{base}{path}"
    try:
        response = requests.request(method=method.upper(), url=endpoint, json=payload, timeout=timeout_s)
        response.raise_for_status()
        return response.json()
    except Exception as exc:
        return {
            "provider": provider,
            "status": "error",
            "source": endpoint,
            "detail": str(exc),
        }
