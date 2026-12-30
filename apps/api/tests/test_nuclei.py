import pytest
from fastapi import HTTPException

from services.nuclei import parse_findings, validate_target


def public_dns(*args, **kwargs):
    return [(None, None, None, None, ("93.184.216.34", 0))]


def test_requires_allowlist(monkeypatch):
    monkeypatch.delenv("NUCLEI_ALLOWED_HOSTS", raising=False)
    with pytest.raises(HTTPException) as error:
        validate_target("https://example.org")
    assert error.value.status_code == 503


def test_exact_allowlist_accepts_public_target(monkeypatch):
    monkeypatch.setenv("NUCLEI_ALLOWED_HOSTS", "example.org")
    monkeypatch.setattr("services.nuclei.socket.getaddrinfo", public_dns)
    assert validate_target("https://example.org") == "https://example.org"


def test_rejects_host_outside_allowlist(monkeypatch):
    monkeypatch.setenv("NUCLEI_ALLOWED_HOSTS", "example.org")
    with pytest.raises(HTTPException) as error:
        validate_target("https://other.example.org")
    assert error.value.status_code == 403


def test_rejects_private_dns(monkeypatch):
    monkeypatch.setenv("NUCLEI_ALLOWED_HOSTS", "example.org")
    private_dns = lambda *args, **kwargs: [
        (None, None, None, None, ("127.0.0.1", 0))
    ]
    monkeypatch.setattr(
        "services.nuclei.socket.getaddrinfo",
        private_dns,
    )
    with pytest.raises(HTTPException) as error:
        validate_target("https://example.org")
    assert error.value.status_code == 403


def test_parse_jsonl_findings():
    raw = (
        '{"template-id":"CVE-2024-1234",'
        '"matched-at":"https://example.org/",'
        '"info":{"name":"Example CVE","severity":"high"}}\n'
        "not-json"
    )
    findings = parse_findings(raw)
    assert len(findings) == 1
    assert findings[0]["severity"] == "high"
    assert findings[0]["template_id"] == "CVE-2024-1234"
