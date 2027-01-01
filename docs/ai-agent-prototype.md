# Free AI Security Agents Prototype

This is a local-development prototype for the four-stage Workspace AI workflow.

## Architecture

1. Recon assistant
2. VAPT assistant
3. Pentest assistant
4. Reporting assistant

All stages use one OpenRouter-compatible gateway. Each stage has a separate role prompt and Pydantic output schema. By default, every role uses `openrouter/free`. This router selects an available free model, so the actual model can vary between stages and requests.

## Zero-cost guardrails

- The model must be `openrouter/free` or an explicit model ID ending in `:free`.
- No paid fallback model is configured or accepted.
- No web-search, PDF, or other paid add-ons are requested.
- One request is made per stage; automatic retries are disabled.
- Outputs are capped at 800 tokens per analysis stage and 1,200 for reporting.
- A rate-limit/provider availability response pauses the chain and returns completed stage checkpoints.
- To resume, resubmit the original request with the returned `completed_stages`. Completed stages are validated and skipped.

OpenRouter free endpoints have provider-specific availability and rate limits. The Free Models Router may select a different model on each request. This is for prototyping, not production reliability.

## Local setup

Set these variables in the API environment:

```env
APP_ENV=development
OPENROUTER_API_KEY=your_openrouter_key
OPENROUTER_RECON_MODEL=openrouter/free
OPENROUTER_VAPT_MODEL=openrouter/free
OPENROUTER_PENTEST_MODEL=openrouter/free
OPENROUTER_REPORT_MODEL=openrouter/free
```

Start the API using the existing local development instructions, then call:

```http
POST /api/ai/assessments
Content-Type: application/json
```

Example body:

```json
{
  "target": "your-authorised-lab.example",
  "scope_confirmed": true,
  "scope": "Only the named lab host; non-destructive checks.",
  "evidence": [
    {
      "id": "EV-001",
      "source": "nmap",
      "content": "443/tcp open https"
    }
  ]
}
```

## Important limitations

- The prototype analyses evidence supplied by the caller. It does not execute reconnaissance or penetration tests.
- Pentest output is a manual validation plan, not an exploit runner.
- All generated report findings are forced to `unverified`. A human must validate findings before treating them as confirmed.
- Evidence IDs are checked against the submitted evidence package.
- Checkpoints are client-held, not durable server-side jobs. Keep them locally and do not trust client-supplied checkpoints in a multi-user deployment.
- The AI routes are not included in production while Workspace authentication and job isolation are incomplete.
- Never submit third-party or private target data to an external model without permission and an appropriate data-handling review.
