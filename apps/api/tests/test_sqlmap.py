import httpx
import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from services.sqlmap import (
    SqlmapRequest,
    TargetUnreachableError,
    build_command,
    parse_output,
    preflight_target,
    validate_target,
)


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


def test_preflight_accepts_http_error_as_reachable(monkeypatch):
    class Response:
        status_code = 404

    monkeypatch.setattr("services.sqlmap.httpx.get", lambda *a, **k: Response())
    result = preflight_target("https://example.org/item?id=1")
    assert result["http_status"] == 404
    assert result["redirect_followed"] is False


def test_preflight_reports_timeout(monkeypatch):
    def timeout(*args, **kwargs):
        raise httpx.TimeoutException("timed out")

    monkeypatch.setattr("services.sqlmap.httpx.get", timeout)
    with pytest.raises(TargetUnreachableError, match="preflight"):
        preflight_target("https://example.org/item?id=1")


def test_advanced_request_requires_authorization():
    with pytest.raises(ValidationError, match="authorized"):
        SqlmapRequest(target="https://example.org/item?id=1")


@pytest.mark.parametrize("level", [0, 6])
def test_rejects_invalid_level(level):
    with pytest.raises(ValidationError):
        SqlmapRequest(target="https://example.org/item?id=1", authorized=True, level=level)


@pytest.mark.parametrize("risk", [0, 4])
def test_rejects_invalid_risk(risk):
    with pytest.raises(ValidationError):
        SqlmapRequest(target="https://example.org/item?id=1", authorized=True, risk=risk)


def test_rejects_invalid_technique():
    with pytest.raises(ValidationError, match="Techniques"):
        SqlmapRequest(target="https://example.org/item?id=1", authorized=True, techniques="BX")


def test_tables_require_database():
    with pytest.raises(ValidationError, match="database"):
        SqlmapRequest(target="https://example.org/item?id=1", authorized=True, enumeration="tables")


def test_columns_require_database_and_table():
    with pytest.raises(ValidationError, match="database"):
        SqlmapRequest(
            target="https://example.org/item?id=1",
            authorized=True,
            enumeration="columns",
        )


def test_preview_rows_are_bounded():
    with pytest.raises(ValidationError):
        SqlmapRequest(
            target="https://example.org/item?id=1",
            authorized=True,
            enumeration="preview",
            database="training",
            table="users",
            preview_rows=1000,
        )


def test_builds_database_and_table_enumeration_commands():
    request = SqlmapRequest(
        target="https://example.org/item?id=1",
        authorized=True,
        level=3,
        risk=2,
        enumeration="tables",
        database="training",
    )
    command = build_command("sqlmap", request.target, "/tmp/out", request)
    assert "--level=3" in command
    assert "--risk=2" in command
    assert ["-D", "training", "--tables"] == command[-3:]


def test_builds_bounded_record_preview_command():
    request = SqlmapRequest(
        target="https://example.org/item?id=1",
        authorized=True,
        enumeration="preview",
        database="training",
        table="users",
        preview_rows=10,
    )
    command = build_command("sqlmap", request.target, "/tmp/out", request)
    assert ["-D", "training", "-T", "users", "--dump", "--start=1", "--stop=10"] == command[-7:]


def test_parse_output_extracts_vulnerability_lines():
    findings = parse_output(
        "[INFO] testing parameter 'id'\n"
        "[INFO] GET parameter 'id' appears to be "
        "'AND boolean-based blind' injectable"
    )
    assert any(item["severity"] == "high" for item in findings)
