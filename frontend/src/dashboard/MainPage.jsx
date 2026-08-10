import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { signOut } from 'firebase/auth';
import PlayerCard from '../shared/PlayerCard';
import { api } from '../lib/api';
import { auth } from '../lib/firebase';
import { clearCachedSession } from '../lib/authSession';
import { disconnectLiveSocket } from '../lib/liveTeam';
import './mainpage.css';

/**
 * Marketing bucket display.
 * Students (step 10): 330–339 → 340+, 340–349 → 350+
 * Teams (step 5): 30–34 → 35+, 35–39 → 40+
 */
function bucketPlus(count, step) {
  const n = Number(count);
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n === 0) return '0+';
  return `${Math.floor(n / step) * step + step}+`;
}

function initialsOf(name) {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function UserIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="14" rx="1" />
      <path d="M3 6.5l9 6.5 9-6.5" />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.24c1.1.36 2.24.58 3.4.62a1 1 0 0 1 .96 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 .96c.04 1.16.26 2.3.62 3.4a1 1 0 0 1-.24 1L6.6 10.8Z" />
    </svg>
  );
}

function GenderIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="9" r="5" />
      <circle cx="15" cy="15" r="5" />
    </svg>
  );
}

function LayersIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2 2 7l10 5 10-5-10-5Z" />
      <path d="M2 17l10 5 10-5" />
      <path d="M2 12l10 5 10-5" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="16" rx="1" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  );
}

function ShieldPlusIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z" />
      <path d="M12 9v6M9 12h6" />
    </svg>
  );
}

function CompassIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M15 9l-2 6-6 2 2-6 6-2Z" />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="8" r="3.2" />
      <path d="M2.5 20c.6-3.6 3.3-6 6.5-6s5.9 2.4 6.5 6" />
      <circle cx="17" cy="8.5" r="2.4" />
      <path d="M16 14.2c2.5.4 4.4 2.5 4.9 5.8" />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 7V5a1 1 0 0 1 1-1h8v16h-8a1 1 0 0 1-1-1v-2" />
      <path d="M15 12H3" />
      <path d="M6 9l-3 3 3 3" />
    </svg>
  );
}

/**
 * Home / HQ screen — shared PlayerCard on the left, registration readout
 * in the middle, Create / Join (or View Squad) on the right.
 */
export default function MainPage({
  playerName = 'Aarav Mehta',
  agentCard = null,
  agentColor = '#2fe0c9',
  agentColorRgb = null,
  registration = {
    name: 'Aarav Mehta',
    email: 'aarav.mehta@sihsprint.in',
    phone: '+91 98765 43210',
    gender: 'Male',
    department: 'Computer Science',
    semester: '6th Semester',
  },
  /** True when user is LEADER/MEMBER (or has teamId). Driven by profile, not localStorage. */
  inSquad = false,
  onCreateSquad = () => {},
  onJoinSquad = () => {},
  onViewSquad = () => {},
}) {
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);
  const [statsLabel, setStatsLabel] = useState({
    students: '…',
    teams: '…',
  });

  useEffect(() => {
    let cancelled = false;
    api
      .getRegistrationStats()
      .then((data) => {
        if (cancelled) return;
        setStatsLabel({
          students: bucketPlus(data?.registeredStudents, 10),
          teams: bucketPlus(data?.approvedTeams, 5),
        });
      })
      .catch(() => {
        if (cancelled) return;
        setStatsLabel({ students: '—', teams: '—' });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const fields = [
    { icon: <UserIcon />, label: 'Name', value: registration.name },
    { icon: <MailIcon />, label: 'Email', value: registration.email },
    { icon: <PhoneIcon />, label: 'Phone Number', value: registration.phone },
    { icon: <GenderIcon />, label: 'Gender', value: registration.gender },
    { icon: <LayersIcon />, label: 'Department', value: registration.department },
    { icon: <CalendarIcon />, label: 'Semester', value: registration.semester },
  ];

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      disconnectLiveSocket();
      clearCachedSession();
      await signOut(auth);
      navigate('/signin', { replace: true });
    } catch (err) {
      console.warn('[logout]', err?.message || err);
      clearCachedSession();
      navigate('/signin', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="mp-shell">
      <div className="mp-bg" />
      <div className="mp-bg-grid" />
      <div className="mp-scan" />

      <main className="mp-body">
        <section className="mp-reg-banner" aria-label="Registration status">
          <div className="mp-reg-counts">
            <div className="mp-reg-stat">
              <span className="mp-reg-stat-label">Students</span>
              <strong className="mp-reg-stat-value">{statsLabel.students}</strong>
            </div>
            <div className="mp-reg-stat-divider" aria-hidden />
            <div className="mp-reg-stat">
              <span className="mp-reg-stat-label">Teams approved</span>
              <strong className="mp-reg-stat-value">{statsLabel.teams}</strong>
            </div>
          </div>

          <aside className="mp-reg-note" role="note">
            <span className="mp-reg-note-eyebrow">// Important — act today</span>
            <p className="mp-reg-note-title">Registration closes today at midnight (12:00 AM)</p>
            <p className="mp-reg-note-body">
              On the request of many participants, registration has been{" "}
              <strong>extended</strong>. It will now close{" "}
              <strong>today at midnight (12:00 AM)</strong>.
            </p>
            <p className="mp-reg-note-body mp-reg-note-body--second">
              Get your team <strong>approved today itself</strong>. Form your squad, add all six
              members, and submit your team for approval without delay.
            </p>
          </aside>
        </section>

        <div className="mp-body-row">
          <div className="mp-profile-card">
            {agentCard ? (
              <PlayerCard
                playerName={playerName}
                color={agentColor}
                colorRgb={agentColorRgb}
                cardSrc={agentCard}
              />
            ) : (
              <div className="mp-avatar-wrap">
                <span className="mp-avatar">{initialsOf(playerName)}</span>
              </div>
            )}
          </div>

          <div className="mp-info-panel">
            <div className="mp-field-grid">
              {fields.map((f) => (
                <label className="mp-field" key={f.label}>
                  <span className="mp-field-label">
                    {f.icon}
                    {f.label}
                  </span>
                  <input
                    className="mp-input"
                    type="text"
                    value={f.value}
                    readOnly
                    tabIndex={-1}
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="mp-spacer" />

          <div className="mp-cta-group">
            {inSquad ? (
              <button type="button" className="mp-cta-btn mp-cta-view" onClick={onViewSquad}>
                <UsersIcon />
                View Squad
              </button>
            ) : (
              <>
                <button type="button" className="mp-cta-btn mp-cta-create" onClick={onCreateSquad}>
                  <ShieldPlusIcon />
                  Create Team
                </button>
                <button type="button" className="mp-cta-btn mp-cta-join" onClick={onJoinSquad}>
                  <CompassIcon />
                  Join Team
                </button>
              </>
            )}
          </div>
        </div>
      </main>

      <button
        type="button"
        className="mp-logout"
        onClick={handleLogout}
        disabled={loggingOut}
        title="Log out"
        aria-label="Log out"
      >
        <LogoutIcon />
        <span>{loggingOut ? '…' : 'Logout'}</span>
      </button>
    </div>
  );
}
