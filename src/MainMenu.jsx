import React, { useState } from 'react';
import './mainmenu.css';
import CompetitivePage from './CompetitivePage';
import videoSrc from './DUELISTS __ Official Launch Cinematic Trailer - VALORANT_1080p.mp4';
import bg1 from './background1.png';
import bg3 from './background3.jpeg';
import bg22 from './background22.png';

const NAV_ITEMS = [
  { id: 'home', label: 'Home' },
  { id: 'squad', label: 'Squad' },
  { id: 'openworld', label: 'Openworld' },
  { id: 'leaderboard', label: 'Leaderboard' },
];

function NavIcon({ id }) {
  switch (id) {
    case 'home':
      return (
        <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 11.5 12 4l9 7.5" />
          <path d="M5 10v9h14v-9" />
        </svg>
      );
    case 'squad':
      return (
        <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9" cy="8" r="3.2" />
          <path d="M2.5 20c.6-3.6 3.3-6 6.5-6s5.9 2.4 6.5 6" />
          <circle cx="17" cy="8.5" r="2.4" />
          <path d="M16 14.2c2.5.4 4.4 2.5 4.9 5.8" />
        </svg>
      );
    case 'openworld':
      return (
        <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 3v18" />
          <path d="M5 4h13l-3 4 3 4H5" />
        </svg>
      );
    case 'leaderboard':
      return (
        <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 20V10M14 20V4M20 20v-7M4 20h18" />
        </svg>
      );
    default:
      return null;
  }
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 8a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6Z" />
      <path d="M10 20a2 2 0 0 0 4 0" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 13a7.5 7.5 0 0 0 0-2l2-1.5-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3.4h-4l-.3 2.7a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.5 7.5 0 0 0 0 2l-2 1.5 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1L9 20.6h4l.3-2.7a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4Z" />
    </svg>
  );
}


/**
 * Outer shell for the post-login experience — mirrors the layout language
 * of a game main menu: top nav tabs, central stage, player identity slot,
 * news rail, and a bottom action bar.
 *
 * The center stage is intentionally left as a placeholder — the player
 * card selection screen slots in here next.
 */
export default function MainMenu({ playerName = 'Guest Operative' }) {
  const [activeTab, setActiveTab] = useState('home');

  const activeIndex = NAV_ITEMS.findIndex((item) => item.id === activeTab);
  const leftNavItems = NAV_ITEMS.slice(0, activeIndex);
  const rightNavItems = NAV_ITEMS.slice(activeIndex + 1);
  const activeNavItem = NAV_ITEMS[activeIndex];

  let bgContent = null;
  if (activeTab === 'home') {
    bgContent = <div className="mm-bg" style={{ backgroundImage: `url(${bg1})`, backgroundSize: 'cover', backgroundPosition: 'center' }} />;
  } else if (activeTab === 'squad') {
    bgContent = <div className="mm-bg" style={{ backgroundImage: `url(${bg3})`, backgroundSize: 'cover', backgroundPosition: 'center' }} />;
  } else if (activeTab === 'openworld') {
    bgContent = <div className="mm-bg" style={{ backgroundImage: `url(${bg22})`, backgroundSize: 'cover', backgroundPosition: 'center' }} />;
  } else if (activeTab === 'leaderboard') {
    bgContent = (
      <div className="mm-bg" style={{ background: '#000' }}>
        <video src={videoSrc} autoPlay loop muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </div>
    );
  }

  return (
    <div className="mm-shell">
      {bgContent}

      {/* ---------------- Top bar ---------------- */}
      <header className="mm-topbar">
        <div className="mm-brand">
          <span className="mm-brand-mark">//</span>
          SIH SPRINT
          <span className="mm-brand-year"> 2026</span>
        </div>

        <nav className="mm-nav">
          <div className="mm-nav-side left">
            {leftNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="mm-nav-link"
                onClick={() => setActiveTab(item.id)}
              >
                <NavIcon id={item.id} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          <button type="button" className="mm-nav-active" aria-current="page">
            <NavIcon id={activeNavItem.id} />
            <span>{activeNavItem.label}</span>
          </button>

          <div className="mm-nav-side right">
            {rightNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="mm-nav-link"
                onClick={() => setActiveTab(item.id)}
              >
                <NavIcon id={item.id} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </nav>

        <div className="mm-utility">
          <button type="button" className="mm-utility-btn" aria-label="Notifications">
            <BellIcon />
          </button>
          <button type="button" className="mm-utility-btn" aria-label="Settings">
            <GearIcon />
          </button>
        </div>
      </header>

      {/* ---------------- Body ---------------- */}
      <div className="mm-body">
        <main className={`mm-stage${(activeTab === 'home' || activeTab === 'squad' || activeTab === 'openworld') ? ' is-iframe' : ''}`}>
          {activeTab === 'home' ? (
            <iframe
              src="/home-nested"
              style={{ width: '100%', flex: 1, border: 'none', display: 'block' }}
              title="Main Page"
            />
          ) : activeTab === 'squad' ? (
            <iframe
              src="/competitive-nested"
              style={{ width: '100%', flex: 1, border: 'none', display: 'block' }}
              title="Competitive Squad"
            />
          ) : activeTab === 'openworld' ? (
            <iframe
              src="/tracks-nested"
              style={{ width: '100%', flex: 1, border: 'none', display: 'block' }}
              title="Operative Market"
            />
          ) : activeTab === 'leaderboard' ? (
            <div className="mm-stage-placeholder" style={{ opacity: 0 }}>
              <span className="eyebrow">// Operative Select</span>
              <h2>Player Card Coming Here</h2>
            </div>
          ) : (
            <div className="mm-stage-placeholder">
              <span className="eyebrow">// Operative Select</span>
              <h2>Player Card Coming Here</h2>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
