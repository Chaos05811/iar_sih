/**
 * Local team registry for SIH Sprint demo (no backend).
 * Teams + membership live in localStorage so create/join/approve can be exercised.
 */

const TEAMS_KEY = 'sihTeams';
const MY_TEAM_KEY = 'sihMyTeam';

function safeParse(raw, fallback) {
  try {
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function getPlayerId(profile, playerName) {
  const email = profile?.email?.trim();
  if (email) return email.toLowerCase();
  const name = (playerName || 'operative').trim().toLowerCase().replace(/\s+/g, '-');
  return `player:${name}`;
}

export function loadTeams() {
  return safeParse(localStorage.getItem(TEAMS_KEY), {});
}

export function saveTeams(teams) {
  localStorage.setItem(TEAMS_KEY, JSON.stringify(teams));
}

export function loadMyTeam() {
  return safeParse(localStorage.getItem(MY_TEAM_KEY), null);
}

export function saveMyTeam(myTeam) {
  if (!myTeam) {
    localStorage.removeItem(MY_TEAM_KEY);
    return;
  }
  localStorage.setItem(MY_TEAM_KEY, JSON.stringify(myTeam));
}

export function generateTeamCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `SIH-${code}`;
}

export function createTeam({ name, playerId, playerName }) {
  const teams = loadTeams();
  let code = generateTeamCode();
  while (teams[code]) code = generateTeamCode();

  const team = {
    code,
    name: name.trim(),
    leaderId: playerId,
    leaderName: playerName,
    members: [
      {
        id: playerId,
        name: playerName,
        role: 'Team Lead',
        isLeader: true,
      },
    ],
    pending: [],
    createdAt: Date.now(),
  };

  teams[code] = team;
  saveTeams(teams);

  const myTeam = {
    code,
    teamName: team.name,
    role: 'leader',
    status: 'active',
    playerId,
    playerName,
  };
  saveMyTeam(myTeam);

  return { team, myTeam };
}

export function requestJoinTeam({ code, playerId, playerName }) {
  const normalized = String(code || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');

  if (normalized.length < 3) {
    return { ok: false, error: 'Enter a team code (at least 3 characters).' };
  }

  const teams = loadTeams();
  let team = teams[normalized];

  // No backend yet — accept any code. Missing codes become a local demo team.
  if (!team) {
    team = {
      code: normalized,
      name: `TEAM ${normalized.replace(/^SIH-/, '')}`,
      leaderId: 'npc-leader',
      leaderName: 'Team Lead',
      members: [
        {
          id: 'npc-leader',
          name: 'Team Lead',
          role: 'Team Lead',
          isLeader: true,
        },
      ],
      pending: [],
      createdAt: Date.now(),
      demo: true,
    };
    teams[team.code] = team;
    saveTeams(teams);
  }

  if (team.members.some((m) => m.id === playerId)) {
    const myTeam = {
      code: team.code,
      teamName: team.name,
      role: team.leaderId === playerId ? 'leader' : 'member',
      status: 'active',
      playerId,
      playerName,
    };
    saveMyTeam(myTeam);
    return { ok: true, alreadyMember: true, team, myTeam };
  }

  if (team.members.length >= 6) {
    return { ok: false, error: 'This team is already full (6/6).' };
  }

  // Open lobby (leader left) — first joiner becomes Team Lead
  if (!team.leaderId || team.members.length === 0) {
    team.leaderId = playerId;
    team.leaderName = playerName;
    team.members = [
      {
        id: playerId,
        name: playerName,
        role: 'Team Lead',
        isLeader: true,
      },
    ];
    team.pending = [];
    teams[team.code] = team;
    saveTeams(teams);
    const myTeam = {
      code: team.code,
      teamName: team.name,
      role: 'leader',
      status: 'active',
      playerId,
      playerName,
    };
    saveMyTeam(myTeam);
    return { ok: true, becameLeader: true, team, myTeam };
  }

  // No backend — admit joiners immediately as members (skip pending approval)
  team.pending = (team.pending || []).filter((p) => p.id !== playerId);
  team.members = [
    ...team.members,
    {
      id: playerId,
      name: playerName,
      role: 'Operative',
      isLeader: false,
    },
  ];
  teams[team.code] = team;
  saveTeams(teams);

  const myTeam = {
    code: team.code,
    teamName: team.name,
    role: 'member',
    status: 'active',
    playerId,
    playerName,
  };
  saveMyTeam(myTeam);

  return { ok: true, team, myTeam, demoJoined: true };
}

export function cancelJoinRequest(playerId) {
  const my = loadMyTeam();
  if (!my || my.status !== 'pending') {
    saveMyTeam(null);
    return;
  }
  const teams = loadTeams();
  const team = teams[my.code];
  if (team) {
    team.pending = team.pending.filter((p) => p.id !== playerId);
    teams[my.code] = team;
    saveTeams(teams);
  }
  saveMyTeam(null);
}

export function approveJoinRequest(code, requesterId) {
  const teams = loadTeams();
  const team = teams[code];
  if (!team) return { ok: false, error: 'Team not found.' };
  if (team.members.length >= 6) return { ok: false, error: 'Team is full.' };

  const pending = team.pending.find((p) => p.id === requesterId);
  if (!pending) return { ok: false, error: 'Request not found.' };

  team.pending = team.pending.filter((p) => p.id !== requesterId);
  team.members = [
    ...team.members,
    {
      id: pending.id,
      name: pending.name,
      role: 'Operative',
      isLeader: false,
    },
  ];
  teams[code] = team;
  saveTeams(teams);

  // If this browser is the requester (rare same-session case), flip them active
  const my = loadMyTeam();
  if (my && my.playerId === requesterId && my.code === code) {
    saveMyTeam({
      ...my,
      teamName: team.name,
      role: 'member',
      status: 'active',
    });
  }

  return { ok: true, team };
}

export function rejectJoinRequest(code, requesterId) {
  const teams = loadTeams();
  const team = teams[code];
  if (!team) return { ok: false, error: 'Team not found.' };
  team.pending = team.pending.filter((p) => p.id !== requesterId);
  teams[code] = team;
  saveTeams(teams);

  const my = loadMyTeam();
  if (my && my.playerId === requesterId && my.code === code && my.status === 'pending') {
    saveMyTeam(null);
  }

  return { ok: true, team };
}

export function getTeam(code) {
  if (!code) return null;
  return loadTeams()[code] || null;
}

export function syncMyTeamFromRegistry(playerId) {
  const my = loadMyTeam();
  if (!my) return null;
  const team = getTeam(my.code);
  if (!team) {
    saveMyTeam(null);
    return null;
  }

  const inMembers = team.members.some((m) => m.id === playerId);
  const inPending = team.pending.some((p) => p.id === playerId);

  if (inMembers) {
    const next = {
      ...my,
      teamName: team.name,
      role: team.leaderId === playerId ? 'leader' : 'member',
      status: 'active',
    };
    saveMyTeam(next);
    return next;
  }

  if (inPending) {
    const next = {
      ...my,
      teamName: team.name,
      role: 'member',
      status: 'pending',
    };
    saveMyTeam(next);
    return next;
  }

  // Rejected or removed
  saveMyTeam(null);
  return null;
}

export function leaveTeam(playerId) {
  const my = loadMyTeam();
  if (!my) return;
  const teams = loadTeams();
  const team = teams[my.code];
  if (team) {
    team.pending = (team.pending || []).filter((p) => p.id !== playerId);
    team.members = (team.members || []).filter((m) => m.id !== playerId);

    if (team.leaderId === playerId) {
      if (team.members.length === 0) {
        // Keep an open lobby so the code can still be used to join
        team.leaderId = null;
        team.leaderName = team.leaderName || 'Open Lobby';
      } else {
        team.leaderId = team.members[0].id;
        team.leaderName = team.members[0].name;
        team.members[0] = {
          ...team.members[0],
          isLeader: true,
          role: 'Team Lead',
        };
      }
    }

    teams[my.code] = team;
    saveTeams(teams);
  }
  saveMyTeam(null);
}
