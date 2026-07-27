import React from 'react';
import bgImage from './auth_backgorunt.png';
import './auth.css';

/**
 * Shared shell for the auth pages.
 * Drop `auth_backgorunt.png` (the background image you attached)
 * in this same folder so the import above resolves.
 */
export default function AuthLayout({ eyebrow, title, subtitle, children, footer }) {
  return (
    <div className="va-shell" style={{ backgroundImage: `url(${bgImage})` }}>
      <div className="va-brand">
        <span className="va-brand-mark">//</span>SIH SPRINT<span className="va-brand-year"> 2026</span>
      </div>

      <div className="va-stage">
        <div className="va-panel">
          <div className="va-panel-topbar">
            <span className="va-panel-tab" />
            <span className="va-panel-eyebrow">{eyebrow}</span>
          </div>

          <h1 className="va-title">{title}</h1>
          {subtitle && <p className="va-subtitle">{subtitle}</p>}

          <div className="va-body">{children}</div>

          {footer && <div className="va-footer">{footer}</div>}
        </div>
      </div>

      {/* Scanline renders last so it stacks visually on top of the panel */}
      <div className="va-scanline" />
    </div>
  );
}
