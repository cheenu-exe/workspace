import pytest
from fastapi import HTTPException

from services.recon import fingerprint, validate_host


def test_rejects_private_target():
    with pytest.raises(HTTPException) as error:
        validate_host("127.0.0.1")
    assert error.value.status_code == 403


def test_rejects_local_suffix():
    with pytest.raises(HTTPException):
        validate_host("printer.local")


def test_fingerprint_detects_common_stack():
    found = fingerprint(
        {"server": "nginx", "x-powered-by": "PHP"},
        '<html><script src="/_next/static/app.js"></script></html>',
    )
    assert "Web server: nginx" in found
    assert "Platform: PHP" in found
    assert "Next.js" in found
