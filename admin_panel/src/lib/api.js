const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000";
const DEV_USER = import.meta.env.VITE_DEV_USER ?? "dev-admin";
const DEV_EMAIL = import.meta.env.VITE_DEV_EMAIL ?? "admin@iar.ac.in";

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      "x-dev-user": DEV_USER,
      "x-dev-email": DEV_EMAIL,
      ...(options.headers ?? {})
    }
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = payload?.error?.message ?? "Request failed.";
    throw new Error(message);
  }

  return payload.data;
}

export const api = {
  getAdminTeams(state) {
    const query = state && state !== "ALL" ? `?state=${encodeURIComponent(state)}` : "";
    return apiRequest(`/admin/teams${query}`);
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
  deleteTeam(teamId) {
    return apiRequest(`/admin/teams/${encodeURIComponent(teamId)}`, {
      method: "DELETE"
    });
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
  }
};
