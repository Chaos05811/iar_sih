import * as XLSX from "xlsx";

const TEAM_HEADERS = [
  "Sr. No.",
  "Team Name",
  "Theme",
  "PS ID",
  "PS Number",
  "Problem Statement",
  "PS Doc ID",
  "Team Score",
  "Winner",
  "Member Role",
  "Name",
  "Semester",
  "Email",
  "Phone",
  "Gender",
  "Branch"
];

/** Team-level columns that share one merged block per squad (0-based indexes into TEAM_HEADERS). */
const TEAM_MERGE_COLS = [0, 1, 2, 3, 4, 5, 6, 7, 8];

const LONE_HEADERS = [
  "Sr. No.",
  "Name",
  "Semester",
  "Email",
  "Phone",
  "Gender",
  "Branch",
  "Role"
];

function normEmail(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function cell(value) {
  if (value == null || value === "") return "";
  return value;
}

function scoreCell(team) {
  if (team?.scoreLabel != null && team.scoreLabel !== "") return team.scoreLabel;
  if (typeof team?.score === "number") return team.score;
  return "";
}

function buildLookups(problems, themes) {
  const psById = new Map();
  for (const ps of problems || []) {
    if (ps?.id) psById.set(ps.id, ps);
  }
  const themeById = new Map();
  for (const theme of themes || []) {
    if (theme?.id) themeById.set(theme.id, theme);
  }
  const liveOrdered = [...(problems || [])]
    .filter((p) => p.status === "LIVE")
    .sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta || String(a.title || "").localeCompare(String(b.title || ""));
    });
  return { psById, themeById, liveOrdered };
}

function challengeLabels(team, { psById, themeById, liveOrdered }) {
  const psId = team?.problemStatementId;
  if (!psId) {
    return {
      theme: "",
      psId: "",
      psNumber: "",
      problemStatement: "",
      psDocId: ""
    };
  }
  const ps = psById.get(psId);
  const theme = ps?.themeId ? themeById.get(ps.themeId) : null;
  const storedNum =
    typeof team.problemStatementNumber === "number" && team.problemStatementNumber > 0
      ? String(team.problemStatementNumber).padStart(2, "0")
      : null;
  const idx = (liveOrdered || []).findIndex((p) => p.id === psId);
  const psNumber = storedNum || (idx >= 0 ? String(idx + 1).padStart(2, "0") : "");
  return {
    theme: cell(theme?.name || ""),
    psId: cell(ps?.code || ""),
    psNumber,
    problemStatement: cell(ps?.title || "Removed brief"),
    psDocId: cell(psId)
  };
}

function emptyTeamCells(team, challenge, teamSr) {
  return {
    "Sr. No.": teamSr,
    "Team Name": cell(team.name),
    Theme: challenge.theme,
    "PS ID": challenge.psId,
    "PS Number": challenge.psNumber,
    "Problem Statement": challenge.problemStatement,
    "PS Doc ID": challenge.psDocId,
    "Team Score": scoreCell(team),
    Winner: team.isWinner ? "Yes" : "No",
    "Member Role": "",
    Name: "",
    Semester: "",
    Email: "",
    Phone: "",
    Gender: "",
    Branch: ""
  };
}

/**
 * Build one Excel row for a team member, merging light team meta with full user profile when present.
 */
function teamMemberRow(team, memberEmail, usersByEmail, challenge, teamSr) {
  const email = normEmail(memberEmail);
  const user = usersByEmail.get(email);
  const summary = (team.members || []).find((m) => normEmail(m.email) === email);
  const leaderEmail = normEmail(team.leader?.email);
  const isLeader = email === leaderEmail || user?.role === "LEADER";

  return {
    "Sr. No.": teamSr,
    "Team Name": cell(team.name),
    Theme: challenge.theme,
    "PS ID": challenge.psId,
    "PS Number": challenge.psNumber,
    "Problem Statement": challenge.problemStatement,
    "PS Doc ID": challenge.psDocId,
    "Team Score": scoreCell(team),
    Winner: team.isWinner ? "Yes" : "No",
    "Member Role": isLeader ? "Leader" : "Member",
    Name: cell(user?.name || summary?.name || email),
    Semester: cell(user?.sem ?? summary?.sem ?? ""),
    Email: cell(email),
    Phone: cell(user?.phone_no || ""),
    Gender: cell(user?.gender || ""),
    Branch: cell(user?.branch || user?.dept || "")
  };
}

/**
 * @returns {{ rows: object[], groups: { start: number, end: number }[] }}
 */
function teamRows(teams, usersByEmail, lookups) {
  const rows = [];
  /** @type {{ start: number, end: number }[]} row ranges in `rows` (0-based, no header) */
  const groups = [];

  const sorted = [...teams].sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));

  let teamSr = 0;
  for (const team of sorted) {
    teamSr += 1;
    const challenge = challengeLabels(team, lookups);
    const emails = new Set();
    const leaderEmail = normEmail(team.leader?.email);
    if (leaderEmail) emails.add(leaderEmail);
    for (const m of team.members || []) {
      const e = normEmail(m.email);
      if (e) emails.add(e);
    }
    for (const user of usersByEmail.values()) {
      if (user.teamId && user.teamId === team.id && user.role !== "ADMIN") {
        emails.add(normEmail(user.email));
      }
    }

    const ordered = [...emails].sort((a, b) => {
      if (a === leaderEmail) return -1;
      if (b === leaderEmail) return 1;
      return a.localeCompare(b);
    });

    const start = rows.length;
    if (ordered.length === 0) {
      rows.push(emptyTeamCells(team, challenge, teamSr));
    } else {
      for (const email of ordered) {
        rows.push(teamMemberRow(team, email, usersByEmail, challenge, teamSr));
      }
    }
    const end = rows.length - 1;
    if (end > start) {
      groups.push({ start, end });
    }
  }

  return { rows, groups };
}

function loneWolfRows(users) {
  return users
    .filter((u) => u.role !== "ADMIN" && !u.teamId)
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")))
    .map((u, index) => ({
      "Sr. No.": index + 1,
      Name: cell(u.name),
      Semester: cell(u.sem),
      Email: cell(normEmail(u.email)),
      Phone: cell(u.phone_no),
      Gender: cell(u.gender),
      Branch: cell(u.branch || u.dept),
      Role: cell(u.role || "INDIVIDUAL")
    }));
}

function sheetFromRows(headers, rows, groups = []) {
  const aoa = [headers, ...rows.map((row) => headers.map((h) => row[h] ?? ""))];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  /** @type {{ s: { r: number, c: number }, e: { r: number, c: number } }[]} */
  const merges = [];
  for (const group of groups) {
    // +1 for header row
    const r0 = group.start + 1;
    const r1 = group.end + 1;
    for (const c of TEAM_MERGE_COLS) {
      merges.push({ s: { r: r0, c }, e: { r: r1, c } });
    }
  }
  if (merges.length) {
    ws["!merges"] = merges;
  }

  ws["!cols"] = headers.map((h) => {
    if (h === "Sr. No." || h === "PS Number") return { wch: 10 };
    if (h === "PS ID") return { wch: 14 };
    if (h === "PS Doc ID") return { wch: 28 };
    if (h === "Team Name" || h === "Problem Statement" || h === "Theme" || h === "Branch") {
      return { wch: 28 };
    }
    if (h === "Email") return { wch: 32 };
    if (h === "Name") return { wch: 22 };
    return { wch: 12 };
  });

  return ws;
}

/**
 * Build and download a multi-sheet workbook: Teams, Lone Wolves, Winning Teams.
 * @param {{ teams: object[], users: object[], problems?: object[], themes?: object[] }} data
 * @param {string} [filename]
 */
export function downloadRosterWorkbook({ teams, users, problems, themes }, filename) {
  const usersByEmail = new Map();
  for (const user of users || []) {
    if (!user?.email || user.role === "ADMIN") continue;
    usersByEmail.set(normEmail(user.email), user);
  }

  const lookups = buildLookups(problems, themes);
  const allTeams = Array.isArray(teams) ? teams : [];
  const winners = allTeams.filter((t) => t.isWinner);

  const teamsBuilt = teamRows(allTeams, usersByEmail, lookups);
  const winnersBuilt = teamRows(winners, usersByEmail, lookups);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    sheetFromRows(TEAM_HEADERS, teamsBuilt.rows, teamsBuilt.groups),
    "Teams"
  );
  XLSX.utils.book_append_sheet(wb, sheetFromRows(LONE_HEADERS, loneWolfRows(users || [])), "Lone Wolves");
  XLSX.utils.book_append_sheet(
    wb,
    sheetFromRows(TEAM_HEADERS, winnersBuilt.rows, winnersBuilt.groups),
    "Winning Teams"
  );

  const stamp = new Date().toISOString().slice(0, 10);
  const name = filename || `sih-sprint-roster-${stamp}.xlsx`;
  XLSX.writeFile(wb, name);
  return name;
}
