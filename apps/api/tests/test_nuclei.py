import pytest
from fastapi import HTTPException

from services.nuclei import build_command, parse_findings, validate_target


def public_dns(*args, **kwargs):
    return [(None, None, None, None, ("93.184.216.34", 0))]


def test_public_target_allowed_by_default(monkeypatch):
    monkeypatch.delenv("NUCLEI_BLOCKED_HOSTS", raising=False)
    monkeypatch.setattr("services.nuclei.socket.getaddrinfo", public_dns)
    assert validate_target("https://example.org") == "https://example.org"


def test_rejects_host_on_configured_blocklist(monkeypatch):
    monkeypatch.setenv("NUCLEI_BLOCKED_HOSTS", "example.org,blocked.example")
    with pytest.raises(HTTPException) as error:
        validate_target("https://example.org")
    assert error.value.status_code == 403


def test_blocklist_uses_exact_hostnames(monkeypatch):
    monkeypatch.setenv("NUCLEI_BLOCKED_HOSTS", "example.org")
    monkeypatch.setattr("services.nuclei.socket.getaddrinfo", public_dns)
    assert validate_target("https://other.example.org") == "https://other.example.org"


def test_rejects_private_dns(monkeypatch):
    def private_dns(*args, **kwargs):
        return [(None, None, None, None, ("127.0.0.1", 0))]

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


def test_builtin_localhost_is_blocked(monkeypatch):
    with pytest.raises(HTTPException) as error:
        validate_target("http://localhost")
    assert error.value.status_code == 403


def test_local_suffix_is_blocked():
    with pytest.raises(HTTPException) as error:
        validate_target("http://printer.local")
    assert error.value.status_code == 403


def test_mixed_public_and_private_dns_is_rejected(monkeypatch):
    monkeypatch.setattr(
        "services.nuclei.socket.getaddrinfo",
        lambda *args, **kwargs: [
            (None, None, None, None, ("93.184.216.34", 0)),
            (None, None, None, None, ("127.0.0.1", 0)),
        ],
    )
    with pytest.raises(HTTPException) as error:
        validate_target("https://example.org")
    assert error.value.status_code == 403


def test_invalid_target_is_rejected():
    with pytest.raises(HTTPException) as error:
        validate_target("file:///etc/passwd")
    assert error.value.status_code == 400


def test_nuclei_command_does_not_use_unsupported_allow_flag():
    command = build_command("/usr/local/bin/nuclei", "https://example.org")
    assert "-allow" not in command
    assert command[command.index("-t") + 1] == "/opt/nuclei-templates"


def test_template_directory_is_explicit_in_command():
    command = build_command("/usr/local/bin/nuclei", "https://example.org")
    assert command[command.index("-t") + 1] == "/opt/nuclei-templates"
