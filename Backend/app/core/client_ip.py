"""Safe client IP normalization and trusted-proxy extraction helpers."""

from __future__ import annotations

import ipaddress


def normalize_ip(value: str | None) -> str | None:
    """Return a canonical IPv4 or IPv6 string, or None if missing/malformed.

    - Converts IPv4-mapped IPv6 addresses (e.g. ``::ffff:203.0.113.5``) to IPv4.
    - Strips surrounding whitespace, optional IPv6 brackets, and zone IDs.
    - Never raises on malformed input.
    """
    if not isinstance(value, str):
        return None
    candidate = value.strip()
    if not candidate:
        return None
    if candidate.startswith("[") and "]" in candidate:
        candidate = candidate[1 : candidate.index("]")]
    if "%" in candidate:
        candidate = candidate.split("%", 1)[0]
    try:
        parsed = ipaddress.ip_address(candidate)
    except ValueError:
        return None
    if isinstance(parsed, ipaddress.IPv6Address) and parsed.ipv4_mapped is not None:
        return str(parsed.ipv4_mapped)
    return str(parsed)


def extract_client_ip(
    remote_addr: str | None,
    forwarded_for: str | None = None,
    *,
    trusted_proxy_hops: int = 0,
) -> str | None:
    """Resolve client IP respecting an explicit trusted proxy hop count.

    When ``trusted_proxy_hops <= 0``, any ``X-Forwarded-For`` header is ignored
    so untrusted clients cannot spoof their IP address.
    When ``trusted_proxy_hops > 0``, the proxy chain ``[...forwarded, remote]``
    is walked ``trusted_proxy_hops`` steps from the right to pick the first
    untrusted client address, ignoring attacker-supplied entries further left.
    """
    remote = normalize_ip(remote_addr)
    if trusted_proxy_hops <= 0 or not forwarded_for or not isinstance(forwarded_for, str):
        return remote

    forwarded_parts = [part.strip() for part in forwarded_for.split(",") if part.strip()]
    if not forwarded_parts:
        return remote

    chain = [*forwarded_parts, remote_addr.strip()] if isinstance(remote_addr, str) and remote_addr.strip() else forwarded_parts
    index = max(0, len(chain) - 1 - trusted_proxy_hops)
    selected = normalize_ip(chain[index])
    return selected if selected is not None else remote
