import pytest
from fastapi import HTTPException

from services.nikto import parse_findings, validate_target


def test_parse_findings_extracts_observations():
    findings = parse_findings("+ /admin: Directory listing found.\n+ Server: nginx\n- No issues")
    assert len(findings) == 2
    assert findings[0]["severity"] == "medium"
    assert findings[1]["severity"] == "info"


def test_target_requires_http_scheme():
    with pytest.raises(HTTPException) as error:
        validate_target("file:///etc/passwd")
    assert error.value.status_code == 400


def test_target_requires_explicit_allowlist(monkeypatch):
    monkeypatch.delenv("NIKTO_ALLOWED_HOSTS", raising=False)
    with pytest.raises(HTTPException) as error:
        validate_target("https://example.org")
    assert error.value.status_code == 503
