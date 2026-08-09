import React, { useEffect, useMemo, useRef, useState } from 'react';
import './competitive.css';
import PlayerCard from '../shared/PlayerCard';
import { AGENTS } from '../agent-select/agents';
import { subscribeSquadLive } from '../lib/liveTeam';
import {
  approveJoinRequest,
  cancelJoinRequest,
  createTeam,
  loadMyTeam,
  rejectJoinRequest,
  requestJoinTeam,
  saveMyTeam,
  submitTeamForApproval,
  updateTeamName,
  kickMember,
  leaveTeam,
} from './teamStore';
import { approvalStateFromTeamState } from '../lib/teamStatus';
import { cacheProfile, readCachedProfile } from '../lib/authSession';
import { REGISTRATION_CLOSED } from '../maintenance/enabled';

const SQUAD_SIZE = 6;
/** Fill center-out: two mid giants first, then neighbors, then outer wings */
const FILL_ORDER = [2, 3, 1, 4, 0, 5];
const SLOT_TIER = ['sm', 'md', 'lg', 'lg', 'md', 'sm'];

function initialsOf(name) {
  return String(name || 'OP')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function emptySlot() {
  return { status: 'empty' };
}

function agentLookForIndex(i) {
  const a = AGENTS[i % AGENTS.length];
  return { card: a.card, color: a.color, colorRgb: a.colorRgb, agentName: a.name };
}

function agentLookForId(agentCardId, i) {
  const id = Number(agentCardId);
  const agent = AGENTS.find((a) => a.id === id);
  if (agent) {
    return { card: agent.card, color: agent.color, colorRgb: agent.colorRgb, agentName: agent.name };
  }
  return agentLookForIndex(i);
}

function slotsFromTeam(team, playerName) {
  const arr = Array.from({ length: SQUAD_SIZE }, emptySlot);
  const members = [...(team?.members || [])];
  const leader = members.find((m) => m.isLeader) || members[0];
  const others = members.filter((m) => m && m !== leader);
  const ordered = leader ? [leader, ...others] : members;

  ordered.forEach((m, i) => {
    if (i >= FILL_ORDER.length) return;
    const idx = FILL_ORDER[i];
    const look = agentLookForId(m.agentCardId, i);
    arr[idx] = {
      status: 'filled',
      isHost: !!m.isLeader,
      player: {
        id: m.id,
        name: m.name || playerName,
        tag: m.isLeader ? 'lead#0001' : `op#${String(i).padStart(4, '0')}`,
        role: m.role || (m.isLeader ? 'Team Lead' : 'Operative'),
        card: look.card,
        color: look.color,
        colorRgb: look.colorRgb,
      },
    };
  });
  return arr;
}

function hostSlot(playerId, playerName, agentMeta) {
  return {
    status: 'filled',
    isHost: true,
    player: {
      id: playerId,
      name: playerName,
      tag: 'you#0001',
      role: 'Team Lead',
      card: agentMeta?.card || AGENTS[0].card,
      color: agentMeta?.color || AGENTS[0].color,
      colorRgb: agentMeta?.colorRgb || AGENTS[0].colorRgb,
    },
  };
}

function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 5l-7 7 7 7" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 13l4 4L19 7" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function HourglassIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 22h14M5 2h14M17 22v-4.17a2 2 0 0 0-.59-1.42L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22M7 2v4.17a2 2 0 0 0 .59 1.42L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="11" height="11" rx="1" />
      <path d="M5 15V5h10" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function LeaveTeamIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 7V5a1 1 0 0 1 1-1h8v16h-8a1 1 0 0 1-1-1v-2" />
      <path d="M15 12H3" />
      <path d="M6 9l-3 3 3 3" />
    </svg>
  );
}

function resolvePhase(initialIntent, myTeam, expectInSquad = false) {
  if (myTeam?.status === 'pending') return 'waiting';
  if (myTeam?.status === 'active') return 'roster';
  // Profile says they're on a team — stay on roster shell while live data arrives
  if (expectInSquad) return 'roster';
  if (initialIntent === 'join') return 'join';
  return 'create';
}

/**
 * Squad / team screen — create or join a team, then run the competitive
 * roster. Leaders keep full Accept / Reject / Approval controls.
 * Members only view the roster.
 */
export default function CompetitivePage({
  playerName = 'Guest Operative',
  playerId = 'player:guest',
  agentCard = null,
  agentColor = '#2fe0c9',
  agentColorRgb = null,
  initialIntent = null,
  /** True when profile says LEADER/MEMBER — skip Create/Join flash while live data arrives */
  expectInSquad = false,
  onBack = () => {},
  onLeftSquad = () => {},
  isNested = false,
}) {
  const agentMeta = useMemo(
    () => ({
      card: agentCard || AGENTS[4]?.card || AGENTS[0].card,
      color: agentColor,
      colorRgb: agentColorRgb,
    }),
    [agentCard, agentColor, agentColorRgb]
  );

  const [myTeam, setMyTeam] = useState(() => loadMyTeam());
  const [phase, setPhase] = useState(() =>
    resolvePhase(initialIntent, loadMyTeam(), expectInSquad)
  );
  const [teamNameInput, setTeamNameInput] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [formError, setFormError] = useState('');
  const [createdCode, setCreatedCode] = useState(myTeam?.code || '');
  const [createdName, setCreatedName] = useState(myTeam?.teamName || '');
  const [copied, setCopied] = useState(false);
  const [teamSnapshot, setTeamSnapshot] = useState(null);
  const [editingTeamName, setEditingTeamName] = useState(false);
  const [teamNameDraft, setTeamNameDraft] = useState('');
  const [teamNameError, setTeamNameError] = useState('');

  const [slots, setSlots] = useState(() => {
    const existing = loadMyTeam();
    if (existing?.status === 'active' || expectInSquad) {
      return Array.from({ length: SQUAD_SIZE }, emptySlot);
    }
    const arr = Array.from({ length: SQUAD_SIZE }, emptySlot);
    arr[FILL_ORDER[0]] = hostSlot(playerId, playerName, {
      card: agentCard || AGENTS[4]?.card || AGENTS[0].card,
      color: agentColor,
      colorRgb: agentColorRgb,
    });
    return arr;
  });

  const [approvalState, setApprovalState] = useState(() => {
    const my = loadMyTeam();
    return my?.approvalState || approvalStateFromTeamState(my?.state) || 'idle';
  });
  const [leaving, setLeaving] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const pendingTimers = useRef({});
  const isLeader = myTeam?.role === 'leader' && myTeam?.status === 'active';
  const teamLocked = approvalState === 'approved';
  const rejectionFeedback =
    approvalState === 'rejected'
      ? teamSnapshot?.feedback || myTeam?.feedback || ''
      : '';

  // Realtime: user + team + join requests via Firestore listeners (no HTTP poll)
  useEffect(() => {
    if (!playerId || String(playerId).startsWith('player:')) return undefined;

    const unsub = subscribeSquadLive(
      playerId,
      ({ me, myTeam: nextMy, team }) => {
        // Authoritative solo (kick / leave / delete) — clear even if we expected a squad
        const confirmedSolo = Boolean(me && !me.teamId && !nextMy);

        if (nextMy) saveMyTeam(nextMy);
        else if (!nextMy && loadMyTeam()?.status === 'pending' && !confirmedSolo) {
          /* keep local pending until listener confirms */
        } else if (confirmedSolo || !expectInSquad) {
          saveMyTeam(null);
        }

        if (nextMy) setMyTeam(nextMy);
        else if (confirmedSolo || !expectInSquad) setMyTeam(null);

        if (team) setTeamSnapshot(team);
        else if (confirmedSolo) setTeamSnapshot(null);

        if (nextMy) {
          setApprovalState(
            nextMy.approvalState || approvalStateFromTeamState(nextMy.state || team?.state)
          );
        } else if (team?.state) {
          setApprovalState(approvalStateFromTeamState(team.state));
        }

        if (nextMy?.status === 'active') {
          if (team) {
            setCreatedCode(team.code || nextMy.code || '');
            setCreatedName(team.name || nextMy.teamName || '');
            setSlots(slotsFromTeam(team, playerName));
          }
          setPhase((prev) => (prev === 'created' ? prev : 'roster'));
        } else if (nextMy?.status === 'pending') {
          setPhase('waiting');
          if (team?.name) setCreatedName(team.name);
          if (team?.code) setCreatedCode(team.code);
        } else if (confirmedSolo || (!nextMy && !expectInSquad)) {
          setPhase((prev) => {
            if (prev === 'create' || prev === 'join' || prev === 'created') return prev;
            return resolvePhase(initialIntent, null, false);
          });
        }
      },
      (err) => {
        console.warn('[squad-live]', err?.message || err);
      }
    );

    return unsub;
  }, [playerId, playerName, agentMeta, initialIntent, expectInSquad]);

  useEffect(() => {
    if (expectInSquad) return;
    if (initialIntent === 'create' || initialIntent === 'join') {
      const existing = loadMyTeam();
      if (!existing) setPhase(initialIntent === 'join' ? 'join' : 'create');
    }
  }, [initialIntent, expectInSquad]);

  useEffect(() => {
    return () => {
      Object.values(pendingTimers.current).forEach(clearTimeout);
    };
  }, []);

  const filledCount = slots.filter((s) => s.status === 'filled').length;
  const squadFull = filledCount === SQUAD_SIZE;
  const canAskApproval =
    !REGISTRATION_CLOSED &&
    isLeader &&
    squadFull &&
    (approvalState === 'idle' || approvalState === 'rejected');

  const pendingRequests = teamSnapshot?.pending || [];
  const titleName = myTeam?.teamName || createdName || 'Competitive';

  async function handleCreateTeam(e) {
    e.preventDefault();
    setFormError('');
    const name = teamNameInput.trim();
    if (name.length < 2) {
      setFormError('Enter a team name (at least 2 characters).');
      return;
    }
    if (name.length > 24) {
      setFormError('Team name must be 24 characters or fewer.');
      return;
    }
    try {
      const { team, myTeam: next } = await createTeam({ name, playerId, playerName });
      setMyTeam(next);
      setTeamSnapshot(team);
      setCreatedCode(team.code);
      setCreatedName(team.name);
      setSlots(slotsFromTeam(team, playerName));
      setPhase('created');
    } catch (error) {
      setFormError(error.message || 'Could not create team.');
    }
  }

  function handleContinueToRoster() {
    setPhase('roster');
  }

  async function handleSaveTeamName() {
    const name = teamNameDraft.trim();
    if (name.length < 2) {
      setTeamNameError('Team name must be at least 2 characters.');
      return;
    }
    if (name.length > 24) {
      setTeamNameError('Team name must be 24 characters or fewer.');
      return;
    }
    const teamId = myTeam?.teamId;
    if (!teamId) return;
    try {
      const { team, myTeam: next } = await updateTeamName(teamId, name);
      if (next) setMyTeam(next);
      setCreatedName(team.name);
      setTeamSnapshot((prev) => (prev ? { ...prev, name: team.name } : prev));
      setEditingTeamName(false);
      setTeamNameError('');
    } catch (error) {
      setTeamNameError(error.message || 'Could not update team name.');
    }
  }

  async function handleJoinRequest(e) {
    e.preventDefault();
    setFormError('');
    const result = await requestJoinTeam({
      code: joinCodeInput,
      playerId,
      playerName,
    });
    if (!result.ok) {
      setFormError(result.error);
      return;
    }
    setMyTeam(result.myTeam);
    setTeamSnapshot(result.team);
    setCreatedName(result.team.name);
    if (result.alreadyMember || result.myTeam.status === 'active') {
      setSlots(slotsFromTeam(result.team, playerName));
      setPhase('roster');
      return;
    }
    setPhase('waiting');
  }

  async function handleCancelWait() {
    await cancelJoinRequest(playerId);
    setMyTeam(null);
    setTeamSnapshot(null);
    setJoinCodeInput('');
    setPhase('join');
  }

  async function handleApproveRequest(requestId) {
    if (!myTeam?.code) return;
    const prevPending = teamSnapshot?.pending || [];
    setTeamSnapshot((prev) =>
      prev
        ? { ...prev, pending: (prev.pending || []).filter((r) => r.id !== requestId) }
        : prev
    );
    const result = await approveJoinRequest(myTeam.code, requestId);
    if (!result.ok) {
      setTeamSnapshot((prev) => (prev ? { ...prev, pending: prevPending } : prev));
      setFormError(result.error || 'Could not accept request.');
    }
  }

  async function handleRejectRequest(requestId) {
    if (!myTeam?.code) return;
    const prevPending = teamSnapshot?.pending || [];
    setTeamSnapshot((prev) =>
      prev
        ? { ...prev, pending: (prev.pending || []).filter((r) => r.id !== requestId) }
        : prev
    );
    const result = await rejectJoinRequest(myTeam.code, requestId);
    if (!result.ok) {
      setTeamSnapshot((prev) => (prev ? { ...prev, pending: prevPending } : prev));
      setFormError(result.error || 'Could not reject request.');
    }
  }

  async function handleRemove(idx) {
    if (!isLeader || teamLocked) return;
    const slot = slots[idx];
    if (!slot || slot.status !== 'filled' || slot.isHost) return;
    const memberEmail = slot.player?.id;
    const teamId = myTeam?.teamId || teamSnapshot?.id;
    if (!memberEmail || !teamId) return;

    if (pendingTimers.current[idx]) {
      clearTimeout(pendingTimers.current[idx]);
      delete pendingTimers.current[idx];
    }

    const prevSlots = slots;
    setSlots((prev) => prev.map((s, i) => (i === idx ? emptySlot() : s)));
    const result = await kickMember(teamId, memberEmail);
    if (!result.ok) {
      setSlots(prevSlots);
      setFormError(result.error || 'Could not remove member.');
    }
  }

  async function handleAskApproval() {
    if (!canAskApproval) return;
    const result = await submitTeamForApproval();
    if (!result.ok) {
      setFormError(result.error || 'Could not submit for approval.');
      return;
    }
    if (result.myTeam) saveMyTeam(result.myTeam);
    setApprovalState('waiting');
    if (result.team) setTeamSnapshot(result.team);
  }

  function requestLeaveTeam() {
    if (!isLeader || leaving || teamLocked) return;
    setLeaveConfirmOpen(true);
  }

  async function confirmLeaveTeam() {
    if (!isLeader || leaving || teamLocked) return;
    const teamId = myTeam?.teamId || teamSnapshot?.id;
    if (!teamId) {
      setLeaveConfirmOpen(false);
      return;
    }

    setLeaving(true);
    setFormError('');
    const result = await leaveTeam(teamId);
    setLeaving(false);
    if (!result.ok) {
      setLeaveConfirmOpen(false);
      setFormError(result.error || 'Could not leave team.');
      return;
    }

    setLeaveConfirmOpen(false);

    const cached = readCachedProfile();
    if (cached) {
      cacheProfile({
        ...cached,
        name: cached.fullName || cached.name,
        role: 'INDIVIDUAL',
        teamId: null,
      });
    }
    onLeftSquad();

    setMyTeam(null);
    setTeamSnapshot(null);
    setCreatedCode('');
    setCreatedName('');
    setApprovalState('idle');
    setSlots(Array.from({ length: SQUAD_SIZE }, emptySlot));
    setPhase('create');
  }

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(createdCode || myTeam?.code || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  const shellClass = `cq-shell ${isNested ? 'cq-nested' : ''}`;

  /* ---------- CREATE TEAM ---------- */
  if (phase === 'create') {
    return (
      <div className={shellClass}>
        <div className="cq-bg" />
        <div className="cq-bg-grid" />
        <header className="cq-topbar">
          {!isNested && (
            <button type="button" className="cq-back" onClick={onBack}>
              <BackIcon />
              <span>Menu</span>
            </button>
          )}
          <div className="cq-title-block">
            <span className="eyebrow">// Team Protocol</span>
            <h1>Create Team</h1>
          </div>
          <div className="cq-party-count">
            <span className="label">Slots</span>
            <span className="value">0/{SQUAD_SIZE}</span>
          </div>
        </header>

        <main className="cq-gate">
          <form className="cq-gate-panel" onSubmit={handleCreateTeam}>
            <span className="cq-gate-eyebrow">// Establish Command</span>
            <h2>Name Your Team</h2>
            <p className="cq-gate-copy">
              Create a squad identity. You become Team Lead with full roster control.
            </p>
            <label className="cq-gate-field">
              <span>Team Name</span>
              <input
                value={teamNameInput}
                onChange={(e) => setTeamNameInput(e.target.value)}
                placeholder="e.g. NIGHT OPERATORS"
                maxLength={24}
                autoFocus
              />
            </label>
            {formError && <div className="cq-gate-error">{formError}</div>}
            <button type="submit" className="cq-gate-btn cq-gate-btn--primary">
              <ShieldIcon />
              Create Team
            </button>
            <button
              type="button"
              className="cq-gate-btn cq-gate-btn--ghost"
              onClick={() => {
                setFormError('');
                setPhase('join');
              }}
            >
              Have a code? Join instead
            </button>
          </form>
        </main>
      </div>
    );
  }

  /* ---------- TEAM CREATED SUCCESS ---------- */
  if (phase === 'created') {
    return (
      <div className={shellClass}>
        <div className="cq-bg" />
        <div className="cq-bg-grid" />
        <header className="cq-topbar">
          <div className="cq-title-block">
            <span className="eyebrow">// Team Online</span>
            <h1>{createdName}</h1>
          </div>
          <div className="cq-party-count">
            <span className="label">Squad</span>
            <span className="value">1/{SQUAD_SIZE}</span>
          </div>
        </header>

        <main className="cq-gate">
          <div className="cq-gate-panel cq-gate-panel--success">
            <span className="cq-gate-eyebrow">// Protocol Complete</span>
            <h2>Team Created Successfully</h2>
            <p className="cq-gate-copy">
              Save this team code and share it with teammates so they can request to join.
            </p>
            <div className="cq-code-block">
              <span className="cq-code-label">Team Code</span>
              <span className="cq-code-value">{createdCode}</span>
              <button type="button" className="cq-code-copy" onClick={handleCopyCode}>
                <CopyIcon />
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="cq-gate-note">
              Note: Keep this code private to your squad. Teammates will wait for your approval after
              requesting to join.
            </p>
            <button type="button" className="cq-gate-btn cq-gate-btn--primary" onClick={handleContinueToRoster}>
              Enter Squad Builder
            </button>
          </div>
        </main>
      </div>
    );
  }

  /* ---------- JOIN TEAM ---------- */
  if (phase === 'join') {
    return (
      <div className={shellClass}>
        <div className="cq-bg" />
        <div className="cq-bg-grid" />
        <header className="cq-topbar">
          {!isNested && (
            <button type="button" className="cq-back" onClick={onBack}>
              <BackIcon />
              <span>Menu</span>
            </button>
          )}
          <div className="cq-title-block">
            <span className="eyebrow">// Team Protocol</span>
            <h1>Join Team</h1>
          </div>
          <div className="cq-party-count">
            <span className="label">Access</span>
            <span className="value">Member</span>
          </div>
        </header>

        <main className="cq-gate">
          <form className="cq-gate-panel" onSubmit={handleJoinRequest}>
            <span className="cq-gate-eyebrow">// Request Entry</span>
            <h2>Enter Team Code</h2>
            <p className="cq-gate-copy">
              Enter any team code to join. Until the backend is connected, codes are accepted locally
              and you enter as a member.
            </p>
            <label className="cq-gate-field">
              <span>Team Code</span>
              <input
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="SIH-XXXXXX"
                maxLength={12}
                autoFocus
              />
            </label>
            {formError && <div className="cq-gate-error">{formError}</div>}
            <button type="submit" className="cq-gate-btn cq-gate-btn--primary">
              <HourglassIcon />
              Request to Join
            </button>
            <button
              type="button"
              className="cq-gate-btn cq-gate-btn--ghost"
              onClick={() => {
                setFormError('');
                setPhase('create');
              }}
            >
              Need a team? Create one
            </button>
          </form>
        </main>
      </div>
    );
  }

  /* ---------- WAITING FOR LEADER APPROVAL ---------- */
  if (phase === 'waiting') {
    
    return (
      <div className={shellClass}>
        <div className="cq-bg" />
        <div className="cq-bg-grid" />
        <header className="cq-topbar">
          <div className="cq-title-block">
            <span className="eyebrow">// Join Request</span>
            <h1>{myTeam?.teamName || 'Team'}</h1>
          </div>
          <div className="cq-party-count">
            <span className="label">Status</span>
            <span className="value">Pending</span>
          </div>
        </header>

        <div className="cq-queue-overlay cq-queue-overlay--inline">
          <div className="cq-queue-panel">
            <span className="eyebrow">// Awaiting Clearance</span>
            <div className="cq-radar" aria-hidden="true">
              <span className="ring" />
              <span className="ring r2" />
              <span className="ring r3" />
              <span className="core">
                <HourglassIcon />
              </span>
            </div>
            <div className="cq-queue-status">
              Waiting for Team Lead Approval
              <span className="dots">
                <i>.</i>
                <i>.</i>
                <i>.</i>
              </span>
            </div>
            <p className="cq-gate-copy cq-gate-copy--center">
              Your request was sent. The team leader must accept before you can view the roster.
            </p>
            <button type="button" className="cq-cancel-btn" onClick={handleCancelWait}>
              Cancel Request
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ---------- ROSTER (leader full access / member view-only) ---------- */
  return (
    <div className={shellClass}>
      <div className="cq-bg" />
      <div className="cq-bg-grid" />
      <div className="cq-scan" />

      <header className="cq-topbar">
        <div className="cq-topbar-left">
          {!isNested && (
            <button type="button" className="cq-back" onClick={onBack}>
              <BackIcon />
              <span>Menu</span>
            </button>
          )}
          <div className="cq-party-count">
            <span className="label">Squad</span>
            <span className="value">
              {filledCount}/{SQUAD_SIZE}
            </span>
          </div>
        </div>

        <div className="cq-title-block">
          <span className="eyebrow">{isLeader ? '// Squad Builder' : '// Team Roster'}</span>
          {isLeader && !teamLocked && editingTeamName ? (
            <div className="cq-title-edit">
              <input
                className="cq-title-edit__input"
                value={teamNameDraft}
                onChange={(e) => setTeamNameDraft(e.target.value)}
                maxLength={24}
                autoFocus
              />
              <div className="cq-title-edit__actions">
                <button
                  type="button"
                  className="cq-title-edit__btn cq-title-edit__btn--save hoverable"
                  onClick={handleSaveTeamName}
                  aria-label="Save team name"
                >
                  <CheckIcon />
                </button>
                <button
                  type="button"
                  className="cq-title-edit__btn hoverable"
                  onClick={() => {
                    setEditingTeamName(false);
                    setTeamNameDraft(titleName);
                    setTeamNameError('');
                  }}
                  aria-label="Cancel edit"
                >
                  <XIcon />
                </button>
              </div>
            </div>
          ) : (
            <div className="cq-title-row">
              <h1>{titleName}</h1>
              {isLeader && !teamLocked && (
                <button
                  type="button"
                  className="cq-title-edit-btn hoverable"
                  onClick={() => {
                    setTeamNameDraft(titleName);
                    setEditingTeamName(true);
                    setTeamNameError('');
                  }}
                  aria-label="Edit team name"
                  title="Edit team name"
                >
                  <PencilIcon />
                </button>
              )}
            </div>
          )}
          {teamNameError && <span className="cq-title-edit__error">{teamNameError}</span>}
        </div>

        <div className="cq-topbar-right">
          {isLeader && (createdCode || myTeam?.code) && (
            <div className="cq-team-code-chip">
              <span className="cq-team-code-chip__label">Code</span>
              <span className="cq-team-code-chip__value">{createdCode || myTeam?.code}</span>
              <button type="button" className="cq-team-code-chip__copy" onClick={handleCopyCode}>
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="cq-body">
        <section className="cq-roster" aria-label="Team assembly">
          {slots.map((slot, idx) => {
            const tier = SLOT_TIER[idx];
            return (
              <div
                key={idx}
                className={`cq-slot cq-slot--${tier} cq-slot--${slot.status}${slot.isHost ? ' is-host' : ''}`}
              >
                {slot.status === 'empty' && (
                  <div className="cq-slot-empty">
                    <span className="plus">+</span>
                    <span className="label">{isLeader ? 'Open' : 'Empty'}</span>
                  </div>
                )}

                {slot.status === 'pending' && (
                  <div className="cq-slot-pending">
                    <span className="cq-spinner" />
                    <span className="name">{slot.player.name}</span>
                    <span className="label">Joining…</span>
                  </div>
                )}

                {slot.status === 'filled' && (
                  <div className="cq-slot-filled">
                    {isLeader && !teamLocked && !slot.isHost && (
                      <button
                        type="button"
                        className="cq-slot-remove"
                        onClick={() => handleRemove(idx)}
                        aria-label={`Remove ${slot.player.name}`}
                      >
                        <CloseIcon />
                      </button>
                    )}
                    <PlayerCard
                      className={`player-card--roster player-card--${tier}`}
                      playerName={slot.player.name}
                      color={slot.player.color || agentMeta.color}
                      colorRgb={slot.player.colorRgb || agentMeta.colorRgb}
                      cardSrc={slot.player.card || agentMeta.card}
                      tagline={slot.isHost ? 'Team Lead' : slot.player.role || 'Operative'}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </section>

        {isLeader
          ? !squadFull &&
            !teamLocked && (
              <section className="cq-search">
                <div className="cq-search-head cq-search-head--label">
                  <span className="cq-suggestions-label">// Available Operatives</span>
                </div>
                <div className="cq-search-results">
                  {pendingRequests.length === 0 && (
                    <div className="cq-search-empty">
                      No join requests yet. Share your team code — requesters appear here live.
                    </div>
                  )}
                  {pendingRequests.map((p) => (
                    <div className="cq-search-row" key={p.id}>
                      <span className="cq-avatar sm">{initialsOf(p.name)}</span>
                      <span className="info">
                        <span className="name">{p.name}</span>
                        <span className="tag">{p.email || 'Awaiting your approval'}</span>
                      </span>
                      <div className="cq-row-actions">
                        <button
                          type="button"
                          className="cq-reject-btn"
                          onClick={() => handleRejectRequest(p.id)}
                          aria-label={`Reject ${p.name}`}
                          title="Reject"
                        >
                          <XIcon />
                          <span>Reject</span>
                        </button>
                        <button
                          type="button"
                          className="cq-accept-btn"
                          onClick={() => handleApproveRequest(p.id)}
                          aria-label={`Accept ${p.name}`}
                          title="Accept"
                        >
                          <CheckIcon />
                          <span>Accept</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )
          : !squadFull && (
              <section className="cq-search cq-search--member">
                <div className="cq-member-panel">
                  <span className="cq-gate-eyebrow">// Restricted Access</span>
                  <h2>Team Members Only</h2>
                  <p className="cq-gate-copy">
                    You can view who is in the team. Roster control, invites, and approval stay with
                    the Team Lead.
                  </p>
                </div>
              </section>
            )}
      </main>

      {isLeader && (
        <footer className="cq-actionbar">
          <div className="cq-actionbar-left">
            {!teamLocked && (
              <button
                type="button"
                className="cq-leave-btn"
                onClick={requestLeaveTeam}
                disabled={leaving}
                title="Leave team and disband squad"
                aria-label="Leave team"
              >
                <LeaveTeamIcon />
                <span>{leaving ? '…' : 'Leave Team'}</span>
              </button>
            )}
            <div className="cq-dots">
              {slots.map((slot, idx) => (
                <span key={idx} className={`dot dot--${slot.status}`} />
              ))}
            </div>
          </div>

          {squadFull && (canAskApproval || approvalState === 'waiting' || approvalState === 'approved') && (
            <div className="cq-actionbar-right">
              {approvalState === 'rejected' && rejectionFeedback ? (
                <div className="cq-reject-feedback" title={rejectionFeedback}>
                  <span className="cq-reject-feedback__label">Rejection feedback</span>
                  <p>{rejectionFeedback}</p>
                </div>
              ) : null}
              <button
                type="button"
                className={`cq-find-btn${
                  approvalState === 'approved'
                    ? ' is-approved'
                    : approvalState === 'waiting'
                      ? ' is-waiting'
                      : canAskApproval
                        ? ' is-ready'
                        : ''
                }`}
                onClick={handleAskApproval}
                disabled={!canAskApproval}
              >
                {approvalState === 'waiting' ? (
                  <>
                    <span className="cq-btn-icon">
                      <HourglassIcon />
                    </span>
                    Waiting for Approval
                  </>
                ) : approvalState === 'approved' ? (
                  <>
                    <span className="cq-btn-icon">
                      <CheckIcon />
                    </span>
                    Approved
                  </>
                ) : (
                  'Ask for Approval'
                )}
              </button>
            </div>
          )}
        </footer>
      )}

      {isLeader && leaveConfirmOpen && (
        <div className="cq-queue-overlay" role="dialog" aria-modal="true" aria-labelledby="cq-leave-confirm-title">
          <div className="cq-gate-panel">
            <span className="cq-gate-eyebrow">// Warning</span>
            <h2 id="cq-leave-confirm-title">Leave Team?</h2>
            <p className="cq-gate-copy">
              Leaving will permanently delete this team and its team code. Every member
              (including you) will become a lone wolf again. This cannot be undone.
            </p>
            <button
              type="button"
              className="cq-gate-btn cq-gate-btn--ghost"
              onClick={() => setLeaveConfirmOpen(false)}
              disabled={leaving}
            >
              Cancel
            </button>
            <button
              type="button"
              className="cq-gate-btn cq-gate-btn--primary"
              onClick={confirmLeaveTeam}
              disabled={leaving}
            >
              {leaving ? 'Leaving…' : 'Confirm Leave'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
