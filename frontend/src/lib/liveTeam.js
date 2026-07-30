import { io } from 'socket.io-client';
import { auth } from './firebase';
import { approvalStateFromTeamState, enrichTeamMeta } from './teamStatus';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000';

let socket = null;
let connectPromise = null;
const squadListeners = new Map(); // email -> Set<fn>
const notifListeners = new Map(); // email -> Set<fn>
const openworldListeners = new Set();
/** Last squad payload per email — instant paint on re-subscribe without round-trip */
const lastSquadByEmail = new Map();
const lastNotifs = { items: null };
const LAST_SQUAD_KEY = 'sihLastSquad';
const LAST_NOTIFS_KEY = 'sihLastNotifs';

function readPersistedSquad(email) {
  try {
    const raw = localStorage.getItem(LAST_SQUAD_KEY);
    if (!raw) return null;
    const payload = JSON.parse(raw);
    if (payload?.me?.email && payload.me.email === email) return payload;
  } catch {
    /* ignore */
  }
  return null;
}

function persistSquad(payload) {
  try {
    if (payload?.me?.email) {
      localStorage.setItem(LAST_SQUAD_KEY, JSON.stringify(payload));
    }
  } catch {
    /* ignore */
  }
}

function readPersistedNotifs() {
  try {
    const raw = localStorage.getItem(LAST_NOTIFS_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function persistNotifs(items) {
  try {
    localStorage.setItem(LAST_NOTIFS_KEY, JSON.stringify(items || []));
  } catch {
    /* ignore */
  }
}

function addListener(map, email, fn) {
  const key = String(email).trim().toLowerCase();
  if (!map.has(key)) map.set(key, new Set());
  map.get(key).add(fn);
  return () => {
    const set = map.get(key);
    if (!set) return;
    set.delete(fn);
    if (!set.size) map.delete(key);
  };
}

function emitTo(map, email, payload) {
  const key = String(email || '').trim().toLowerCase();
  const set = map.get(key);
  if (!set) return;
  set.forEach((fn) => {
    try {
      fn(payload);
    } catch (err) {
      console.warn('[ws] listener error', err);
    }
  });
}

async function authPayload() {
  const user = auth.currentUser;
  const cached = (() => {
    try {
      return JSON.parse(localStorage.getItem('sihProfile') || 'null');
    } catch {
      return null;
    }
  })();

  const hints = {};
  if (cached?.teamId) hints.teamIdHint = cached.teamId;
  if (cached?.role) hints.roleHint = cached.role;
  if (cached?.fullName || cached?.name) hints.nameHint = cached.fullName || cached.name;

  if (user) {
    return { token: await user.getIdToken(), ...hints };
  }
  if (cached?.email) {
    return { devEmail: cached.email, ...hints };
  }
  return {};
}

export async function ensureLiveSocket() {
  if (socket?.connected) return socket;
  if (connectPromise) return connectPromise;

  connectPromise = (async () => {
    const authFields = await authPayload();
    if (!authFields.token && !authFields.devEmail) {
      throw new Error('Not authenticated for live updates.');
    }

    if (socket) {
      socket.auth = authFields;
      socket.connect();
    } else {
      socket = io(API_BASE_URL, {
        path: '/socket.io',
        transports: ['websocket', 'polling'],
        auth: authFields,
        autoConnect: true,
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 800,
      });

      socket.on('squad:update', (payload) => {
        const email = payload?.me?.email;
        if (email) {
          lastSquadByEmail.set(String(email).toLowerCase(), payload);
          persistSquad(payload);
          emitTo(squadListeners, email, payload);
        }
      });

      socket.on('notifications:update', (items) => {
        lastNotifs.items = items;
        persistNotifs(items);
        notifListeners.forEach((set) => {
          set.forEach((fn) => {
            try {
              fn(items);
            } catch (err) {
              console.warn('[ws] notif listener error', err);
            }
          });
        });
      });

      socket.on('openworld:update', (payload) => {
        openworldListeners.forEach((fn) => {
          try {
            fn(payload);
          } catch (err) {
            console.warn('[ws] openworld listener error', err);
          }
        });
      });

      socket.on('connect_error', (err) => {
        console.warn('[ws] connect_error', err?.message || err);
      });

      socket.io.on('reconnect_attempt', async () => {
        try {
          socket.auth = await authPayload();
        } catch {
          /* ignore */
        }
      });
    }

    if (!socket.connected) {
      await new Promise((resolve, reject) => {
        const onConnect = () => {
          cleanup();
          resolve(socket);
        };
        const onErr = (err) => {
          cleanup();
          reject(err);
        };
        const cleanup = () => {
          socket.off('connect', onConnect);
          socket.off('connect_error', onErr);
        };
        socket.once('connect', onConnect);
        socket.once('connect_error', onErr);
      });
    }

    return socket;
  })();

  try {
    return await connectPromise;
  } finally {
    connectPromise = null;
  }
}

/** Drop the live socket on logout so the next login opens a fresh auth session. */
export function disconnectLiveSocket() {
  connectPromise = null;
  lastSquadByEmail.clear();
  lastNotifs.items = null;
  if (!socket) return;
  try {
    socket.removeAllListeners();
    socket.disconnect();
  } catch {
    /* ignore */
  }
  socket = null;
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

function mapSquadPayload(payload) {
  const me = payload?.me || null;
  if (!me) {
    return { me: null, myTeam: null, team: null };
  }

  if (!me.teamId) {
    const pendingJoin = payload?.pendingJoin;
    if (pendingJoin?.request) {
      const team = mapApiTeam(pendingJoin.team, []);
      const myTeam = {
        code: team?.code || '',
        teamId: pendingJoin.request.teamId,
        teamName: team?.name || 'Team',
        role: 'member',
        status: 'pending',
        playerId: me.email,
        playerName: me.name,
        requestId: pendingJoin.request.id,
      };
      return { me, myTeam, team: team || { id: pendingJoin.request.teamId, name: 'Team', members: [], pending: [] } };
    }
    return { me, myTeam: null, team: null };
  }

  const team = mapApiTeam(payload.team, payload.pendingRequests || []);
  if (!team) {
    return {
      me,
      myTeam: {
        code: '',
        teamId: me.teamId,
        teamName: 'Squad',
        role: me.role === 'LEADER' ? 'leader' : 'member',
        status: 'active',
        playerId: me.email,
        playerName: me.name,
        state: 'DRAFT',
        teamStatus: 'draft',
        approvalState: 'idle',
      },
      team: null,
    };
  }

  const myTeam = {
    code: team.code,
    teamId: team.id,
    teamName: team.name,
    role: me.role === 'LEADER' ? 'leader' : 'member',
    status: 'active',
    playerId: me.email,
    playerName: me.name,
    state: team.state || 'DRAFT',
    teamStatus: team.teamStatus || 'draft',
    approvalState: approvalStateFromTeamState(team.state),
  };

  return { me, myTeam, team };
}

function mapNotifications(items) {
  return (items || [])
    .map((data) => {
      const createdAt = data.createdAt ? new Date(data.createdAt) : null;
      return {
        id: data.id,
        type: data.type,
        payload: data.payload || {},
        read: Boolean(data.read),
        unread: !data.read,
        createdAt,
        time: createdAt ? relativeTime(createdAt) : 'Just now',
        tag: notifTag(data.type),
        title: notifTitle(data.type, data.payload),
        body: notifBody(data.type, data.payload),
      };
    })
    .sort((a, b) => (b.createdAt?.getTime?.() || 0) - (a.createdAt?.getTime?.() || 0));
}

/**
 * Live squad feed via WebSocket (Socket.IO).
 * Same callback shape as the old Firestore listener: { me, myTeam, team }.
 */
export function subscribeSquadLive(email, onChange, onError) {
  if (!email) {
    onChange({ me: null, myTeam: null, team: null });
    return () => {};
  }

  const normalized = String(email).trim().toLowerCase();
  let cancelled = false;

  const onPayload = (payload) => {
    if (cancelled) return;
    if (payload?.me?.email && payload.me.email !== normalized) return;
    onChange(mapSquadPayload(payload));
  };

  // Instant: memory → localStorage (no wait for Firestore RTT)
  const cached = lastSquadByEmail.get(normalized) || readPersistedSquad(normalized);
  if (cached) {
    lastSquadByEmail.set(normalized, cached);
    onPayload(cached);
  }

  const remove = addListener(squadListeners, normalized, onPayload);

  ensureLiveSocket()
    .then((s) => {
      if (cancelled) return;
      // Only ask server if we have nothing cached yet
      if (!lastSquadByEmail.has(normalized)) {
        s.emit('squad:refresh');
      }
    })
    .catch((err) => {
      if (!cancelled) onError?.(err);
    });

  return () => {
    cancelled = true;
    remove();
  };
}

/**
 * Directory refresh signal (openworld / vacant squads changed).
 */
export function subscribeOpenworldUpdate(onUpdate, onError) {
  if (typeof onUpdate !== 'function') return () => {};
  openworldListeners.add(onUpdate);
  ensureLiveSocket().catch((err) => onError?.(err));
  return () => {
    openworldListeners.delete(onUpdate);
  };
}

/**
 * Live notifications via WebSocket.
 */
export function subscribeNotifications(email, onChange, onError) {
  if (!email) {
    onChange([]);
    return () => {};
  }

  const normalized = String(email).trim().toLowerCase();
  let cancelled = false;

  const onPayload = (items) => {
    if (cancelled) return;
    onChange(mapNotifications(items));
  };

  if (lastNotifs.items) onPayload(lastNotifs.items);
  else {
    const persisted = readPersistedNotifs();
    if (persisted) {
      lastNotifs.items = persisted;
      onPayload(persisted);
    }
  }

  const remove = addListener(notifListeners, normalized, onPayload);

  ensureLiveSocket()
    .then((s) => {
      if (cancelled) return;
      if (!lastNotifs.items) {
        s.emit('notifications:refresh');
      }
    })
    .catch((err) => {
      if (!cancelled) onError?.(err);
    });

  return () => {
    cancelled = true;
    remove();
  };
}

function notifTag(type) {
  if (String(type || '').startsWith('JOIN')) return 'Squad';
  if (String(type || '').startsWith('TEAM')) return 'Team';
  if (type === 'ANNOUNCEMENT') return 'News';
  return 'System';
}

function notifTitle(type, payload = {}) {
  switch (type) {
    case 'JOIN_REQUEST':
      return 'Join request received';
    case 'JOIN_ACCEPTED':
      return 'Join request accepted';
    case 'JOIN_REJECTED':
      return 'Join request declined';
    case 'TEAM_STATUS':
      return `Team ${payload.status || 'updated'}`;
    case 'TEAM_DELETED':
      return 'Team disbanded';
    case 'TEAM_KICKED':
      return 'Removed from squad';
    case 'ANNOUNCEMENT':
      return payload.title || 'Announcement';
    default:
      return 'Notification';
  }
}

function notifBody(type, payload = {}) {
  switch (type) {
    case 'JOIN_REQUEST':
      return `${payload.requesterName || 'An operative'} wants to join your squad.`;
    case 'JOIN_ACCEPTED':
      return `You are in ${payload.teamName || 'the team'}.`;
    case 'JOIN_REJECTED':
      return `${payload.teamName || 'The team'} declined your request.`;
    case 'TEAM_STATUS':
      return payload.feedback || `Status is now ${payload.status || 'updated'}.`;
    case 'TEAM_DELETED':
      return payload.reason === 'LEADER_LEFT'
        ? `${payload.teamName || 'Your team'} was disbanded. You are a lone wolf again.`
        : `${payload.teamName || 'Your team'} was removed. You are a lone wolf again.`;
    case 'TEAM_KICKED':
      return payload.reason === 'ADMIN_REMOVED'
        ? `An admin removed you from ${payload.teamName || 'the squad'}.`
        : `You were removed from ${payload.teamName || 'the squad'}.`;
    case 'ANNOUNCEMENT':
      return payload.body || 'Open notifications for details.';
    default:
      return 'Open Squad for details.';
  }
}

function relativeTime(date) {
  const diff = Math.max(0, Date.now() - date.getTime());
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
