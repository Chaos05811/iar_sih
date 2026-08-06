# SIH Sprint 2026

Hackathon platform for **Institute of Advanced Research (IAR)** — squad building, live updates, admin review, and ranked boards.

Built for **Smart India Hackathon Sprint 2026**.

---

## Monorepo layout

| Folder | Stack | Purpose |
|--------|--------|---------|
| `frontend/` | React + Vite + Firebase Auth + Socket.IO client | Player app (landing, signup, agent select, menu, squad, openworld, ranked) |
| `backend/` | Node + Express + Firebase Admin + Socket.IO + Nodemailer | REST API, realtime, email |
| `admin_panel/` | React + Vite | Admin console (teams, scores, announcements, problem statements) |
| `docs/` | — | Notes / scratch |

---

## Features

- Email/password auth (Firebase); `@iar.ac.in` + whitelist test emails
- Profile + agent card selection
- Create / join teams (6-member squads), join requests, kick, leader leave (destroys team)
- Live squad + notifications via WebSocket
- Submit for admin approval (`DRAFT` → `PENDING` → `APPROVED` / `REJECTED`)
- Ranked page: approved full squads, sorted by score
- Openworld: individuals + vacant squads
- Admin: review teams, scores, announcements (optional email), problem statements
- Transactional email: join request, accept/reject, team approved, announcements

---

## Prerequisites

- Node.js 18+
- Firebase project (`iar-sih`) with Auth + Firestore
- Firebase Admin service account (JSON or env cert fields)
- Gmail App Password for SMTP (optional but needed for email)

---

## Local setup

### 1. Backend

```bash
cd backend
npm install
cp .env.example .env   # or create .env from the vars below
npm run dev            # tsx watch → http://localhost:4000
