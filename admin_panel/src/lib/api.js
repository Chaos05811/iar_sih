import { auth } from "./firebase.js";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000";

async function apiRequest(path, options = {}) {
  const headers = {
    "content-type": "application/json",
    ...(options.headers ?? {})
  };

  const user = auth.currentUser;
  if (!user) {
    throw new Error("Not signed in. Sign in with an admin account.");
  }
  headers.Authorization = `Bearer ${await user.getIdToken()}`;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = payload?.error?.message ?? "Request failed.";
    const error = new Error(message);
    error.status = response.status;
    error.code = payload?.error?.code;
    throw error;
  }

  return payload.data;
}

export const api = {
  getMe() {
    return apiRequest("/me");
  },
  getAdminTeams(state) {
    const query = state && state !== "ALL" ? `?state=${encodeURIComponent(state)}` : "";
    return apiRequest(`/admin/teams${query}`);
  },
  getAdminTeam(teamId) {
    return apiRequest(`/admin/teams/${encodeURIComponent(teamId)}`);
  },
  updateTeamStatus(teamId, body) {
    return apiRequest(`/admin/teams/${encodeURIComponent(teamId)}/status`, {
      method: "PATCH",
      body: JSON.stringify(body)
    });
  },
  updateTeamScore(teamId, body) {
    return apiRequest(`/admin/teams/${encodeURIComponent(teamId)}/score`, {
      method: "PATCH",
      body: JSON.stringify(body)
    });
  },
  assignTeamJudgePanel(teamId, body) {
    return apiRequest(`/admin/teams/${encodeURIComponent(teamId)}/judge-panel`, {
      method: "PATCH",
      body: JSON.stringify(body)
    });
  },
  updateTeamJudgeScores(teamId, body) {
    return apiRequest(`/admin/teams/${encodeURIComponent(teamId)}/judge-scores`, {
      method: "PATCH",
      body: JSON.stringify(body)
    });
  },
  getJudgePanels() {
    return apiRequest("/admin/judge-panels");
  },
  createJudgePanel(body) {
    return apiRequest("/admin/judge-panels", {
      method: "POST",
      body: JSON.stringify(body)
    });
  },
  updateJudgePanel(id, body) {
    return apiRequest(`/admin/judge-panels/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body)
    });
  },
  deleteJudgePanel(id) {
    return apiRequest(`/admin/judge-panels/${encodeURIComponent(id)}`, {
      method: "DELETE"
    });
  },
  updateTeamWinner(teamId, body) {
    return apiRequest(`/admin/teams/${encodeURIComponent(teamId)}/winner`, {
      method: "PATCH",
      body: JSON.stringify(body)
    });
  },
  deleteTeam(teamId) {
    return apiRequest(`/admin/teams/${encodeURIComponent(teamId)}`, {
      method: "DELETE"
    });
  },
  getTeamPresentationDownloadUrl(teamId) {
    return apiRequest(
      `/admin/teams/${encodeURIComponent(teamId)}/presentation/download-url`
    );
  },
  async exportPresentationsZip() {
    const user = auth.currentUser;
    if (!user) {
      throw new Error("Not signed in. Sign in with an admin account.");
    }
    const response = await fetch(`${API_BASE_URL}/admin/presentations/export`, {
      headers: { Authorization: `Bearer ${await user.getIdToken()}` }
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      const message = payload?.error?.message ?? "Failed to export presentations.";
      const error = new Error(message);
      error.status = response.status;
      throw error;
    }
    const blob = await response.blob();
    const fileName = "sih-sprint-2026-presentations.zip";
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    const count = Number(response.headers.get("X-Presentation-Count") || 0);
    return { fileName, count };
  },
  resetTeamProblemStatement(teamId) {
    return apiRequest(
      `/admin/teams/${encodeURIComponent(teamId)}/problem-statement/reset`,
      { method: "POST" }
    );
  },
  removeTeamMember(teamId, memberEmail) {
    return apiRequest(
      `/admin/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(memberEmail)}/remove`,
      { method: "POST" }
    );
  },
  getUsers({ role, q } = {}) {
    const query = new URLSearchParams();
    if (role && role !== "ALL") query.set("role", role);
    if (q) query.set("q", q);
    const suffix = query.toString() ? `?${query}` : "";
    return apiRequest(`/admin/users${suffix}`);
  },
  deleteUser(email) {
    return apiRequest(`/admin/users/${encodeURIComponent(email)}`, {
      method: "DELETE"
    });
  },
  getAnnouncements() {
    return apiRequest("/announcements");
  },
  postAnnouncement(body) {
    return apiRequest("/admin/announcements", {
      method: "POST",
      body: JSON.stringify(body)
    });
  },
  getProblemStatements() {
    return apiRequest("/admin/problem-statements");
  },
  getThemes() {
    return apiRequest("/admin/themes");
  },
  createTheme(body) {
    return apiRequest("/admin/themes", {
      method: "POST",
      body: JSON.stringify(body)
    });
  },
  deleteTheme(themeId) {
    return apiRequest(`/admin/themes/${encodeURIComponent(themeId)}`, {
      method: "DELETE"
    });
  },
  createProblemStatement(body) {
    return apiRequest("/admin/problem-statements", {
      method: "POST",
      body: JSON.stringify(body)
    });
  },
  deleteProblemStatement(id) {
    return apiRequest(`/admin/problem-statements/${encodeURIComponent(id)}`, {
      method: "DELETE"
    });
  },
  publishProblemStatements(scope = "all") {
    return apiRequest("/admin/problem-statements/publish", {
      method: "POST",
      body: JSON.stringify({ scope })
    });
  },
  publishTheme(themeId) {
    return apiRequest(`/admin/themes/${encodeURIComponent(themeId)}/publish`, {
      method: "POST"
    });
  },
  publishProblemStatement(id) {
    return apiRequest(`/admin/problem-statements/${encodeURIComponent(id)}/publish`, {
      method: "POST"
    });
  },
  getSystemStatus() {
    return apiRequest("/admin/system-status");
  },
  getSettings() {
    return apiRequest("/admin/settings");
  },
  updateSettings(body) {
    return apiRequest("/admin/settings", {
      method: "PATCH",
      body: JSON.stringify(body)
    });
  }
};
