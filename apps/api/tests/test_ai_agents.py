import json

import pytest
from pydantic import ValidationError
from fastapi import HTTPException

from services.ai_agents import (
    AgentOutput,
    AssessmentRequest,
    ReportOutput,
    _parse_json,
    _validate_evidence_refs,
    configured_model,
)


def test_free_router_is_default(monkeypatch):
    monkeypatch.delenv("OPENROUTER_RECON_MODEL", raising=False)
    assert configured_model("recon") == "openrouter/free"


def test_paid_model_is_rejected(monkeypatch):
    monkeypatch.setenv("OPENROUTER_VAPT_MODEL", "openai/gpt-4.1")
    with pytest.raises(HTTPException) as error:
        configured_model("vapt")
    assert error.value.status_code == 400


def test_explicit_free_model_is_allowed(monkeypatch):
    monkeypatch.setenv("OPENROUTER_PENTEST_MODEL", "deepseek/deepseek-r1:free")
    assert configured_model("pentest") == "deepseek/deepseek-r1:free"


def test_agent_output_parses_json():
    output = _parse_json(
        json.dumps(
            {
                "summary": "Two services observed.",
                "observations": ["HTTPS on port 443"],
                "recommended_actions": ["Review TLS configuration"],
                "evidence_ids": ["EV-001"],
                "uncertainties": ["No UDP scan was supplied"],
            }
        ),
        AgentOutput,
    )
    assert output.summary == "Two services observed."


def test_unknown_evidence_reference_is_rejected():
    output = AgentOutput(
        summary="Finding",
        evidence_ids=["EV-999"],
    )
    with pytest.raises(HTTPException) as error:
        _validate_evidence_refs(output, {"EV-001"})
    assert error.value.status_code == 502


def test_report_findings_must_remain_unverified():
    report = ReportOutput.model_validate(
        {
            "executive_summary": "One potential issue.",
            "scope": "Approved test host",
            "methodology": ["Review supplied scanner output"],
            "findings": [
                {
                    "title": "Potential exposed service",
                    "severity": "low",
                    "verification_status": "unverified",
                    "description": "A service was identified.",
                    "impact": "Exposure may increase attack surface.",
                    "remediation": "Review whether the service is required.",
                    "evidence_ids": ["EV-001"],
                }
            ],
            "limitations": ["No manual verification performed"],
            "conclusion": "Further validation is required.",
        }
    )
    assert report.findings[0].verification_status == "unverified"


def test_assessment_requires_explicit_scope_confirmation():
    with pytest.raises(ValidationError):
        AssessmentRequest(
            target="lab.example",
            scope="Authorised lab",
            evidence=[{"id": "EV-001", "source": "nmap", "content": "443/tcp open https"}],
        )
