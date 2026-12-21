from app.core.client_ip import extract_client_ip, normalize_ip


def test_normalize_ip_variants():
    assert normalize_ip("203.0.113.5") == "203.0.113.5"
    assert normalize_ip("127.0.0.1") == "127.0.0.1"
    assert normalize_ip("::1") == "::1"
    assert normalize_ip("2001:0db8::0001") == "2001:db8::1"
    assert normalize_ip("::ffff:203.0.113.5") == "203.0.113.5"
    assert normalize_ip("::FFFF:198.51.100.7") == "198.51.100.7"
    assert normalize_ip("[2001:db8::1]") == "2001:db8::1"
    assert normalize_ip("fe80::1%eth0") == "fe80::1"
    assert normalize_ip("  192.0.2.10  ") == "192.0.2.10"
    assert normalize_ip("") is None
    assert normalize_ip("   ") is None
    assert normalize_ip(None) is None
    assert normalize_ip("not-an-ip") is None
    assert normalize_ip("999.999.999.999") is None


def test_extract_client_ip_direct_and_loopback():
    assert extract_client_ip("203.0.113.5", None, trusted_proxy_hops=0) == "203.0.113.5"
    assert extract_client_ip("2001:db8::9", None, trusted_proxy_hops=0) == "2001:db8::9"
    assert extract_client_ip("127.0.0.1", None, trusted_proxy_hops=0) == "127.0.0.1"
    assert extract_client_ip("::1", None, trusted_proxy_hops=0) == "::1"


def test_extract_client_ip_ignores_spoofed_headers_when_untrusted():
    assert extract_client_ip("198.51.100.2", "1.1.1.1, 2.2.2.2", trusted_proxy_hops=0) == "198.51.100.2"


def test_extract_client_ip_trusted_proxy_chain_and_spoof_resistance():
    # Single reverse proxy (e.g. Render)
    assert extract_client_ip("10.0.0.1", "203.0.113.9", trusted_proxy_hops=1) == "203.0.113.9"
    # Attacker prepended spoofed 1.1.1.1; Render appended real client 203.0.113.9.
    assert extract_client_ip("10.0.0.1", "1.1.1.1, 203.0.113.9", trusted_proxy_hops=1) == "203.0.113.9"
    # Two trusted proxies in front of app
    assert extract_client_ip("10.0.0.2", "1.1.1.1, 203.0.113.9, 10.0.0.1", trusted_proxy_hops=2) == "203.0.113.9"
    # IPv4-mapped IPv6 in forwarded header normalizes to IPv4
    assert extract_client_ip("::ffff:10.0.0.1", "::ffff:203.0.113.9", trusted_proxy_hops=1) == "203.0.113.9"
    # Missing or malformed forwarded header falls back to remote_addr safely
    assert extract_client_ip("198.51.100.5", "", trusted_proxy_hops=1) == "198.51.100.5"
    assert extract_client_ip("198.51.100.5", "garbage", trusted_proxy_hops=1) == "198.51.100.5"
    assert extract_client_ip("198.51.100.5", "1.1.1.1, garbage", trusted_proxy_hops=1) == "198.51.100.5"
