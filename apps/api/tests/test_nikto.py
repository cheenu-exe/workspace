import pytest
from fastapi import HTTPException

from services.nikto import parse_findings, validate_target


def public_dns(*args, **kwargs):
    return [(None, None, None, None, ("93.184.216.34", 0))]


def test_parse_findings_extracts_observations():
    findings = parse_findings("+ /admin: Directory listing found.\n+ Server: nginx\n- No issues")
    assert len(findings) == 2
    assert findings[0]["severity"] == "medium"
    assert findings[1]["severity"] == "info"


def test_target_requires_http_scheme(monkeypatch):
    with pytest.raises(HTTPException) as error:
        validate_target("file:///etc/passwd")
    assert error.value.status_code == 400


def test_public_target_allowed_when_not_blocklisted(monkeypatch):
    monkeypatch.setattr("services.nikto.socket.getaddrinfo", public_dns)
    monkeypatch.setenv("NIKTO_ALLOWED_HOSTS", "example.org")
    assert validate_target("https://example.org") == "https://example.org"


def test_explicit_blocklist_rejects_hostname(monkeypatch):
    monkeypatch.setenv("NIKTO_ALLOWED_HOSTS", "blocked.example")
    with pytest.raises(HTTPException) as error:
        validate_target("https://example.org")
    assert error.value.status_code == 403


def test_private_ip_resolution_is_rejected(monkeypatch):
    monkeypatch.setenv("NIKTO_ALLOWED_HOSTS", "example.org")
    monkeypatch.setattr(
        "services.nikto.socket.getaddrinfo",
        lambda *args, **kwargs: [(None, None, None, None, ("10.0.0.8", 0))],
    )
    with pytest.raises(HTTPException) as error:
        validate_target("https://example.org")
    assert error.value.status_code == 403


def test_mixed_public_and_private_dns_answers_are_rejected(monkeypatch):
    monkeypatch.setenv("NIKTO_ALLOWED_HOSTS", "example.org")
    monkeypatch.setattr(
        "services.nikto.socket.getaddrinfo",
        lambda *args, **kwargs: [
            (None, None, None, None, ("93.184.216.34", 0)),
            (None, None, None, None, ("127.0.0.1", 0)),
        ],
    )
    with pytest.raises(HTTPException) as error:
        validate_target("https://example.org")
    assert error.value.status_code == 403


def test_local_suffix_is_rejected(monkeypatch):
    monkeypatch.setenv("NIKTO_ALLOWED_HOSTS", "printer.local")
    with pytest.raises(HTTPException) as error:
        validate_target("http://printer.local")
    assert error.value.status_code == 403


def test_missing_allowlist_disables_nikto(monkeypatch):
    monkeypatch.delenv("NIKTO_ALLOWED_HOSTS", raising=False)
    with pytest.raises(HTTPException) as error:
        validate_target("https://example.org")
    assert error.value.status_code == 503


def test_exact_allowlist_rejects_other_host(monkeypatch):
    monkeypatch.setenv("NIKTO_ALLOWED_HOSTS", "example.org")
    with pytest.raises(HTTPException) as error:
        validate_target("https://other.example.org")
    assert error.value.status_code == 403
