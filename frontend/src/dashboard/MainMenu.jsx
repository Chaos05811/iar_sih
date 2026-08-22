import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './mainmenu.css';
import CompetitivePage from './CompetitivePage';
import MainPage from './MainPage';
import OperativeMarket from './OperativeMarket';
import RankedPage from './RankedPage';
import ChallengesPage from './ChallengesPage';
import { AGENTS } from '../agent-select/agents';
import { getPlayerId, loadMyTeam, saveMyTeam, seedMyTeamFromProfile } from './teamStore';
import { api } from '../lib/api';
import { cacheProfile, consumePreferredMenuTab, normalizeSemester, readCachedProfile } from '../lib/authSession';
import { subscribeNotifications, subscribeSquadLive } from '../lib/liveTeam';
import videoSrc from './assets/DUELISTS __ Official Launch Cinematic Trailer - VALORANT_1080p.mp4';
import homeVideoSrc from './assets/valocinematic2.mp4';
import squadVideoSrc from './assets/valocinematic3.mp4';
import bg3 from './assets/background3.jpeg';
import bg22 from './assets/background22.png';

const NAV_ITEMS = [
  { id: 'openworld', label: 'Openworld' },
  { id: 'squad', label: 'Squad' },
  { id: 'home', label: 'Home' },
  { id: 'ps', label: 'Challenges' },
  { id: 'ranks', label: 'Ranked' },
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
    case 'ps':
      return (
        <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 4h9l3 3v13H8V4Z" />
          <path d="M11 4v4h4" />
          <path d="M11 12h6M11 16h6" />
        </svg>
      );
    case 'ranks':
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

function LandingIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19h16" />
      <path d="M7 19V9l5-4 5 4v10" />
      <path d="M10 19v-5h4v5" />
    </svg>
  );
}

const DEMO_NOTIFICATIONS = [
  {
    id: 'n1',
    tag: 'Sprint',
    title: 'SIH Sprint 2026 live',
    body: 'Channels are open. Notifications appear here in realtime.',
    time: 'Just now',
    unread: false,
  },
];

function readProfile() {
  return readCachedProfile();
}

/**
 * Outer shell for the post-login dashboard — top nav tabs, central stage,
 * and nested screens for Openworld / Squad / Home / Challenges / Ranks.
 */
export default function MainMenu() {
  const navigate = useNavigate();
  const preferred = consumePreferredMenuTab();
  const [activeTab, setActiveTab] = useState(preferred || 'ranks');
  const [squadIntent, setSquadIntent] = useState(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profile, setProfile] = useState(() => readProfile());
  const [notifications, setNotifications] = useState(DEMO_NOTIFICATIONS);
  /** Bumps when local team cache is cleared so Home CTA recomputes. */
  const [teamEpoch, setTeamEpoch] = useState(0);
  const notifRef = useRef(null);

  const playerName =
    profile?.fullName ||
    profile?.name ||
    localStorage.getItem('sihPlayerName') ||
    'Guest Operative';

  const playerId = useMemo(() => getPlayerId(profile, playerName), [profile, playerName]);

  const selectedAgent = useMemo(() => {
    const id = Number(profile?.agentCardId || localStorage.getItem('sihSelectedAgent') || 0);
    return AGENTS.find((a) => a.id === id) || null;
  }, [profile]);

  const unreadCount = notifications.filter((n) => n.unread).length;

  // teamEpoch forces re-read after saveMyTeam(null)
  const localTeam = useMemo(() => loadMyTeam(), [teamEpoch, profile?.email]);
  const pendingJoin =
    localTeam?.status === 'pending' &&
    profile?.email &&
    localTeam?.playerId === profile.email;

  // LEADER / MEMBER / has teamId → View Squad; pending join for this email → View Squad;
  // plain INDIVIDUAL → Create / Join
  const inSquad =
    profile?.role === 'LEADER' ||
    profile?.role === 'MEMBER' ||
    Boolean(profile?.teamId) ||
    Boolean(pendingJoin);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = await api.getMe();
        if (cancelled) return;
        const cached = cacheProfile(me);
        setProfile(cached);

        // Background refresh — UI already has cached profile
        if (me.role === 'LEADER' || me.role === 'MEMBER' || me.teamId) {
          seedMyTeamFromProfile(me);
          setTeamEpoch((n) => n + 1);
        } else {
          const existing = loadMyTeam();
          const keepPending =
            existing?.status === 'pending' && existing?.playerId === me.email;
          if (!keepPending) {
            saveMyTeam(null);
            setTeamEpoch((n) => n + 1);
          }
        }
      } catch {
        /* keep cached profile */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [preferred]);

  useEffect(() => {
    if (!profile) return;
    if (profile.role === 'LEADER' || profile.role === 'MEMBER' || profile.teamId) {
      seedMyTeamFromProfile({
        email: profile.email,
        name: profile.fullName || profile.name,
        role: profile.role,
        teamId: profile.teamId,
      });
      return;
    }
    if (profile.role === 'INDIVIDUAL' && !profile.teamId) {
      const existing = loadMyTeam();
      const keepPending =
        existing?.status === 'pending' && existing?.playerId === profile.email;
      if (!keepPending && existing) {
        saveMyTeam(null);
        setTeamEpoch((n) => n + 1);
      }
    }
  }, [profile?.role, profile?.teamId, profile?.email, profile?.fullName, profile?.name]);

  // Open notifications once whenever the user lands on Home (they can close it)
  useEffect(() => {
    if (activeTab === 'home') {
      setNotifOpen(true);
    }
  }, [activeTab]);

  useEffect(() => {
    const email = profile?.email;
    if (!email) return undefined;
    return subscribeNotifications(
      email,
      (items) => {
        setNotifications(items.length ? items : DEMO_NOTIFICATIONS);
      },
      (err) => console.warn('[notifications]', err?.message || err)
    );
  }, [profile?.email]);

  useEffect(() => {
    const email = profile?.email;
    if (!email) return undefined;
    return subscribeSquadLive(
      email,
      ({ me }) => {
        if (!me) return;
        const cached = cacheProfile(me);
        setProfile(cached);
        setTeamEpoch((n) => n + 1);
      },
      (err) => console.warn('[squad-live-menu]', err?.message || err)
    );
  }, [profile?.email]);

  useEffect(() => {
    if (!notifOpen) return undefined;
    function onPointerDown(e) {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    }
    function onKey(e) {
      if (e.key === 'Escape') setNotifOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [notifOpen]);

  function openSquad(intent) {
    // Already on a team (or waiting on a join) → go straight to roster/waiting
    if (inSquad) {
      setSquadIntent(null);
    } else {
      setSquadIntent(intent);
    }
    setActiveTab('squad');
  }

  function handleLeftSquad() {
    const cached = readCachedProfile();
    if (cached) {
      const next = cacheProfile({
        ...cached,
        name: cached.fullName || cached.name,
        role: 'INDIVIDUAL',
        teamId: null,
      });
      setProfile(next);
    } else {
      setProfile((prev) =>
        prev ? { ...prev, role: 'INDIVIDUAL', teamId: null } : prev
      );
    }
    saveMyTeam(null);
    setTeamEpoch((n) => n + 1);
    setSquadIntent(null);
    setActiveTab('home');
  }

  const activeIndex = NAV_ITEMS.findIndex((item) => item.id === activeTab);
  const leftNavItems = NAV_ITEMS.slice(0, activeIndex);
  const rightNavItems = NAV_ITEMS.slice(activeIndex + 1);
  const activeNavItem = NAV_ITEMS[activeIndex];

  let bgContent = null;
  if (activeTab === 'home') {
    bgContent = (
      <div className="mm-bg mm-bg-video">
        <video
          className="mm-bg-video-el"
          src={homeVideoSrc}
          autoPlay
          loop
          muted
          playsInline
        />
      </div>
    );
  } else if (activeTab === 'squad') {
    bgContent = (
      <div className="mm-bg mm-bg-video">
        <video
          className="mm-bg-video-el"
          src={squadVideoSrc}
          autoPlay
          loop
          muted
          playsInline
        />
      </div>
    );
  } else if (activeTab === 'openworld') {
    bgContent = (
      <div
        className="mm-bg"
        style={{ backgroundImage: `url(${bg22})`, backgroundSize: 'cover', backgroundPosition: 'center' }}
      />
    );
  } else if (activeTab === 'ps') {
    bgContent = (
      <div
        className="mm-bg"
        style={{ backgroundImage: `url(${bg3})`, backgroundSize: 'cover', backgroundPosition: 'center' }}
      />
    );
  } else if (activeTab === 'ranks') {
    bgContent = (
      <div className="mm-bg" style={{ background: '#000' }}>
        <video
          src={videoSrc}
          autoPlay
          loop
          muted
          playsInline
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      </div>
    );
  }

  const stageClass =
    activeTab === 'home' ||
    activeTab === 'squad' ||
    activeTab === 'openworld' ||
    activeTab === 'ps' ||
    activeTab === 'ranks'
      ? 'mm-stage is-iframe'
      : 'mm-stage';

  return (
    <div className="mm-shell">
      {bgContent}

      <header className="mm-topbar">
        <button
          type="button"
          className="mm-brand hoverable"
          title="IAR — Home"
          onClick={() => {
            setActiveTab('home');
            setNotifOpen(true);
          }}
        >
          <img
            src="/iarlogo1.png"
            alt="Institute of Advanced Research"
            className="mm-brand-logo"
            width="44"
            height="44"
          />
          <span className="mm-brand-iar">IAR</span>
          <span className="mm-brand-sep" aria-hidden="true" />
          <span className="mm-brand-mark">//</span>
          SIH SPRINT
          <span className="mm-brand-year"> 2026</span>
        </button>

        <nav className="mm-nav">
          <div className="mm-nav-side left">
            {leftNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="mm-nav-link hoverable"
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
                className="mm-nav-link hoverable"
                onClick={() => setActiveTab(item.id)}
              >
                <NavIcon id={item.id} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </nav>

        <div className="mm-utility" ref={notifRef}>
          <button
            type="button"
            className="mm-landing-link hoverable"
            title="Open landing page"
            onClick={() => navigate('/landing')}
          >
            <LandingIcon />
            <span>Landing</span>
          </button>

          <button
            type="button"
            className={`mm-utility-btn hoverable${notifOpen ? ' is-open' : ''}`}
            aria-label="Notifications"
            aria-expanded={notifOpen}
            aria-haspopup="true"
            onClick={() => setNotifOpen((v) => !v)}
          >
            <BellIcon />
            {unreadCount > 0 && <span className="mm-notif-dot" aria-hidden="true" />}
          </button>

          {notifOpen && (
            <div className="mm-notif-pop" role="dialog" aria-label="Notifications">
              <div className="mm-notif-pop__head">
                <span className="mm-notif-pop__eyebrow">// Comms</span>
                <h3>Notifications</h3>
              </div>
              <ul className="mm-notif-list">
                {notifications.map((n) => (
                  <li key={n.id} className={`mm-notif-item${n.unread ? ' is-unread' : ''}`}>
                    <div className="mm-notif-item__meta">
                      <span className="mm-notif-item__tag">{n.tag}</span>
                      <span className="mm-notif-item__time">{n.time}</span>
                    </div>
                    <div className="mm-notif-item__title">{n.title}</div>
                    <p className="mm-notif-item__body">{n.body}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </header>

      <div className="mm-body">
        <main className={stageClass}>
          {activeTab === 'home' ? (
            <div className="mm-embed mm-embed-clear">
              <MainPage
                playerName={playerName}
                agentCard={selectedAgent?.card || null}
                agentColor={selectedAgent?.color || '#2fe0c9'}
                agentColorRgb={selectedAgent?.colorRgb || null}
                inSquad={inSquad}
                registration={{
                  name: playerName,
                  email: profile?.email || 'operative@sih-sprint.in',
                  phone: profile?.phone || profile?.phone_no || '—',
                  gender: profile?.gender || '—',
                  department: profile?.branch || '—',
                  semester: normalizeSemester(profile?.semester) || '—',
                }}
                onCreateSquad={() => openSquad('create')}
                onJoinSquad={() => openSquad('join')}
                onViewSquad={() => openSquad(null)}
              />
            </div>
          ) : activeTab === 'squad' ? (
            <div className="mm-embed mm-embed-clear">
              <CompetitivePage
                key={`squad-${squadIntent || 'default'}-${playerId}`}
                playerName={playerName}
                playerId={playerId}
                agentCard={selectedAgent?.card || null}
                agentColor={selectedAgent?.color || '#2fe0c9'}
                agentColorRgb={selectedAgent?.colorRgb || null}
                initialIntent={squadIntent}
                expectInSquad={inSquad}
                onBack={() => setActiveTab('home')}
                onLeftSquad={handleLeftSquad}
                isNested
              />
            </div>
          ) : activeTab === 'openworld' ? (
            <div className="mm-embed">
              <OperativeMarket />
            </div>
          ) : activeTab === 'ps' ? (
            <div className="mm-embed">
              <ChallengesPage />
            </div>
          ) : (
            <div className="mm-embed mm-embed-clear">
              <RankedPage />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
