---
name: 150-user load test
overview: Document what happens under ~150 concurrent register/join/accept flows on the live stack, and add a practical load-test runbook plus k6 API scenarios against a staging (or carefully prepared) backend — not Firebase UI click-storms.
todos:
  - id: doc-runbook
    content: "Write docs/15-load-test.md: expected outcomes at 150, failure modes, pass/fail, staging safety"
    status: pending
  - id: k6-scripts
    content: Add backend/scripts/load k6 smoke + event-day scenarios (bypass/bearer auth modes)
    status: pending
  - id: crosslink
    content: Link from docs/README.md and docs/14-database-realtime.md
    status: pending
isProject: false
---

# 150-concurrent register / join load readiness

## What happens tomorrow (expected behavior)

At ~150 concurrent **distinct users** (not 150 requests from one account), the app **should work** on a **paid always-on Render** instance. Per-user write limit is **10/min** ([`rateLimit.middleware.ts`](backend/src/middlewares/rateLimit.middleware.ts)), so it does **not** globally throttle 150 people.

```mermaid
sequenceDiagram
  participant U as Users
  participant V as Vercel_SPA
  participant FA as Firebase_Auth
  participant R as Render_API
  participant FS as Firestore
  participant WS as Socket_IO

  U->>V: Open site
  U->>FA: createUser / signIn
  U->>R: POST /profile Bearer
  R->>FS: users set
  U->>WS: connect token
  WS->>FS: sendInitial squad plus notifs
  U->>R: POST /teams or POST /teams/join
  R->>FS: transaction
  R->>WS: pushLiveBundle / openworld ping
  Note over R,WS: Accept/reject repeats tx plus squad fan-out
```

| Flow | What users see | Backend pressure |
|------|----------------|------------------|
| Register | Auth create → `POST /profile` → agent-select | Auth quota + 1 user write; **no** app write rate limit on profile/claim |
| Create team | Code screen + roster | Tx: name + code locks; `openworld:update` to **all** sockets |
| Join request | Waiting state | Tx + notif + email; `pushLiveBundle` to requester **and** leader |
| Accept | Member appears on roster | Tx + directory bust + `pushSquadToTeam` (full hydrate × members) + live bundle |
| Reject | Requester notified | Lighter writes; still rebuilds squad/notifs for both |

**Likely failure modes (not silent data loss):**

1. **Login/socket stampede** — largest Firestore read spike (`sendInitial` basic + full + notifs × N). Brief slow API / WS connect errors; retries usually recover.
2. **SMTP backlog** — join/decision emails queue (`rateLimit: 5`, few connections); **API still succeeds** (email is fire-and-forget).
3. **Hot team accept contention** — multiple accepts on same `teams/{id}` serialize; some requests 409/retry.
4. **Directory refetch waves** — create/accept invalidates list caches → temporary extra `GET /teams` / openworld reads.
5. **Render Free / sleep** — cold starts and OOM risk; **do not use Free for event day**.
6. **Same email / same team name** — expected 409; not a capacity bug.

**What will not happen:** mass rate-limit of all users (limits are per email). Challenges list is now **5 min cached** (already landed).

---

## Testing approach (concrete)

No load harness exists today. Deliver:

1. **[`docs/15-load-test.md`](docs/15-load-test.md)** — runbook: prerequisites, scenarios, pass/fail metrics, safety rules.
2. **[`backend/scripts/load/`](backend/scripts/load/)** — **k6** scripts hitting the **API + Socket.IO** (not Vercel HTML), because Auth UI automation is flaky at 150.

### Auth for load tests (chosen default)

Use a **staging Render** service (or a short staging window) with:

- `AUTH_BYPASS_ENABLED=true` **only on staging**
- k6 sends `x-dev-email` / `x-dev-user` as `loadtest-{VU}@iar.ac.in` (domain allowed)

**Never** enable bypass on the production event service.

If staging is unavailable: pre-create N Firebase users (`@iar.ac.in` or expanded whitelist), export ID tokens via Identity Toolkit, feed k6 `Authorization: Bearer` — documented as alternate path in the runbook.

### Scenarios to run (target ~150 VUs)

| Scenario | Mix | Assert |
|----------|-----|--------|
| `smoke` | 10 VU | Health + profile/me |
| `register_wave` | ramp 0→150 in 2–3 min | `POST /profile` success rate ≥ 99% (bypass or tokens) |
| `create_join` | 50 leaders create + 100 joiners request | create/join ≤ 2–3s p95; &lt;1% 5xx |
| `accept_reject` | leaders respond to pending | accept/reject ≤ 3s p95; roster consistency spot-check |
| `socket_connect` | 150 WS connects with token/bypass | connect success ≥ 95%; note Render CPU/RAM |

Also monitor: Render metrics, Firestore ops, SMTP logs, 429/5xx rates.

### Seed data (staging)

Small Node helper or k6 setup: ensure leader users + a few open teams with known codes so joiners do not all collide on one team (spread across ~25–50 teams to avoid single-doc hotspots unless testing hotspot intentionally).

---

## Implementation todos (after you approve)

- Write `docs/15-load-test.md` (outcomes table + runbook + pass criteria).
- Add k6 scripts under `backend/scripts/load/` (`smoke.js`, `event-day.js`) with env: `BASE_URL`, `AUTH_MODE=bypass|bearer`.
- Add npm script notes / README snippet pointing at the runbook.
- Cross-link from [`docs/14-database-realtime.md`](docs/14-database-realtime.md) § event-day.

## Out of scope

- Changing production rate limits or adding Redis Socket.IO adapter.
- Full browser (Playwright) 150-user UI load — too heavy; API+WS is the capacity signal.
- Enabling `AUTH_BYPASS` on production.