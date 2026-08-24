import React, { useCallback, useEffect, useMemo, useState } from 'react';
import './competitive.css';
import './ranked.css';
import PlayerCard from '../shared/PlayerCard';
import { AGENTS } from '../agent-select/agents';
import { api } from '../lib/api';
import RankedFireworks from './RankedFireworks';

const SQUAD_SIZE = 6;
const FILL_ORDER = [2, 3, 1, 4, 0, 5];
const SLOT_TIER = ['sm', 'md', 'lg', 'lg', 'md', 'sm'];
const QUALIFIED_MIN_SCORE = 63;

const PODIUM_SLOTS = Array.from({ length: SQUAD_SIZE }, () => ({ status: 'empty' }));

/** Module cache for qualified approved teams */
let lastRankedTeams = null;

function agentLookForIndex(i) {
  const a = AGENTS[i % AGENTS.length];
  return { card: a.card, color: a.color, colorRgb: a.colorRgb };
}

function agentLookForId(agentCardId, i) {
  const id = Number(agentCardId);
  const agent = AGENTS.find((a) => a.id === id);
  if (agent) {
    return { card: agent.card, color: agent.color, colorRgb: agent.colorRgb };
  }
  return agentLookForIndex(i);
}

function formatScore(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '00';
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function mapApprovedTeam(apiTeam) {
  const leaderEmail = apiTeam.leader?.email;
  const score = apiTeam.score ?? 0;
  return {
    id: apiTeam.id,
    name: apiTeam.name,
    score,
    scoreLabel: apiTeam.scoreLabel || formatScore(score),
    isWinner: Boolean(apiTeam.isWinner),
    qualified: Boolean(apiTeam.qualified) || score >= QUALIFIED_MIN_SCORE,
    reviewedAt: apiTeam.reviewedAt || null,
    createdAt: apiTeam.createdAt || null,
    leaderId: leaderEmail,
    members: (apiTeam.members || []).map((member) => ({
      id: member.email,
      name: member.name,
      isLeader: member.email === leaderEmail,
      agentCardId: member.agentCardId,
    })),
    memberCount: apiTeam.memberCount ?? apiTeam.members?.length ?? 0,
    maxSize: apiTeam.maxSize || SQUAD_SIZE,
  };
}

function teamJoinedAt(team) {
  const raw = team.reviewedAt || team.createdAt;
  if (!raw) return 0;
  const t = new Date(raw).getTime();
  return Number.isFinite(t) ? t : 0;
}

function slotsFromTeam(team) {
  const arr = Array.from({ length: SQUAD_SIZE }, () => ({ status: 'empty' }));
  const members = [...(team?.members || [])];
  const leader = members.find((m) => m.isLeader) || members[0];
  const others = members.filter((m) => m && m !== leader);
  const ordered = leader ? [leader, ...others] : members;

  ordered.forEach((member, i) => {
    if (i >= FILL_ORDER.length) return;
    const idx = FILL_ORDER[i];
    const look = agentLookForId(member.agentCardId, i);
    arr[idx] = {
      status: 'filled',
      isHost: !!member.isLeader,
      player: {
        name: member.name || 'Operative',
        role: member.isLeader ? 'Team Lead' : 'Operative',
        card: look.card,
        color: look.color,
        colorRgb: look.colorRgb,
      },
    };
  });

  return arr;
}

function RosterGrid({ slots, emptyLabel = 'TBD', compact = false }) {
  const density = compact ? 'compact' : 'podium';
  return (
    <section
      className={`cq-roster rk-roster${compact ? ' rk-roster--compact' : ' rk-roster--podium'}`}
      aria-label="Squad roster"
    >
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
                <span className="label">{emptyLabel}</span>
              </div>
            )}

            {slot.status === 'filled' && (
              <div className="cq-slot-filled">
                <PlayerCard
                  className={`player-card--roster player-card--${tier}`}
                  playerName={slot.player.name}
                  color={slot.player.color}
                  colorRgb={slot.player.colorRgb}
                  cardSrc={slot.player.card}
                  tagline={slot.player.role}
                  density={density}
                />
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

function RankedTeamCard({ team, slots }) {
  return (
    <article className="rk-team-block">
      <div className="rk-team-head">
        <div>
          <span className="rk-team-eyebrow">// Squad</span>
          <h3>{team.name}</h3>
        </div>
        <span className="rk-team-score" aria-label={`Score ${team.scoreLabel}`}>
          {team.scoreLabel}
        </span>
      </div>
      <RosterGrid slots={slots} emptyLabel="Empty" compact />
    </article>
  );
}

/**
 * Ranked board — blank podium slots until final evaluation, then approved
 * full squads listed below with scores (highest first). Cutoff is 63.
 */
export default function RankedPage() {
  const [teams, setTeams] = useState(() => lastRankedTeams || []);
  const [loading, setLoading] = useState(!lastRankedTeams);
  const [error, setError] = useState('');
  const [resultsDeclared, setResultsDeclared] = useState(false);
  const [showFireworks, setShowFireworks] = useState(false);

  const hideFireworks = useCallback(() => setShowFireworks(false), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!lastRankedTeams) setLoading(true);
      setError('');
      try {
        const [approved, settings] = await Promise.all([
          api.getTeams({ state: 'APPROVED' }),
          api.getAppSettings().catch(() => ({ resultsDeclared: false })),
        ]);
        if (cancelled) return;
        setResultsDeclared(Boolean(settings?.resultsDeclared));
        if (settings?.resultsDeclared) setShowFireworks(true);

        const mapped = (approved || []).map(mapApprovedTeam);
        const qualified = mapped
          .filter((team) => team.memberCount === SQUAD_SIZE)
          .sort((a, b) => {
            const scoreDiff = (b.score ?? 0) - (a.score ?? 0);
            if (scoreDiff !== 0) return scoreDiff;
            return teamJoinedAt(a) - teamJoinedAt(b) || a.name.localeCompare(b.name);
          });

        const winner = mapped.find((t) => t.isWinner);
        if (winner && !qualified.some((t) => t.id === winner.id)) {
          qualified.unshift(winner);
        }

        lastRankedTeams = qualified;
        setTeams(qualified);
      } catch (err) {
        if (!cancelled && !lastRankedTeams) {
          setError(err?.message || 'Could not load ranked teams.');
          setTeams([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const teamRosters = useMemo(
    () => teams.map((team) => ({ team, slots: slotsFromTeam(team) })),
    [teams]
  );
  const qualifiedRosters = useMemo(
    () =>
      resultsDeclared
        ? teamRosters.filter(({ team }) => (team.score ?? 0) >= QUALIFIED_MIN_SCORE)
        : teamRosters,
    [teamRosters, resultsDeclared]
  );
  const unqualifiedRosters = useMemo(
    () =>
      resultsDeclared
        ? teamRosters.filter(({ team }) => (team.score ?? 0) < QUALIFIED_MIN_SCORE)
        : [],
    [teamRosters, resultsDeclared]
  );

  const winnerTeam = useMemo(() => teams.find((t) => t.isWinner) || null, [teams]);
  const podiumSlots = useMemo(
    () => (winnerTeam ? slotsFromTeam(winnerTeam) : PODIUM_SLOTS),
    [winnerTeam]
  );

  return (
    <div className="rk-shell cq-shell">
      <div className="cq-bg" />
      <div className="cq-bg-grid" />
      <div className="cq-scan" />
      {showFireworks && <RankedFireworks onDone={hideFireworks} />}

      <main className="cq-body rk-body">
        <section className="rk-podium">
          <div className="rk-podium-bg" aria-hidden="true" />
          <div className="rk-podium-content">
            <div className="rk-section-head">
              <span className="rk-eyebrow">// Final Evaluation</span>
              <h2>Results Podium</h2>
              {winnerTeam ? (
                <>
                  <p className="rk-winner-name">{winnerTeam.name}</p>
                  <p>Declared winner of the sprint evaluation.</p>
                </>
              ) : (
                <p>Placements stay locked until the final evaluation is declared.</p>
              )}
            </div>
            <RosterGrid slots={podiumSlots} emptyLabel="TBD" />
          </div>
        </section>

        <section className="rk-teams">
          <div className="rk-section-head">
            <span className="rk-eyebrow">// Approved Squads</span>
            <h2>Approved Teams</h2>
            <p>
              Scores appear after results are declared. Teams scoring {QUALIFIED_MIN_SCORE} or above
              are qualified. Until then every squad shows 00.
            </p>
          </div>

          {loading && <div className="rk-empty">Loading qualified teams…</div>}
          {!loading && error && <div className="rk-empty">{error}</div>}
          {!loading && !error && teamRosters.length === 0 && (
            <div className="rk-empty">No approved full squads yet.</div>
          )}

          {!loading &&
            !error &&
            teamRosters.length > 0 && (
              <div className="rk-teams-grid">
                {qualifiedRosters.map(({ team, slots }) => (
                  <RankedTeamCard key={team.id} team={team} slots={slots} />
                ))}
                {resultsDeclared && unqualifiedRosters.length > 0 && (
                  <div className="rk-cutoff" role="note">
                    All the teams below are not qualified
                  </div>
                )}
                {unqualifiedRosters.map(({ team, slots }) => (
                  <RankedTeamCard key={team.id} team={team} slots={slots} />
                ))}
              </div>
            )}
        </section>
      </main>
    </div>
  );
}
