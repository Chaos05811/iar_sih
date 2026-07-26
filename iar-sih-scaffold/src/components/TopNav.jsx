// src/components/TopNav.jsx
import { IconBack, IconRegister, IconTeam, IconWorld, IconAnnouncement } from "../HomeIcons";

const TABS = [
  { id: "register", label: "Register", Icon: IconRegister },
  { id: "team", label: "Team", Icon: IconTeam },
  { id: "world", label: "Open World", Icon: IconWorld },
  { id: "announcement", label: "Announcement", Icon: IconAnnouncement },
];

export default function TopNav({ activeTab, onTabChange, onBack }) {
  return (
    <header className="top-nav">
      <button className="top-nav__back" onClick={onBack} type="button">
        <IconBack className="icon" />
        <span>BACK</span>
        <span className="top-nav__crumb">// HOMEPAGE</span>
      </button>

      <nav className="top-nav__center" aria-label="Primary">
        <div className="top-nav__trapezoid">
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className={`top-nav__tab ${activeTab === id ? "is-active" : ""}`}
              onClick={() => onTabChange(id)}
            >
              <Icon className="icon" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </nav>

      {/* Right side intentionally left minimal — no settings / XP / currency */}
      <div className="top-nav__spacer" />
    </header>
  );
}
