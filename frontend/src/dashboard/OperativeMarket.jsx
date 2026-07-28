import React, { useState, useRef, useEffect, useMemo } from 'react';
import './operativemarket.css';
import { api } from '../lib/api';
import { readCachedProfile } from '../lib/authSession';

/**
 * Card "tiers" purely drive the accent color on each card. Palette pulled
 * from the same navy / cyan / red family as the Competitive screen so both
 * screens read as one system.
 */
const TIERS = {
  select: { label: 'Select', color: '#6b8fae' },
  deluxe: { label: 'Deluxe', color: '#2fe0c9' },
  premium: { label: 'Premium', color: '#4f8cff' },
  exclusive: { label: 'Exclusive', color: '#ff6b6b' },
  ultra: { label: 'Ultra', color: '#ff3b54' },
};

const TIER_KEYS = Object.keys(TIERS);

const FILTERS = [
  { id: 'lone_wolf', label: 'Lone Wolf', test: (e) => e.kind === 'solo' },
  { id: 'vacant_squads', label: 'Vacant Squads', test: (e) => e.kind === 'squad' && e.open },
  { id: 'female_lone_wolf', label: 'Female Lone Wolf', test: (e) => e.kind === 'solo' && e.gender === 'female' },
];

function initialsOf(name) {
  return String(name || 'OP')
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function normalizeGender(gender) {
  const g = String(gender || '').trim().toLowerCase();
  if (g.startsWith('f')) return 'female';
  if (g.startsWith('m')) return 'male';
  return g || 'unknown';
}

function mapIndividual(user, index, selfEmail) {
  const email = String(user.email || user.id || '').toLowerCase();
  if (selfEmail && email === selfEmail) return null;
  const branch = user.branch || user.dept || 'IAR';
  const sem = user.sem != null ? `Sem ${user.sem}` : '';
  return {
    id: email || `solo-${index}`,
    name: user.name || email || 'Operative',
    subtitle: email,
    role: [branch, sem].filter(Boolean).join(' · ') || 'Operative',
    tier: TIER_KEYS[index % TIER_KEYS.length],
    status: 'Looking for Team',
    open: true,
    kind: 'solo',
    gender: normalizeGender(user.gender),
  };
}

function mapVacantTeam(team, index) {
  const max = team.maxSize || 6;
  const count = team.memberCount ?? team.members?.length ?? 0;
  const openSlots = Math.max(0, max - count);
  if (openSlots <= 0) return null;
  return {
    id: team.id || `squad-${index}`,
    name: team.name || 'Squad',
    subtitle: team.teamCode ? `Code ${team.teamCode}` : 'Registered Squad',
    role: `Lead: ${team.leader?.name || team.leader?.email || '—'}`,
    tier: TIER_KEYS[index % TIER_KEYS.length],
    status: `${count}/${max} Filled · ${openSlots} Open`,
    open: true,
    kind: 'squad',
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

function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 2 11 13" />
      <path d="M22 2 15 22 11 13 2 9 22 2Z" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 6 9 17l-5-5" />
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
  const [sentIds, setSentIds] = useState(() => new Set());
  const [activeFilter, setActiveFilter] = useState(null);
  const [filterOpen, setFilterOpen] = useState(false);

  const filterRef = useRef(null);
  const selfEmail = useMemo(() => {
    const profile = readCachedProfile();
    return String(profile?.email || '').toLowerCase();
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const [individuals, teams] = await Promise.all([
          api.getOpenworld(),
          api.getTeams({ hasVacancy: true }).catch(() => []),
        ]);
        if (cancelled) return;

        const solos = (individuals || [])
          .map((u, i) => mapIndividual(u, i, selfEmail))
          .filter(Boolean);
        const squads = (teams || [])
          .map((t, i) => mapVacantTeam(t, i))
          .filter(Boolean);

        setEntries([...solos, ...squads]);
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || 'Could not load open world.');
          setEntries([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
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

  function handleSendRequest(id) {
    setSentIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }

  function handleSelectFilter(filterId) {
    setActiveFilter((prev) => (prev === filterId ? null : filterId));
    setFilterOpen(false);
  }

  function handleClearFilter() {
    setActiveFilter(null);
    setFilterOpen(false);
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
            const tier = TIERS[entry.tier] || TIERS.select;
            const sent = sentIds.has(entry.id);
            return (
              <article
                className="om-card"
                key={entry.id}
                data-tier={entry.tier}
                style={{ '--tier-color': tier.color }}
              >
                <span className="om-card-tier">{tier.label}</span>

                <button
                  type="button"
                  className={`om-add-btn${sent ? ' is-sent' : ''}`}
                  onClick={() => handleSendRequest(entry.id)}
                  disabled={sent}
                >
                  {sent ? (
                    <>
                      <CheckIcon />
                      Sent
                    </>
                  ) : (
                    <>
                      <SendIcon />
                      Add
                    </>
                  )}
                </button>

                <div className="om-avatar-wrap">
                  <span className="om-avatar">{initialsOf(entry.name)}</span>
                </div>

                <div className="om-card-info">
                  <span className="name">{entry.name}</span>
                  <span className="subtitle">{entry.subtitle}</span>
                  <span className="role">{entry.role}</span>
                </div>

                <div className="om-card-footer">
                  <span className={`status-dot${entry.open ? ' is-open' : ''}`} />
                  <span className="status-text">{entry.status}</span>
                </div>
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
