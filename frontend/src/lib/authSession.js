const PROFILE_KEY = 'sihProfile';
const PLAYER_NAME_KEY = 'sihPlayerName';
const AGENT_KEY = 'sihSelectedAgent';
const MENU_TAB_KEY = 'sihMenuTab';
const MY_TEAM_KEY = 'sihMyTeam';

function isPresent(value) {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string' && value.trim() === '') return false;
  return true;
}

/** Prefer incoming when present; otherwise keep cached value. */
function pickField(incoming, cached, key) {
  if (isPresent(incoming?.[key])) return incoming[key];
  if (isPresent(cached?.[key])) return cached[key];
  return incoming?.[key] ?? cached?.[key] ?? '';
}

export function cacheProfile(user) {
  if (!user) return;
  const cached = readCachedProfile();

  const incoming = {
    fullName: user.name,
    name: user.name,
    email: user.email,
    branch: user.branch || user.dept || '',
    semester: user.sem != null ? String(user.sem) : '',
    gender: user.gender || '',
    phone: user.phone_no || user.phone || '',
    phone_no: user.phone_no || user.phone || '',
    role: user.role,
    teamId: user.teamId,
    agentCardId: user.agentCardId ?? null,
  };

  const profile = cached
    ? {
        fullName: pickField(incoming, cached, 'fullName'),
        name: pickField(incoming, cached, 'name'),
        email: pickField(incoming, cached, 'email'),
        branch: pickField(incoming, cached, 'branch'),
        semester: pickField(incoming, cached, 'semester'),
        gender: pickField(incoming, cached, 'gender'),
        phone: pickField(incoming, cached, 'phone'),
        phone_no: pickField(incoming, cached, 'phone_no'),
        // role / teamId / agent: honor explicit server values (including null teamId)
        role: isPresent(incoming.role) ? incoming.role : cached.role ?? incoming.role,
        teamId: user.teamId !== undefined ? user.teamId : cached.teamId ?? user.teamId,
        agentCardId:
          user.agentCardId != null ? user.agentCardId : cached.agentCardId ?? incoming.agentCardId,
      }
    : incoming;

  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    if (profile.fullName) localStorage.setItem(PLAYER_NAME_KEY, profile.fullName);
    if (profile.agentCardId != null) {
      localStorage.setItem(AGENT_KEY, String(profile.agentCardId));
    }
  } catch {
    /* ignore */
  }
  return profile;
}

export function readCachedProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Clear cached profile/team when signing out (Firebase auth session is separate). */
export function clearCachedSession() {
  try {
    localStorage.removeItem(PROFILE_KEY);
    localStorage.removeItem(PLAYER_NAME_KEY);
    localStorage.removeItem(AGENT_KEY);
    localStorage.removeItem(MENU_TAB_KEY);
    localStorage.removeItem(MY_TEAM_KEY);
    localStorage.removeItem('sihLastSquad');
    localStorage.removeItem('sihLastNotifs');
  } catch {
    /* ignore */
  }
}

export function setPreferredMenuTab(tab) {
  try {
    if (tab) localStorage.setItem(MENU_TAB_KEY, tab);
    else localStorage.removeItem(MENU_TAB_KEY);
  } catch {
    /* ignore */
  }
}

export function consumePreferredMenuTab() {
  try {
    const tab = localStorage.getItem(MENU_TAB_KEY);
    if (tab) localStorage.removeItem(MENU_TAB_KEY);
    return tab;
  } catch {
    return null;
  }
}

export function routeAfterAuth(user) {
  if (!user?.agentCardId) return '/agent-select';
  setPreferredMenuTab('home');
  return '/menu';
}
