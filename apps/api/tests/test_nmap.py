import pytest
from fastapi import HTTPException

from services.nmap import parse_xml, validate_target


def public_dns(*args, **kwargs):
    return [(None, None, None, None, ("93.184.216.34", 0))]


def test_validate_public_hostname(monkeypatch):
    monkeypatch.setattr("services.nmap.socket.getaddrinfo", public_dns)
    assert validate_target("example.org") == "example.org"


@pytest.mark.parametrize(
    "target",
    [
        "localhost",
        "printer.local",
        "10.0.0.5",
        "127.0.0.1",
        "example.org/24",
        "https://example.org",
    ],
)
def test_rejects_invalid_or_non_public_targets(monkeypatch, target):
    monkeypatch.setattr("services.nmap.socket.getaddrinfo", public_dns)
    with pytest.raises(HTTPException):
        validate_target(target)


def test_rejects_mixed_dns_answers(monkeypatch):
    monkeypatch.setattr(
        "services.nmap.socket.getaddrinfo",
        lambda *args, **kwargs: [
            (None, None, None, None, ("93.184.216.34", 0)),
            (None, None, None, None, ("127.0.0.1", 0)),
        ],
    )
    with pytest.raises(HTTPException) as error:
        validate_target("example.org")
    assert error.value.status_code == 403


def test_parse_xml_extracts_open_services():
    raw = """<?xml version="1.0"?>
<nmaprun>
  <host>
    <address addr="93.184.216.34" addrtype="ipv4"/>
    <ports>
      <port protocol="tcp" portid="443">
        <state state="open"/>
        <service name="https" product="nginx" version="1.24"/>
      </port>
      <port protocol="tcp" portid="80"><state state="closed"/></port>
    </ports>
  </host>
</nmaprun>"""
    hosts = parse_xml(raw)
    assert hosts == [
        {
            "address": "93.184.216.34",
            "ports": [
                {
                    "port": 443,
                    "protocol": "tcp",
                    "service": "https",
                    "product": "nginx",
                    "version": "1.24",
                }
            ],
        }
    ]
