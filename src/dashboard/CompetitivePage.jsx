import React, { useState, useRef, useEffect } from 'react';
import './competitive.css';

const SQUAD_SIZE = 6;

/**
 * Mock roster shown as suggestions. User can only Accept or Reject —
 * no manual search. Rejected players disappear from the list.
 */
const MOCK_PLAYERS = [
  { id: 'p1', name: 'Aarav Mehta',    tag: 'aarav#0421',  role: 'Full-Stack' },
  { id: 'p2', name: 'Isha Kulkarni',  tag: 'isha#1190',   role: 'UI / UX'    },
  { id: 'p3', name: 'Rohan Deshmukh', tag: 'rohan#3387',  role: 'ML / AI'    },
  { id: 'p4', name: 'Simran Kaur',    tag: 'simran#7765', role: 'Backend'    },
  { id: 'p5', name: 'Vivaan Shah',    tag: 'vivaan#2290', role: 'DevOps'     },
  { id: 'p6', name: 'Ananya Rao',     tag: 'ananya#5541', role: 'Data'       },
  { id: 'p7', name: 'Kabir Singh',    tag: 'kabir#8802',  role: 'Frontend'   },
  { id: 'p8', name: 'Meera Iyer',     tag: 'meera#4413',  role: 'Product'    },
];

function initialsOf(name) {
  return name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}

function emptySlot() {
  return { status: 'empty' };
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

function LeaderIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 18h16M6 18l-1-9 4.5 3L12 6l2.5 6 4.5-3-1 9" />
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

export default function CompetitivePage({ playerName = 'Guest Operative', onBack = () => {}, isNested = false }) {
  const [slots, setSlots] = useState(() => {
    const arr = Array.from({ length: SQUAD_SIZE }, emptySlot);
    arr[0] = {
      status: 'filled',
      isHost: true,
      player: { id: 'host', name: playerName, tag: 'you#0001', role: 'Squad Lead' },
    };
    return arr;
  });

  // IDs rejected by the user — hidden from suggestion list
  const [rejectedIds, setRejectedIds] = useState([]);

  // 'idle' | 'waiting'
  const [approvalState, setApprovalState] = useState('idle');

  const pendingTimers = useRef({});

  useEffect(() => {
    return () => {
      Object.values(pendingTimers.current).forEach(clearTimeout);
    };
  }, []);

  const addedIds    = slots.filter((s) => s.status !== 'empty').map((s) => s.player.id);
  const filledCount = slots.filter((s) => s.status === 'filled').length;
  const emptyCount  = slots.filter((s) => s.status === 'empty').length;
  const squadFull   = filledCount === SQUAD_SIZE;

  // Suggestions: not in squad, not rejected
  const suggestions = MOCK_PLAYERS.filter(
    (p) => !addedIds.includes(p.id) && !rejectedIds.includes(p.id)
  );

  function handleAccept(player) {
    const idx = slots.findIndex((s) => s.status === 'empty');
    if (idx === -1) return;

    setSlots((prev) => prev.map((s, i) => (i === idx ? { status: 'pending', player } : s)));

    const t = setTimeout(() => {
      setSlots((prev) =>
        prev.map((s, i) => (i === idx && s.status === 'pending' ? { status: 'filled', player } : s))
      );
      delete pendingTimers.current[idx];
    }, 1300);
    pendingTimers.current[idx] = t;
  }

  function handleReject(playerId) {
    setRejectedIds((prev) => [...prev, playerId]);
  }

  function handleRemove(idx) {
    if (pendingTimers.current[idx]) {
      clearTimeout(pendingTimers.current[idx]);
      delete pendingTimers.current[idx];
    }
    setSlots((prev) => prev.map((s, i) => (i === idx ? emptySlot() : s)));
  }

  function handleAskApproval() {
    if (!squadFull || approvalState === 'waiting') return;
    setApprovalState('waiting');
  }

  const squadPlayers = slots.filter((s) => s.status === 'filled').map((s) => s.player);

  return (
    <div className={`cq-shell ${isNested ? 'cq-nested' : ''}`}>
      <div className="cq-bg" />
      <div className="cq-bg-grid" />
      <div className="cq-scan" />

      {/* Top bar */}
      <header className="cq-topbar">
        {!isNested && (
          <button type="button" className="cq-back" onClick={onBack}>
            <BackIcon />
            <span>Menu</span>
          </button>
        )}

        <div className="cq-title-block">
          <span className="eyebrow">// Squad Builder</span>
          <h1>Competitive</h1>
        </div>

        <div className="cq-party-count">
          <span className="label">Squad</span>
          <span className="value">{filledCount}/{SQUAD_SIZE}</span>
        </div>
      </header>

      {/* Roster + suggestions */}
      <main className="cq-body">
        <section className="cq-roster">
          {slots.map((slot, idx) => (
            <div key={idx} className={`cq-slot cq-slot--${slot.status}${slot.isHost ? ' is-host' : ''}`}>
              {slot.status === 'empty' && (
                <div className="cq-slot-empty">
                  <span className="plus">+</span>
                  <span className="label">Open Slot</span>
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
                  {!slot.isHost && (
                    <button
                      type="button"
                      className="cq-slot-remove"
                      onClick={() => handleRemove(idx)}
                      aria-label={`Remove ${slot.player.name}`}
                    >
                      <CloseIcon />
                    </button>
                  )}
                  <span className="cq-avatar">{initialsOf(slot.player.name)}</span>
                  <span className="name">{slot.player.name}</span>
                  <span className="tag">{slot.player.tag}</span>
                  <span className="role">
                    {slot.isHost && <LeaderIcon />}
                    {slot.player.role}
                  </span>
                </div>
              )}
            </div>
          ))}
        </section>

        {/* Suggestions panel — no search input, only Accept / Reject */}
        <section className="cq-search">
          {emptyCount > 0 ? (
            <>
              <div className="cq-search-head cq-search-head--label">
                <span className="cq-suggestions-label">// Available Operatives</span>
              </div>
              <div className="cq-search-results">
                {suggestions.length === 0 && (
                  <div className="cq-search-empty">No more operatives available.</div>
                )}
                {suggestions.map((p) => (
                  <div className="cq-search-row" key={p.id}>
                    <span className="cq-avatar sm">{initialsOf(p.name)}</span>
                    <span className="info">
                      <span className="name">{p.name}</span>
                      <span className="tag">{p.tag} · {p.role}</span>
                    </span>
                    <div className="cq-row-actions">
                      <button
                        type="button"
                        className="cq-reject-btn"
                        onClick={() => handleReject(p.id)}
                        aria-label={`Reject ${p.name}`}
                        title="Reject"
                      >
                        <XIcon />
                        <span>Reject</span>
                      </button>
                      <button
                        type="button"
                        className="cq-accept-btn"
                        onClick={() => handleAccept(p)}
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
            </>
          ) : (
            <div className="cq-search-full">Squad full — ready to deploy.</div>
          )}
        </section>
      </main>

      {/* Bottom action bar */}
      <footer className="cq-actionbar">
        <div className="cq-dots">
          {slots.map((slot, idx) => (
            <span key={idx} className={`dot dot--${slot.status}`} />
          ))}
        </div>

        {squadFull && (
          <button
            type="button"
            className={`cq-find-btn${approvalState === 'idle' ? ' is-ready' : ' is-waiting'}`}
            onClick={handleAskApproval}
            disabled={approvalState === 'waiting'}
          >
            {approvalState === 'waiting' ? (
              <>
                <span className="cq-btn-icon"><HourglassIcon /></span>
                Waiting for Approval
              </>
            ) : (
              'Ask for Approval'
            )}
          </button>
        )}
      </footer>
    </div>
  );
}
