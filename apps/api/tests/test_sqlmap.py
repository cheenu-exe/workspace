import pytest
from fastapi import HTTPException

from services.sqlmap import parse_output, validate_target


def public_dns(*args, **kwargs):
    return [(None, None, None, None, ("93.184.216.34", 0))]


def test_requires_query_parameter():
    with pytest.raises(HTTPException) as error:
        validate_target("https://example.org/products")
    assert error.value.status_code == 400


def test_rejects_local_target():
    with pytest.raises(HTTPException) as error:
        validate_target("http://localhost/item?id=1")
    assert error.value.status_code == 403


def test_rejects_private_resolution(monkeypatch):
    monkeypatch.setattr(
        "services.sqlmap.socket.getaddrinfo",
        lambda *a, **k: [(None, None, None, None, ("10.0.0.4", 0))],
    )
    with pytest.raises(HTTPException) as error:
        validate_target("https://example.org/item?id=1")
    assert error.value.status_code == 403


def test_accepts_public_parameterized_url(monkeypatch):
    monkeypatch.setattr("services.sqlmap.socket.getaddrinfo", public_dns)
    assert validate_target("https://example.org/item?id=1") == "https://example.org/item?id=1"


def test_parse_output_extracts_vulnerability_lines():
    findings = parse_output(
        "[INFO] testing parameter 'id'\n"
        "[INFO] GET parameter 'id' appears to be "
        "'AND boolean-based blind' injectable"
    )
    assert findings
    assert findings[0]["severity"] == "high"
