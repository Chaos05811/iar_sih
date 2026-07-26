// src/icons/Icons.jsx
// Lightweight inline SVG icon set used across the homepage.
// No external icon package required — every icon here is a plain
// React component so this file can be dropped into any project as-is.

export const IconBack = (props) => (
  <svg viewBox="0 0 24 24" fill="none" {...props}>
    <path
      d="M15 5l-7 7 7 7"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="square"
      strokeLinejoin="miter"
    />
  </svg>
);

export const IconSearch = (props) => (
  <svg viewBox="0 0 24 24" fill="none" {...props}>
    <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="2" />
    <path d="M20 20l-4.3-4.3" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
  </svg>
);

export const IconFilter = (props) => (
  <svg viewBox="0 0 24 24" fill="none" {...props}>
    <path d="M4 6h16M7 12h10M10 18h4" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
    <circle cx="8" cy="6" r="1.6" fill="currentColor" />
    <circle cx="15" cy="12" r="1.6" fill="currentColor" />
    <circle cx="12" cy="18" r="1.6" fill="currentColor" />
  </svg>
);

export const IconLock = (props) => (
  <svg viewBox="0 0 24 24" fill="none" {...props}>
    <rect x="5" y="11" width="14" height="9" rx="1" stroke="currentColor" strokeWidth="2" />
    <path d="M8 11V8a4 4 0 018 0v3" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
  </svg>
);

export const IconCheck = (props) => (
  <svg viewBox="0 0 24 24" fill="none" {...props}>
    <path d="M5 12.5l5 5L19 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="square" strokeLinejoin="miter" />
  </svg>
);

export const IconStar = ({ filled, ...props }) => (
  <svg viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} {...props}>
    <path
      d="M12 3l2.6 5.9 6.4.6-4.8 4.3 1.4 6.2L12 16.9 6.4 20l1.4-6.2-4.8-4.3 6.4-.6L12 3z"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
  </svg>
);

export const IconRegister = (props) => (
  <svg viewBox="0 0 24 24" fill="none" {...props}>
    <path d="M12 3l7 3v6c0 4.4-3 7.4-7 9-4-1.6-7-4.6-7-9V6l7-3z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M9 12l2 2 4-4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
  </svg>
);

export const IconTeam = (props) => (
  <svg viewBox="0 0 24 24" fill="none" {...props}>
    <circle cx="9" cy="8" r="3" stroke="currentColor" strokeWidth="1.8" />
    <circle cx="17" cy="9.5" r="2.4" stroke="currentColor" strokeWidth="1.8" />
    <path d="M3.5 20c.6-3.6 2.9-5.5 5.5-5.5s4.9 1.9 5.5 5.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
    <path d="M14.5 20c.4-2.5 1.8-4 3.6-4.3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
  </svg>
);

export const IconWorld = (props) => (
  <svg viewBox="0 0 24 24" fill="none" {...props}>
    <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" />
    <path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.3 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.3-3.6-8.5S9.6 5.8 12 3.5z" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

export const IconAnnouncement = (props) => (
  <svg viewBox="0 0 24 24" fill="none" {...props}>
    <path d="M4 10v4l3 .6V17a1.5 1.5 0 003 0v-2" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M4 10l13-4v12L4 14v-4z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M17 9.5c1.2.5 2 1.5 2 2.5s-.8 2-2 2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
  </svg>
);

export const IconPlus = (props) => (
  <svg viewBox="0 0 24 24" fill="none" {...props}>
    <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
  </svg>
);
