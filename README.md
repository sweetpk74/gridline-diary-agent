# Gridline Diary Agent

**Speak your site day. Get your daily report.**

Built during Fly.io Hack-mas (26 Dec 2026 – 1 Jan 2027).

A personal agent for a site engineer, running on a Fly.io Sprite. A rough English
voice or text note becomes a professional daily site report: weather, labour,
work with quantities, material challan number, delay evidence, safety/quality,
and tomorrow's plan.

## Why it is different
- **Remembers yesterday** on the Sprite disk: labour changes and repeat delays are flagged.
- **Carries quantities forward** into a draft payment-claim summary (labelled draft).
- **Asks at most 3 missing questions** instead of inventing numbers.
- **Never invents a number** — every quantity in the report comes from the note.
- Demo without signup, with a one-tap sample day.

## Architecture
- One Node.js service (no dependencies) on one Sprite, port 8080.
- Reports persist as JSON on the Sprite filesystem.
- Deterministic structuring on-Sprite: no LLM, no hallucinated quantities, $0.
- Voice: browser speech input today; Deepgram Sprites connector is the planned
  load-bearing voice path (key held by the connector gateway, never on the Sprite).
  Connector grant is a dashboard step by the account owner; the app stays text-first
  and fully usable before that grant.

## Run
```bash
node server.js   # http://localhost:8080
```
