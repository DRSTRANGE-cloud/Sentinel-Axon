import hashlib
import hmac
import secrets


def generate_api_key() -> str:
    return "sk_live_" + secrets.token_urlsafe(32)


def hash_api_key(api_key: str) -> str:
    return hashlib.sha256(api_key.encode("utf-8")).hexdigest()


def secrets_match(candidate: str | None, expected: str | None) -> bool:
    if not candidate or not expected:
        return False
    return hmac.compare_digest(candidate.encode("utf-8"), expected.encode("utf-8"))


def unknown_user_identifier(email: str, identity_secret: str | None) -> str:
    if not identity_secret:
        raise RuntimeError("SENTINEL_ID_SECRET is not configured")
    digest = hmac.new(identity_secret.encode("utf-8"), email.lower().encode("utf-8"), hashlib.sha256).hexdigest()
    return f"unknown:{digest[:16]}"
