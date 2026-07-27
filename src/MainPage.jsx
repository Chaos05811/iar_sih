import React from 'react';
import './mainpage.css';

/**
 * Same tier system as OperativeMarket — the current player has a tier too,
 * so the HQ screen and the market screen read as one continuous system.
 */
const TIERS = {
  select: { label: 'Select', color: '#6b8fae' },
  deluxe: { label: 'Deluxe', color: '#2fe0c9' },
  premium: { label: 'Premium', color: '#4f8cff' },
  exclusive: { label: 'Exclusive', color: '#ff6b6b' },
  ultra: { label: 'Ultra', color: '#ff3b54' },
};

function initialsOf(name) {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function TierMarkIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" stroke="none">
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
    </svg>
  );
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

/**
 * Home / HQ screen — player card on the left (unchanged), a spacious
 * registration-record readout in the middle showing what was captured at
 * signup, open breathing room, then small, elegant Create Squad / Join
 * Squad buttons pinned to the right.
 */
export default function MainPage({
  playerName = 'Aarav Mehta',
  playerTag = 'aarav#0421',
  tier = 'ultra',
  squadStatus = 'Not in a Squad',
  reputation = 82,
  registration = {
    name: 'Aarav Mehta',
    email: 'aarav.mehta@sihsprint.in',
    phone: '+91 98765 43210',
    gender: 'Male',
    department: 'Computer Science',
    semester: '6th Semester',
  },
  onCreateSquad = () => {},
  onJoinSquad = () => {},
}) {
  const tierInfo = TIERS[tier];

  const fields = [
    { icon: <UserIcon />, label: 'Name', value: registration.name },
    { icon: <MailIcon />, label: 'Email', value: registration.email },
    { icon: <PhoneIcon />, label: 'Phone Number', value: registration.phone },
    { icon: <GenderIcon />, label: 'Gender', value: registration.gender },
    { icon: <LayersIcon />, label: 'Department', value: registration.department },
    { icon: <CalendarIcon />, label: 'Semester', value: registration.semester },
  ];

  return (
    <div className="mp-shell">
      <div className="mp-bg" />
      <div className="mp-bg-grid" />
      <div className="mp-scan" />

      {/* ---------------- Body ---------------- */}
      <main className="mp-body">
        {/* Profile card — unchanged */}
        <div className="mp-profile-card" style={{ '--tier-color': tierInfo.color }}>
          <div className="mp-avatar-wrap">
            <span className="mp-avatar">{initialsOf(playerName)}</span>
            <span className="mp-tier-badge">
              <TierMarkIcon />
            </span>
          </div>

          <span className="mp-name">{playerName}</span>
          <span className="mp-tag">{playerTag}</span>

          <span className="mp-tier-pill">{tierInfo.label} Operative</span>

          <div className="mp-rep">
            <div className="mp-rep-head">
              <span>Reputation</span>
              <span>{reputation}%</span>
            </div>
            <div className="mp-rep-track">
              <div className="mp-rep-fill" style={{ width: `${reputation}%` }} />
            </div>
          </div>

          <span className="mp-squad-status">{squadStatus}</span>
        </div>

        {/* Registration info — styled like the SignUp form fields */}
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

        {/* Breathing room */}
        <div className="mp-spacer" />

        {/* Small, elegant primary actions */}
        <div className="mp-cta-group">
          <button type="button" className="mp-cta-btn mp-cta-create" onClick={onCreateSquad}>
            <ShieldPlusIcon />
            Create Squad
          </button>
          <button type="button" className="mp-cta-btn mp-cta-join" onClick={onJoinSquad}>
            <CompassIcon />
            Join Squad
          </button>
        </div>
      </main>
    </div>
  );
}
