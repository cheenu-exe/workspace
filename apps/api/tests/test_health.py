from fastapi.testclient import TestClient
from sqlalchemy import create_engine

import main

client = TestClient(main.app)


def test_liveness():
    assert client.get("/api/health").json() == {"status": "ok", "version": main.VERSION}


def test_ready_with_database():
    assert client.get("/api/health/ready").json() == {"database": "ok"}


def test_ready_without_database(monkeypatch):
    dead = create_engine("postgresql+psycopg://x:x@127.0.0.1:1/x")
    monkeypatch.setattr(main, "get_engine", lambda: dead)
    response = client.get("/api/health/ready")
    assert response.status_code == 503
    assert response.json() == {"database": "unreachable"}
