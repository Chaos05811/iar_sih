import { auth } from './firebase';
import { forceEndSession, isSessionRevokedError } from './sessionEnd';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000';

export async function apiRequest(path, options = {}) {
  const headers = {
    'content-type': 'application/json',
    ...(options.headers ?? {}),
  };

  const user = auth.currentUser;
  if (user) {
    try {
      headers.Authorization = `Bearer ${await user.getIdToken()}`;
    } catch (tokenError) {
      if (isSessionRevokedError(tokenError)) {
        void forceEndSession('/');
      }
      const error = new Error(tokenError?.message || 'Session expired.');
      error.code = tokenError?.code;
      error.status = 401;
      throw error;
    }
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = payload?.error?.message ?? 'Request failed.';
    const error = new Error(message);
    error.code = payload?.error?.code;
    error.status = response.status;
    if (response.status === 401 && isSessionRevokedError(error)) {
      void forceEndSession('/');
    }
    throw error;
  }

  return payload.data;
}

export const api = {
  getMe() {
    return apiRequest('/me');
  },
  createProfile(body) {
    return apiRequest('/profile', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  getAgents() {
    return apiRequest('/agents');
  },
  claimAgent(cardId) {
    return apiRequest(`/agents/${encodeURIComponent(cardId)}/claim`, {
      method: 'POST',
    });
  },
  getAppSettings() {
    return apiRequest('/settings');
  },
  getTeams(params = {}) {
    const query = new URLSearchParams();
    if (params.state) query.set('state', params.state);
    if (params.hasVacancy) query.set('hasVacancy', 'true');
    const suffix = query.toString() ? `?${query}` : '';
    return apiRequest(`/teams${suffix}`);
  },
  getMyTeam() {
    return apiRequest('/teams/mine');
  },
  createTeam(body) {
    return apiRequest('/teams', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  updateTeamName(teamId, body) {
    return apiRequest(`/teams/${encodeURIComponent(teamId)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  joinTeam(body) {
    return apiRequest('/teams/join', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  respondJoinRequest(requestId, decision) {
    return apiRequest(`/teams/requests/${encodeURIComponent(requestId)}/respond`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
  },
  cancelJoinRequest(requestId) {
    return apiRequest(`/teams/requests/${encodeURIComponent(requestId)}/cancel`, {
      method: 'POST',
    });
  },
  submitTeam(teamId) {
    return apiRequest(`/teams/${encodeURIComponent(teamId)}/submit`, {
      method: 'POST',
    });
  },
  getMyTeamRequests() {
    return apiRequest('/teams/requests/mine');
  },
  getTeamJoinRequests(teamId) {
    return apiRequest(`/teams/${encodeURIComponent(teamId)}/requests`);
  },
  getOpenworld() {
    return apiRequest('/openworld');
  },
  getProblemStatements() {
    return apiRequest('/problem-statements');
  },
  selectProblemStatement(teamId, problemStatementId) {
    return apiRequest(`/teams/${encodeURIComponent(teamId)}/problem-statement`, {
      method: 'POST',
      body: JSON.stringify({ problemStatementId }),
    });
  },
  getPresentationUploadUrl(teamId, body) {
    return apiRequest(`/teams/${encodeURIComponent(teamId)}/presentation/upload-url`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  confirmPresentationUpload(teamId, body) {
    return apiRequest(`/teams/${encodeURIComponent(teamId)}/presentation/confirm`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  getPresentationDownloadUrl(teamId) {
    return apiRequest(`/teams/${encodeURIComponent(teamId)}/presentation/download-url`);
  },
  getPptTemplateDownloadUrl() {
    return apiRequest('/teams/ppt-template/download-url');
  },
  getVenueSheetDownloadUrl() {
    return apiRequest('/venue/download-url');
  },
  async uploadPresentation(teamId, file) {
    const mimeType =
      file.type ||
      (String(file.name || '')
        .toLowerCase()
        .endsWith('.ppt')
        ? 'application/vnd.ms-powerpoint'
        : 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
    const { uploadUrl, storagePath } = await api.getPresentationUploadUrl(teamId, {
      fileName: file.name,
      mimeType,
      sizeBytes: file.size,
    });
    const put = await fetch(uploadUrl, {
      method: 'PUT',
      body: file,
      headers: { 'Content-Type': mimeType },
    });
    if (!put.ok) {
      throw new Error('Could not upload presentation to storage.');
    }
    return api.confirmPresentationUpload(teamId, {
      storagePath,
      fileName: file.name,
      mimeType,
      sizeBytes: file.size,
    });
  },
  getRegistrationStats() {
    return apiRequest('/stats/registration');
  },
  kickTeamMember(teamId, memberEmail) {
    return apiRequest(
      `/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(memberEmail)}/kick`,
      { method: 'POST' }
    );
  },
  /** Leader only — destroys the team and resets all members to INDIVIDUAL. */
  leaveTeam(teamId) {
    return apiRequest(`/teams/${encodeURIComponent(teamId)}`, {
      method: 'DELETE',
    });
  },
};
