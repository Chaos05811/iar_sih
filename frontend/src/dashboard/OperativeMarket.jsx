import React, { useState, useRef, useEffect, useMemo } from 'react';
import './operativemarket.css';
import { api } from '../lib/api';
import { readCachedProfile } from '../lib/authSession';
import { subscribeOpenworldUpdate } from '../lib/liveTeam';
import { AGENTS } from '../agent-select/agents';

const FILTERS = [
  { id: 'lone_wolf', label: 'Lone Wolf', test: (e) => e.kind === 'solo' },
  { id: 'vacant_squads', label: 'Vacant Squads', test: (e) => e.kind === 'squad' && e.open },
  { id: 'female_lone_wolf', label: 'Female Lone Wolf', test: (e) => e.kind === 'solo' && e.gender === 'female' },
];

/** Module cache — paint instantly on remount */
let lastOpenworld = { solos: null, squads: null };

const ALLOWED_SEMS = new Set([1, 3, 5, 7]);

function formatSem(sem) {
  const n = Number(sem);
  if (!Number.isFinite(n) || !ALLOWED_SEMS.has(n)) return '';
  return `Sem ${n}`;
}

function normalizeGender(gender) {
  const g = String(gender || '').trim().toLowerCase();
  if (g.startsWith('f')) return 'female';
  if (g.startsWith('m')) return 'male';
  return g || 'unknown';
}

function agentArtFromIndex(i) {
  const agent = AGENTS[Math.abs(Number(i) || 0) % AGENTS.length];
  return { card: agent.card, color: agent.color };
}

/** Resolve player-card art; fall back so every open-world entry has an image. */
function agentArtFromId(agentCardId, fallbackIndex = 0) {
  if (agentCardId != null && agentCardId !== '') {
    const id = Number(agentCardId);
    if (Number.isFinite(id)) {
      const agent = AGENTS.find((a) => a.id === id);
      if (agent) return { card: agent.card, color: agent.color };
    }
  }
  return agentArtFromIndex(fallbackIndex);
}

function mapIndividual(user, index, selfEmail) {
  const email = String(user.email || user.id || '').toLowerCase();
  if (selfEmail && email === selfEmail) return null;
  const branch = user.branch || user.dept || 'IAR';
  const sem = formatSem(user.sem);
  const art = agentArtFromId(user.agentCardId, index);
  return {
    id: email || `solo-${index}`,
    name: user.name || email || 'Operative',
    subtitle: email,
    role: [branch, sem].filter(Boolean).join(' · ') || 'Operative',
    kind: 'solo',
    gender: normalizeGender(user.gender),
    cardSrc: art.card,
    accent: art.color,
  };
}

function mapVacantTeam(team, index) {
  const max = team.maxSize || 6;
  const count = team.memberCount ?? team.members?.length ?? 0;
  const openSlots = Math.max(0, max - count);
  if (openSlots <= 0) return null;

  const leader = team.leader || {};
  const branch = leader.branch || leader.dept || 'IAR';
  const sem = formatSem(leader.sem);
  const art = agentArtFromId(leader.agentCardId, index);
  const memberNames = (team.members || [])
    .map((member) => member.name || member.email)
    .filter(Boolean);

  return {
    id: team.id || `squad-${index}`,
    name: leader.name || leader.email || 'Team Lead',
    subtitle: leader.email || '',
    role: [branch, sem].filter(Boolean).join(' · ') || 'Team Lead',
    teamName: team.name || 'Squad',
    teamCode: team.teamCode || '',
    memberCount: count,
    maxSize: max,
    memberNames,
    open: true,
    kind: 'squad',
    cardSrc: art.card,
    accent: art.color,
  };
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M20 20l-4.8-4.8" />
    </svg>
  );
}

function FilterIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 5h16l-6.2 7.2V19l-3.6 2v-8.8L4 5Z" />
    </svg>
  );
}

/**
 * Open-world directory — live INDIVIDUAL users (+ vacant squads), styled to
 * match the Competitive squad-builder screen.
 */
export default function OperativeMarket() {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [expandedSquadId, setExpandedSquadId] = useState(null);

  const filterRef = useRef(null);
  const selfEmail = useMemo(() => {
    const profile = readCachedProfile();
    return String(profile?.email || '').toLowerCase();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const cachedSolos = lastOpenworld.solos;
    const cachedSquads = lastOpenworld.squads;
    if (cachedSolos || cachedSquads) {
      setEntries([...(cachedSolos || []), ...(cachedSquads || [])]);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError('');

    async function loadDirectory({ quiet } = {}) {
      try {
        const individualsPromise = api.getOpenworld().then((individuals) => {
          if (cancelled) return;
          const solos = (individuals || [])
            .map((u, i) => mapIndividual(u, i, selfEmail))
            .filter(Boolean);
          lastOpenworld.solos = solos;
          setEntries((prev) => {
            const squads = prev.filter((e) => e.kind === 'squad');
            return [...solos, ...squads];
          });
          if (!quiet) setLoading(false);
        });

        const teamsPromise = api.getTeams({ hasVacancy: true }).catch(() => []).then((teams) => {
          if (cancelled) return;
          const squads = (teams || [])
            .map((t, i) => mapVacantTeam(t, i))
            .filter(Boolean);
          lastOpenworld.squads = squads;
          setEntries((prev) => {
            const solos = prev.filter((e) => e.kind === 'solo');
            return [...solos, ...squads];
          });
        });

        await Promise.all([individualsPromise, teamsPromise]);
      } catch (err) {
        if (!cancelled && !lastOpenworld.solos && !lastOpenworld.squads) {
          setError(err?.message || 'Could not load open world.');
          setEntries([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadDirectory();

    const unsub = subscribeOpenworldUpdate(() => {
      if (!cancelled) loadDirectory({ quiet: true });
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [selfEmail]);

  useEffect(() => {
    function handleClickOutside(e) {
      if (filterRef.current && !filterRef.current.contains(e.target)) {
        setFilterOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function handleSelectFilter(filterId) {
    setActiveFilter((prev) => (prev === filterId ? null : filterId));
    setFilterOpen(false);
  }

  function handleClearFilter() {
    setActiveFilter(null);
    setFilterOpen(false);
  }

  function toggleSquadCard(entryId) {
    setExpandedSquadId((prev) => (prev === entryId ? null : entryId));
  }

  const activeFilterDef = FILTERS.find((f) => f.id === activeFilter) || null;

  const filtered = entries.filter((e) => {
    if (activeFilterDef && !activeFilterDef.test(e)) return false;
    if (query.trim() === '') return true;
    const q = query.toLowerCase();
    return (
      e.name.toLowerCase().includes(q) ||
      e.role.toLowerCase().includes(q) ||
      String(e.subtitle || '')
        .toLowerCase()
        .includes(q) ||
      String(e.teamName || '')
        .toLowerCase()
        .includes(q)
    );
  });

  return (
    <div className="om-shell">
      <div className="om-bg" />
      <div className="om-bg-grid" />
      <div className="om-scan" />

      {/* ---------------- Top bar ---------------- */}
      <header className="om-topbar">
        <div className="om-title-block">
          <span className="eyebrow">// Open World</span>
          <h1>Operative Market</h1>
        </div>
      </header>

      {/* ---------------- Toolbar ---------------- */}
      <div className="om-toolbar">
        <div className="om-search">
          <SearchIcon />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search operatives or squads by name / role…"
          />
        </div>

        <div className="om-filter-wrap" ref={filterRef}>
          <button
            type="button"
            className={`om-filter-btn${activeFilterDef ? ' is-active' : ''}`}
            onClick={() => setFilterOpen((o) => !o)}
          >
            <FilterIcon />
            <span>{activeFilterDef ? activeFilterDef.label : 'Filter'}</span>
            {activeFilterDef && <span className="om-filter-count">1</span>}
          </button>

          {filterOpen && (
            <div className="om-filter-panel">
              <div className="om-filter-panel-head">// Filter By</div>
              <div className="om-filter-options">
                {FILTERS.map((f) => (
                  <button
                    type="button"
                    key={f.id}
                    className={`om-filter-option${activeFilter === f.id ? ' is-selected' : ''}`}
                    onClick={() => handleSelectFilter(f.id)}
                  >
                    {f.label}
                    <span className="dot" />
                  </button>
                ))}
              </div>
              {activeFilter && (
                <button type="button" className="om-filter-clear" onClick={handleClearFilter}>
                  Clear Filter
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ---------------- Card grid ---------------- */}
      <main className="om-grid">
        {loading && <div className="om-empty">Loading operatives…</div>}
        {!loading && error && <div className="om-empty">{error}</div>}

        {!loading &&
          !error &&
          filtered.map((entry) => {
            const isSquad = entry.kind === 'squad';
            const isExpanded = isSquad && expandedSquadId === entry.id;
            const cardClass = [
              'om-card',
              entry.cardSrc ? 'has-art' : '',
              isSquad ? 'om-card--squad' : '',
              isExpanded ? 'is-expanded' : '',
            ]
              .filter(Boolean)
              .join(' ');

            const cardArt = entry.cardSrc ? (
              <img className="om-card-art" src={entry.cardSrc} alt="" draggable={false} />
            ) : null;

            const cardInfo = (
              <div className="om-card-info">
                {isSquad && (
                  <span className="om-team-tag">
                    <span className="om-tag-label">Team</span>
                    <span className="om-tag-value">{entry.teamName}</span>
                  </span>
                )}
                <span className="name">
                  {isSquad ? (
                    <>
                      <span className="om-tag-label">Lead</span>
                      <span className="om-tag-value">{entry.name}</span>
                    </>
                  ) : (
                    entry.name
                  )}
                </span>
                <span className="subtitle">{entry.subtitle}</span>
                <span className="role">{entry.role}</span>
                {isSquad && (
                  <span className="om-squad-meta">
                    {entry.memberCount}/{entry.maxSize} · Tap to {isExpanded ? 'collapse' : 'view roster'}
                  </span>
                )}
              </div>
            );

            if (isSquad) {
              return (
                <article
                  className={cardClass}
                  key={entry.id}
                  style={entry.accent ? { '--om-card-accent': entry.accent } : undefined}
                >
                  <button
                    type="button"
                    className="om-card-toggle hoverable"
                    onClick={() => toggleSquadCard(entry.id)}
                    aria-expanded={isExpanded}
                  >
                    {cardArt}
                    {cardInfo}
                  </button>
                  {isExpanded && (
                    <ul className="om-card-members">
                      {entry.memberNames.map((memberName, idx) => (
                        <li key={`${entry.id}-member-${idx}`}>{memberName}</li>
                      ))}
                    </ul>
                  )}
                </article>
              );
            }

            return (
              <article
                className={cardClass}
                key={entry.id}
                style={entry.accent ? { '--om-card-accent': entry.accent } : undefined}
              >
                {cardArt}
                {cardInfo}
              </article>
            );
          })}

        {!loading && !error && filtered.length === 0 && (
          <div className="om-empty">No operatives or squads match your search.</div>
        )}
      </main>
    </div>
  );
}
