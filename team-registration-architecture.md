# Team Registration & Management Platform — Architecture

College project: student registration restricted to `@iar.ac.in`, team creation/joining (max 6 members), "lone wolf" open-world browsing, admin approval, email notifications, end-of-program ranked results, and role-gated modules.

---

## 1. Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React (Vite SPA) + TypeScript + TailwindCSS | Internal, login-gated portal — no SSR/SEO need, simplest to build while frontend is WIP |
| Auth | Firebase Authentication (Email/Password or Google, domain-gated) | Handles identity only; blocking functions solve domain restriction natively |
| Backend API | Node.js + Express (TypeScript) | Controllable API layer between client and data |
| Backend Hosting | Firebase Cloud Functions (2nd Gen) wrapping the Express app, or Cloud Run if you outgrow Functions | Serverless, low ops overhead |
| **Database** | **PostgreSQL** (Neon or Supabase, Postgres-only — skip their auth) | Real relational integrity: one-team-per-user, unique team codes, vacancy counts, and race-condition-safe joins are all first-class in SQL |
| ORM | **Prisma** | Typed schema, migrations, enforces FK/unique/check constraints at the DB level |
| App-origin protection | Firebase App Check (reCAPTCHA v3/Enterprise) | Stops raw API calls from tools like Postman even with a valid token |
| Rate limiting | `rate-limiter-flexible` + Upstash Redis (serverless, free tier) | Stateless-friendly for Cloud Functions |
| Validation | Zod | Type-safe request validation |
| **Email delivery** | **Resend** (or Nodemailer + SMTP as a free fallback) | Sends the actual "new join request" and "request accepted/rejected" emails |
| In-app notifications | Postgres `Notification` table, written by the API in the same transaction as the triggering action | Bell-icon feed; paired with an email send for the same event |
| Frontend Hosting | Firebase Hosting or Vercel | Static SPA build |

**Identity vs. data split:** Firebase Auth owns *who the user is*. Postgres owns *everything about teams, membership, results, and content*. The backend is the only thing that talks to Postgres — the frontend never does.

**Note on "microservices":** modules below are one folder per domain inside a single deployable backend — a modular monolith. Say the word if you need these as literally separate deployed services instead.

---

## 2. High-Level Flow

```
Client (React SPA)
   |  Firebase ID Token + App Check Token on every request
   v
Express API (Cloud Functions)
   |  1. Verify ID Token        (are you a real logged-in user?)
   |  2. Verify App Check Token (is this request from OUR app?)
   |  3. Check custom claims    (are you allowed to do THIS?)
   |  4. Rate limit              (are you abusing this?)
   |  5. Validate payload       (zod)
   v
Prisma -> PostgreSQL (Neon/Supabase, pooled connection)
   |  FK constraints, unique constraints, transactions handle
   |  data integrity - no client ever touches this directly
   |
   +--> Resend (email) on: new join request, join accepted/rejected
```

**Connection pooling matters here:** serverless functions opening raw Postgres connections per invocation will exhaust the DB's connection limit fast. Use Neon's or Supabase's built-in pooler and Prisma's `pgbouncer=true` connection string flag.

---

## 3. Folder Structure

### Backend

```
backend/
├── prisma/
│   ├── schema.prisma
│   └── migrations/
│
├── src/
│   ├── config/
│   │   ├── firebase.ts             # Firebase Admin SDK init (Auth + App Check only)
│   │   ├── prisma.ts               # Prisma client singleton
│   │   ├── env.ts                  # env var validation (zod)
│   │   └── constants.ts            # roles, statuses, limits (TEAM_MAX_SIZE = 6)
│   │
│   ├── middlewares/
│   │   ├── auth.middleware.ts          # verifies Firebase ID token
│   │   ├── appCheck.middleware.ts      # verifies App Check token
│   │   ├── rbac.middleware.ts          # role-based route guards
│   │   ├── rateLimiter.middleware.ts
│   │   ├── validate.middleware.ts      # zod schema validation
│   │   └── errorHandler.middleware.ts
│   │
│   ├── services/
│   │   └── email.service.ts        # wraps Resend — sendJoinRequestEmail(), sendJoinDecisionEmail()
│   │
│   ├── modules/
│   │   ├── auth/            # profile completion after signup
│   │   ├── users/
│   │   ├── teams/           # create/join/browse/vacancy filter
│   │   ├── openworld/       # lone-wolf public listing
│   │   ├── notifications/   # in-app notifications, paired with emails
│   │   ├── admin/           # team approval/rejection, results/ranking publish
│   │   ├── announcements/
│   │   └── results/         # admin-only: enter score/rank per team, publish; read-only leaderboard for everyone else
│   │       each with: *.controller.ts, *.service.ts, *.routes.ts, *.validation.ts
│   │
│   ├── utils/
│   │   ├── generateTeamCode.ts
│   │   ├── logger.ts
│   │   └── apiResponse.ts
│   │
│   ├── types/index.d.ts
│   ├── app.ts                # express app + middleware chain
│   └── index.ts              # exported as Cloud Function
│
├── .env.example
├── package.json
└── tsconfig.json
```

## 4. Data Model (PostgreSQL via Prisma)

```prisma
// schema.prisma

enum Role {
  LEADER
  MEMBER
  INDIVIDUAL
  ADMIN
}

enum TeamStatus {
  PENDING
  ACCEPTED
  REJECTED
}

enum RequestStatus {
  PENDING
  ACCEPTED
  REJECTED
}

model User {
  id          String   @id @default(uuid())
  firebaseUid String   @unique
  email       String   @unique
  name        String
  sem         Int
  dept        String
  gender      String
  role        Role     @default(INDIVIDUAL)

  teamId      String?
  team        Team?    @relation("TeamMembers", fields: [teamId], references: [id])

  ledTeam     Team?    @relation("TeamLeader")

  createdAt   DateTime @default(now())

  sentRequests   TeamRequest[] @relation("Requester")
  notifications  Notification[]
  enteredResults Result[]        // populated only for users with role ADMIN
}

model Team {
  id        String     @id @default(uuid())
  teamCode  String     @unique   // shown to leader, used to join
  name      String
  maxSize   Int        @default(6)   // program cap
  status    TeamStatus @default(PENDING)
  feedback  String?               // set by admin on rejection

  leaderId  String     @unique
  leader    User        @relation("TeamLeader", fields: [leaderId], references: [id])
  members   User[]      @relation("TeamMembers")

  requests  TeamRequest[]
  result    Result?

  createdAt DateTime   @default(now())

  @@index([status])   // supports browse + vacancy filter
}

model TeamRequest {
  id         String        @id @default(uuid())
  teamId     String
  team       Team          @relation(fields: [teamId], references: [id])
  fromUserId String
  fromUser   User          @relation("Requester", fields: [fromUserId], references: [id])
  status     RequestStatus @default(PENDING)
  createdAt  DateTime      @default(now())

  @@unique([teamId, fromUserId, status]) // prevents duplicate pending requests
}

model Notification {
  id        String   @id @default(uuid())
  toUserId  String
  toUser    User     @relation(fields: [toUserId], references: [id])
  type      String   // "JOIN_REQUEST" | "JOIN_ACCEPTED" | "JOIN_REJECTED" | "TEAM_STATUS" | "RESULTS_PUBLISHED"
  payload   Json
  read      Boolean  @default(false)
  createdAt DateTime @default(now())
}

model Announcement {
  id        String   @id @default(uuid())
  title     String
  body      String
  postedBy  String
  createdAt DateTime @default(now())
}

model Result {
  id          String   @id @default(uuid())
  teamId      String   @unique      // one result record per team
  team        Team     @relation(fields: [teamId], references: [id])
  enteredById String                // admin who entered/last updated it — audit trail
  enteredBy   User     @relation(fields: [enteredById], references: [id])
  score       Float?                // internal judging score — admin-only, forever, even after publish
  rank        Int?                  // becomes visible to everyone once published
  remarks     String?               // optional note (e.g. "Winner") — becomes visible once published
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
}

// Singleton row controlling when rankings become visible program-wide
model ProgramSettings {
  id               Int       @id @default(1)
  resultsPublished Boolean   @default(false)
  publishedAt      DateTime?
}
```

**What changed from before:**
- `Team.maxSize` now defaults to **6**; `dept` removed from `Team` entirely (still present on `User`, which is what OpenWorld and per-user filtering actually need).
- `Result` is now **fully admin-entered** — no leader/member submission endpoint exists at all. Admin creates and updates `score`, `rank`, and `remarks` per team directly.
- `score` is treated as permanently admin-only — it never appears in any response a non-admin user can see, even after publish. Only `rank` and `remarks` become public once released, since that's what "showing the result" actually requires.
- `ProgramSettings` is a single-row table acting as the program-wide switch: rankings can be entered anytime, but are only shown to non-admin users once `resultsPublished = true`.

---

## 5. API Protection — Layered Approach

*(unchanged from the previous version — summarized here, full detail already covered)*

1. **Domain gate** — Firebase `beforeCreate` blocking function rejects any non-`@iar.ac.in` signup before an account even exists.
2. **ID token verification** — every request must carry a valid Firebase ID token; backend resolves it to the Postgres `User` row.
3. **App Check** — every request must also carry a valid App Check token, proving it came from your actual frontend and not a script replaying a stolen token.
4. **RBAC** — role checked against the Postgres `User.role` (source of truth), not a possibly-stale claim.
5. **Rate limiting** — per-user/per-IP on sensitive actions (team creation, join requests).
6. **Validation, CORS, Helmet** — Zod on every payload, CORS locked to your frontend origin, standard security headers.
7. **DB-level constraints** — foreign keys, uniques (`teamCode`, `leaderId`, one pending request per user/team), and transactions for race-condition-safe joins.
8. **Secrets** — Postgres connection string, Firebase Admin key, and now the **Resend API key** all live only in Secret Manager/env vars, never shipped to the client.

---

## 6. Key Workflows

**Create Team:** authenticated user (no `teamId`) → `POST /teams` → generates unique `teamCode` → sets `leaderId`, caller's `role = LEADER` → team cap fixed at 6 (`maxSize` default) → returns `teamCode` only, never `id`.

**Join Team:**
1. `POST /teams/join {teamCode}` → server resolves code → internal `teamId` → in one transaction: creates `TeamRequest` + a `Notification` (`JOIN_REQUEST`) for the leader.
2. Immediately after, the API calls `email.service.sendJoinRequestEmail(leader.email, requester, team)` → leader gets an email: *"X has requested to join your team — review here."*
3. Leader calls `POST /teams/requests/:id/respond {accept|reject}` (guarded by `requireRole("LEADER")` + ownership check) → transaction re-verifies vacancy (`members.length < maxSize`), updates `TeamRequest.status`, and if accepted sets `User.teamId`.
4. A `Notification` (`JOIN_ACCEPTED` or `JOIN_REJECTED`) is created for the requester, and `email.service.sendJoinDecisionEmail(requester.email, decision, team)` fires → requester gets an email informing them of the outcome.

**Individual ("lone wolf"):** `POST /onboarding/individual` → `role = INDIVIDUAL`, `teamId = null` → visible via `GET /openworld`, selecting only `name, sem, dept, gender`.

**Admin approval:** `PATCH /admin/teams/:id/status {status, feedback?}` — rejection requires non-empty `feedback`; a `TEAM_STATUS` notification (+ optional email) goes to the leader either way.

**Results & Ranking (admin-only, no user interaction):**
1. Admin enters or updates a team's result at any time: `PUT /admin/results/:teamId {score, rank, remarks?}` → upserts the row (one per team, enforced by `@@unique` on `teamId`). No leader- or member-facing endpoint exists for this at all.
2. While the program is running, `GET /admin/results` (admin-only) returns the full picture — `score`, `rank`, `remarks` — for internal judging use.
3. At the end of the program, admin runs `POST /admin/results/publish` → sets `ProgramSettings.resultsPublished = true`, `publishedAt = now()` → fires a `RESULTS_PUBLISHED` notification/email to all users.
4. `GET /results/leaderboard` (any authenticated user) — if `resultsPublished` is true, returns teams ordered by `rank` with only `teamName`, `rank`, and `remarks` in the response — `score` is stripped out at the controller level regardless of role, since it's meant to stay internal permanently. If not yet published, responds with a "results not yet released" state and no data.

---

## 7. Route Map (summary)

| Method | Route | Access | Notes |
|---|---|---|---|
| POST | `/onboarding/create-team` | authenticated, no team | → leader |
| POST | `/onboarding/join-team` | authenticated, no team | triggers email to leader |
| POST | `/onboarding/individual` | authenticated, no team | lone wolf flag |
| GET | `/teams` | authenticated | browse + `?hasVacancy=true` filter |
| POST | `/teams/requests/:id/respond` | leader (own team only) | accept/reject; triggers email to requester |
| GET | `/openworld` | authenticated | public-safe fields only |
| GET | `/notifications` | authenticated | own notifications only |
| PATCH | `/admin/teams/:id/status` | admin | approve/reject + feedback |
| GET | `/admin/results` | admin | full data incl. `score`, for internal judging |
| PUT | `/admin/results/:teamId` | admin | create/update a team's `score`, `rank`, `remarks` |
| POST | `/admin/results/publish` | admin | releases rankings to everyone |
| GET | `/results/leaderboard` | authenticated | gated by `resultsPublished`; response never includes `score` |
| POST | `/teams/:id/request-addition` | leader | invite specific person |
| GET/POST | `/announcements` | GET: all, POST: admin | news feed |

---

## 8. Suggested Build Order
1. Firebase project + `beforeCreate` blocking function + App Check setup
2. Postgres (Neon/Supabase) + Prisma schema + first migration
3. Auth middleware + RBAC skeleton
4. Team create/join/respond flow (transaction-safe vacancy check, cap of 6)
5. Email service wiring (Resend) for join-request/decision emails
6. OpenWorld + team browsing with vacancy filter
7. Admin approval + notifications
8. Admin-only results entry (score/rank/remarks) and the publish-gated leaderboard
9. Announcements module