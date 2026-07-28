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
    const query = state && state !== "ALL" ? `?state=${state}` : "";
    return apiRequest(`/admin/teams${query}`);
  },
  updateTeamStatus(teamId, body) {
    return apiRequest(`/admin/teams/${teamId}/status`, {
      method: "PATCH",
      body: JSON.stringify(body)
    });
  },
  updateTeamScore(teamId, body) {
    return apiRequest(`/admin/teams/${teamId}/score`, {
      method: "PATCH",
      body: JSON.stringify(body)
    });
  },
  getUsers({ role, q } = {}) {
    const query = new URLSearchParams();
    if (role && role !== "ALL") query.set("role", role);
    if (q) query.set("q", q);
    const suffix = query.toString() ? `?${query}` : "";
    return apiRequest(`/admin/users${suffix}`);
  },
  getIndividuals() {
    return apiRequest("/admin/individuals");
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
  deleteTeam(teamId) {
    return apiRequest(`/admin/teams/${teamId}`, {
      method: "DELETE"
    });
  }
};
