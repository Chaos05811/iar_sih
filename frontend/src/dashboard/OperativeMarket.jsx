import React, { useState, useRef, useEffect } from 'react';
import './operativemarket.css';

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

/**
 * Mock directory — mix of solo operatives looking for a squad and
 * already-formed squads with open seats. Swap for a real API response;
 * every card just needs { id, name, subtitle, role, tier, status, open,
 * kind, gender }. `kind` ('solo' | 'squad') and `gender` (solo only) drive
 * the filter panel.
 */
const MOCK_ENTRIES = [
  { id: 'u1', name: 'Aarav Mehta', subtitle: 'aarav#0421', role: 'Full-Stack Dev', tier: 'ultra', status: 'Looking for Team', open: true, kind: 'solo', gender: 'male' },
  { id: 'u2', name: 'Isha Kulkarni', subtitle: 'isha#1190', role: 'UI / UX Designer', tier: 'premium', status: 'Looking for Team', open: true, kind: 'solo', gender: 'female' },
  { id: 't1', name: 'Nova Circuit', subtitle: 'Registered Squad', role: 'Needs: ML, Backend', tier: 'deluxe', status: '4/6 Slots Open', open: true, kind: 'squad' },
  { id: 'u3', name: 'Rohan Deshmukh', subtitle: 'rohan#3387', role: 'ML / AI Engineer', tier: 'exclusive', status: 'Looking for Team', open: true, kind: 'solo', gender: 'male' },
  { id: 'u4', name: 'Simran Kaur', subtitle: 'simran#7765', role: 'Backend Dev', tier: 'select', status: 'Looking for Team', open: true, kind: 'solo', gender: 'female' },
  { id: 't2', name: 'Byte Runners', subtitle: 'Registered Squad', role: 'Needs: Frontend', tier: 'ultra', status: '5/6 Slots Open', open: true, kind: 'squad' },
  { id: 'u5', name: 'Vivaan Shah', subtitle: 'vivaan#2290', role: 'DevOps Engineer', tier: 'premium', status: 'Looking for Team', open: true, kind: 'solo', gender: 'male' },
  { id: 'u6', name: 'Ananya Rao', subtitle: 'ananya#5541', role: 'Data Scientist', tier: 'deluxe', status: 'Looking for Team', open: true, kind: 'solo', gender: 'female' },
  { id: 't3', name: 'Quantum Forge', subtitle: 'Registered Squad', role: 'Needs: UI/UX, Product', tier: 'select', status: '3/6 Slots Open', open: true, kind: 'squad' },
  { id: 'u7', name: 'Kabir Singh', subtitle: 'kabir#8802', role: 'Frontend Dev', tier: 'exclusive', status: 'Looking for Team', open: true, kind: 'solo', gender: 'male' },
  { id: 'u8', name: 'Meera Iyer', subtitle: 'meera#4413', role: 'Product Manager', tier: 'premium', status: 'Looking for Team', open: true, kind: 'solo', gender: 'female' },
  { id: 't4', name: 'Circuit Breakers', subtitle: 'Registered Squad', role: 'Needs: Data, DevOps', tier: 'ultra', status: '4/6 Slots Open', open: true, kind: 'squad' },
  { id: 'u9', name: 'Devika Nair', subtitle: 'devika#6620', role: 'Cloud Engineer', tier: 'select', status: 'Looking for Team', open: true, kind: 'solo', gender: 'female' },
  { id: 't5', name: 'Nightfall Devs', subtitle: 'Registered Squad', role: 'Needs: Full-Stack', tier: 'deluxe', status: '2/6 Slots Open', open: true, kind: 'squad' },
];

const FILTERS = [
  { id: 'lone_wolf', label: 'Lone Wolf', test: (e) => e.kind === 'solo' },
  { id: 'vacant_squads', label: 'Vacant Squads', test: (e) => e.kind === 'squad' && e.open },
  { id: 'female_lone_wolf', label: 'Female Lone Wolf', test: (e) => e.kind === 'solo' && e.gender === 'female' },
];

function initialsOf(name) {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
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
 * Open-world directory screen — every registered operative/squad shown as a
 * tiered card, styled to match the Competitive squad-builder screen, with a
 * "Send Request" button pinned to the top corner of each card and a filter
 * panel (Lone Wolf / Vacant Squads / Female Lone Wolf) in place of shuffle.
 */
export default function OperativeMarket() {
  const [entries] = useState(MOCK_ENTRIES);
  const [query, setQuery] = useState('');
  const [sentIds, setSentIds] = useState(() => new Set());
  const [activeFilter, setActiveFilter] = useState(null);
  const [filterOpen, setFilterOpen] = useState(false);

  const filterRef = useRef(null);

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
    return e.name.toLowerCase().includes(q) || e.role.toLowerCase().includes(q);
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
        {filtered.map((entry) => {
          const tier = TIERS[entry.tier];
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

        {filtered.length === 0 && (
          <div className="om-empty">No operatives or squads match your search.</div>
        )}
      </main>
    </div>
  );
}
