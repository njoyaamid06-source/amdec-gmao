"""Limitation du nombre de tentatives, en mémoire (un seul processus).

Protège contre les essais de mots de passe en série, la création d'espaces en masse et le spam des signalements
publics (QR). Si un jour l'API tourne sur plusieurs processus ou serveurs, il faudra un stockage partagé (Redis).
"""
import math
import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

from . import config


class RateLimiter:
    def __init__(self, enabled: bool):
        self.enabled = enabled
        self._hits: dict = defaultdict(deque)
        self._lock = threading.Lock()

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()

    def check(self, key: tuple, limit: int, window_seconds: int, message: str | None = None) -> None:
        """Compte cet appel ; lève 429 au-delà de `limit` appels sur `window_seconds` secondes glissantes."""
        if not self.enabled:
            return
        now = time.monotonic()
        with self._lock:
            hits = self._hits[key]
            while hits and hits[0] <= now - window_seconds:
                hits.popleft()
            if len(hits) >= limit:
                retry = max(1, math.ceil(window_seconds - (now - hits[0])))
                minutes = math.ceil(retry / 60)
                raise HTTPException(
                    429, message or f"Trop de tentatives. Réessayez dans {minutes} minute{'s' if minutes > 1 else ''}.",
                    headers={"Retry-After": str(retry)},
                )
            hits.append(now)
            if len(self._hits) > 20000:  # évite une croissance sans fin sous attaque
                for k in [k for k, v in self._hits.items() if not v or v[-1] <= now - 3600]:
                    del self._hits[k]


limiter = RateLimiter(config.RATE_LIMIT_ENABLED)


def client_ip(request: Request) -> str:
    # derrière Caddy, uvicorn --proxy-headers remplace request.client par l'adresse réelle du visiteur
    return request.client.host if request.client else "inconnu"
