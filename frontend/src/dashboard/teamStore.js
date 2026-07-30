/**
 * API-backed team registry. Keeps a local cache so existing UI can read sync snapshots
 * while mutations go through the backend.
 */

import { api } from '../lib/api';
import { cacheProfile, readCachedProfile } from '../lib/authSession';
import { enrichTeamMeta } from '../lib/teamStatus';

const MY_TEAM_KEY = 'sihMyTeam';

let cache = {
  myTeam: null,
  team: null,
  me: null,
};

function safeParse(raw, fallback) {
  try {
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function persistMyTeam(myTeam) {
  cache.myTeam = myTeam;
  if (!myTeam) {
    localStorage.removeItem(MY_TEAM_KEY);
    return;
  }
  localStorage.setItem(MY_TEAM_KEY, JSON.stringify(myTeam));
}

export function getPlayerId(profile, playerName) {
  const email = profile?.email?.trim();
  if (email) return email.toLowerCase();
  const name = (playerName || 'operative').trim().toLowerCase().replace(/\s+/g, '-');
  return `player:${name}`;
}

export function loadMyTeam() {
  if (cache.myTeam) return cache.myTeam;
  const stored = safeParse(localStorage.getItem(MY_TEAM_KEY), null);
  cache.myTeam = stored;
  return stored;
}

export function saveMyTeam(myTeam) {
  persistMyTeam(myTeam);
}

/**
 * Instant stub from profile so Squad never flashes Create/Join while Firestore hydrates.
 * Does not overwrite a richer cached team for the same teamId.
 */
export function seedMyTeamFromProfile(me) {
  if (!me) return null;
  const onTeam =
    me.role === 'LEADER' || me.role === 'MEMBER' || Boolean(me.teamId);
  if (!onTeam) return null;

  const existing = loadMyTeam();
  if (
    existing?.status === 'active' &&
    existing?.teamId &&
    (!me.teamId || existing.teamId === me.teamId)
  ) {
    return existing;
  }

  const stub = {
    code: existing?.code || '',
    teamId: me.teamId || existing?.teamId || null,
    teamName: existing?.teamName || 'Squad',
    role: me.role === 'LEADER' ? 'leader' : 'member',
    status: 'active',
    playerId: me.email,
    playerName: me.name,
    state: existing?.state || 'DRAFT',
    teamStatus: existing?.teamStatus || 'draft',
    approvalState: existing?.approvalState || 'idle',
  };
  persistMyTeam(stub);
  return stub;
}

export function getTeam(code) {
  if (!cache.team) return null;
  if (code && String(cache.team.code).toUpperCase() !== String(code).toUpperCase()) {
    return cache.team;
  }
  return cache.team;
}

function mapApiTeam(apiTeam, pending = []) {
  if (!apiTeam) return null;
  const meta = enrichTeamMeta(apiTeam);
  return {
    id: apiTeam.id,
    code: apiTeam.teamCode,
    name: apiTeam.name,
    leaderId: apiTeam.leader?.email,
    leaderName: apiTeam.leader?.name,
    members: (apiTeam.members || []).map((member) => ({
      id: member.email,
      name: member.name,
      role: member.email === apiTeam.leader?.email ? 'Team Lead' : 'Operative',
      isLeader: member.email === apiTeam.leader?.email,
      agentCardId: member.agentCardId,
      branch: member.branch || member.dept,
      sem: member.sem,
    })),
    pending: pending.map((request) => ({
      id: request.id,
      name: request.name || request.fromEmail,
      email: request.fromEmail,
    })),
    state: meta.state,
    teamStatus: meta.teamStatus,
    maxSize: apiTeam.maxSize,
    memberCount: apiTeam.memberCount,
    feedback: apiTeam.feedback,
    problemStatementId: apiTeam.problemStatementId ?? null,
    presentation: apiTeam.presentation ?? null,
  };
}

function mapMyTeam({ apiTeam, role, playerId, playerName, status }) {
  const meta = enrichTeamMeta(apiTeam);
  return {
    code: apiTeam.teamCode,
    teamId: apiTeam.id,
    teamName: apiTeam.name,
    role: role === 'LEADER' ? 'leader' : 'member',
    status,
    playerId,
    playerName,
    state: meta.state,
    teamStatus: meta.teamStatus,
    approvalState: meta.approvalState,
  };
}

export async function refreshFromApi() {
  const me = await api.getMe();
  cache.me = me;
  cacheProfile(me);

  if (!me.teamId) {
    const pendingJoin = await api.getMyTeamRequests().catch(() => null);
    if (pendingJoin?.team && pendingJoin?.request) {
      const team = mapApiTeam(pendingJoin.team, []);
      cache.team = team;
      const myTeam = mapMyTeam({
        apiTeam: pendingJoin.team,
        role: 'MEMBER',
        playerId: me.email,
        playerName: me.name,
        status: 'pending',
      });
      myTeam.requestId = pendingJoin.request.id;
      persistMyTeam(myTeam);
      return myTeam;
    }

    cache.team = null;
    persistMyTeam(null);
    return null;
  }

  const mine = await api.getMyTeam();
  if (!mine?.team) {
    cache.team = null;
    persistMyTeam(null);
    return null;
  }

  let pending = [];
  if (me.role === 'LEADER') {
    pending = await api.getTeamJoinRequests(mine.team.id).catch(() => []);
  }

  const team = mapApiTeam(mine.team, pending);
  cache.team = team;
  const myTeam = mapMyTeam({
    apiTeam: mine.team,
    role: me.role,
    playerId: me.email,
    playerName: me.name,
    status: 'active',
  });
  persistMyTeam(myTeam);
  return myTeam;
}

export async function syncMyTeamFromRegistry() {
  try {
    return await refreshFromApi();
  } catch {
    return loadMyTeam();
  }
}

function resolveLocalMe(overrides = {}) {
  const cached = cache.me || (() => {
    const p = readCachedProfile();
    if (!p?.email) return null;
    return {
      email: p.email,
      name: p.fullName || p.name,
      role: p.role,
      teamId: p.teamId,
    };
  })();
  if (!cached?.email) return null;
  const clean = Object.fromEntries(
    Object.entries(overrides).filter(([, v]) => v !== undefined && v !== null)
  );
  const me = { ...cached, ...clean };
  cache.me = me;
  cacheProfile(me);
  return me;
}

export async function createTeam({ name }) {
  const apiTeam = await api.createTeam({ name });
  const me =
    resolveLocalMe({
      role: 'LEADER',
      teamId: apiTeam.id,
      name: apiTeam.leader?.name,
      email: apiTeam.leader?.email,
    }) || (await api.getMe().then((u) => (cacheProfile(u), (cache.me = u), u)));
  const team = mapApiTeam(apiTeam, []);
  cache.team = team;
  const myTeam = mapMyTeam({
    apiTeam,
    role: 'LEADER',
    playerId: me.email,
    playerName: me.name,
    status: 'active',
  });
  persistMyTeam(myTeam);
  return { team, myTeam };
}

export async function updateTeamName(teamId, name) {
  const apiTeam = await api.updateTeamName(teamId, { name });
  const team = mapApiTeam(apiTeam, []);
  cache.team = team;
  const myTeam = loadMyTeam();
  if (myTeam?.teamId === teamId) {
    const next = { ...myTeam, teamName: apiTeam.name };
    persistMyTeam(next);
    return { team, myTeam: next };
  }
  return { team, myTeam };
}

export async function requestJoinTeam({ code }) {
  const normalized = String(code || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');

  if (normalized.length < 4) {
    return { ok: false, error: 'Enter a valid team code.' };
  }

  try {
    const request = await api.joinTeam({ teamCode: normalized });
    const me =
      resolveLocalMe() ||
      (await api.getMe().then((u) => (cacheProfile(u), (cache.me = u), u)));

    const pendingJoin = await api.getMyTeamRequests().catch(() => null);
    const apiTeam = pendingJoin?.team;
    if (!apiTeam) {
      const myTeam = {
        code: normalized,
        teamName: normalized,
        role: 'member',
        status: 'pending',
        playerId: me.email,
        playerName: me.name,
        requestId: request.id,
      };
      persistMyTeam(myTeam);
      return {
        ok: true,
        myTeam,
        team: { code: normalized, name: normalized, members: [], pending: [] },
      };
    }

    const team = mapApiTeam(apiTeam, []);
    cache.team = team;
    const myTeam = mapMyTeam({
      apiTeam,
      role: 'MEMBER',
      playerId: me.email,
      playerName: me.name,
      status: 'pending',
    });
    myTeam.requestId = request.id;
    persistMyTeam(myTeam);
    return { ok: true, myTeam, team };
  } catch (error) {
    return { ok: false, error: error.message || 'Could not join team.' };
  }
}

export async function cancelJoinRequest() {
  const my = loadMyTeam();
  if (my?.requestId) {
    try {
      await api.cancelJoinRequest(my.requestId);
    } catch {
      /* ignore */
    }
  }
  cache.team = null;
  persistMyTeam(null);
}

export async function approveJoinRequest(_code, requestId) {
  try {
    await api.respondJoinRequest(requestId, 'accept');
    return { ok: true, team: cache.team };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

export async function rejectJoinRequest(_code, requestId) {
  try {
    await api.respondJoinRequest(requestId, 'reject');
    return { ok: true, team: cache.team };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

export async function kickMember(teamId, memberEmail) {
  try {
    await api.kickTeamMember(teamId, memberEmail);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

export async function submitTeamForApproval() {
  const current = loadMyTeam();
  let teamId = current?.teamId || cache.team?.id;
  if (!teamId) {
    await refreshFromApi();
    teamId = loadMyTeam()?.teamId || cache.team?.id;
  }
  if (!teamId) return { ok: false, error: 'No team to submit.' };
  try {
    const apiTeam = await api.submitTeam(teamId);
    if (apiTeam) {
      cache.team = mapApiTeam(apiTeam, cache.team?.pending || []);
    }
    const myTeam = loadMyTeam();
    if (myTeam) {
      const updated = {
        ...myTeam,
        state: apiTeam?.state || 'PENDING',
        teamStatus: 'pending',
        approvalState: 'waiting',
      };
      persistMyTeam(updated);
      return { ok: true, team: cache.team, myTeam: updated };
    }
    return { ok: true, team: cache.team };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

/** Clear local squad cache only (no API). */
export function clearLocalTeam() {
  persistMyTeam(null);
  cache.team = null;
}

/**
 * Leader leaves and destroys the team. All members become INDIVIDUAL.
 * Clears local cache on success.
 */
export async function leaveTeam(teamId) {
  const id = teamId || loadMyTeam()?.teamId || cache.team?.id;
  if (!id) return { ok: false, error: 'No team to leave.' };
  try {
    await api.leaveTeam(id);
    persistMyTeam(null);
    cache.team = null;
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}
