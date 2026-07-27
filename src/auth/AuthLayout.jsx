import React from 'react';
import { Link } from 'react-router-dom';
import bgImage from './assets/auth backgorunt.png';
import './auth.css';

/**
 * Shared shell for the auth pages.
 * - Login panel sits on the RIGHT side of the screen
 * - Background image is fully visible (no dimming overlay)
 */
export default function AuthLayout({ eyebrow, title, subtitle, children, footer }) {
  return (
    <div className="va-shell" style={{ backgroundImage: `url(${bgImage})` }}>
      <Link to="/" className="va-brand hoverable" style={{ textDecoration: 'none' }}>
        <span className="va-brand-mark">//</span>SIH SPRINT<span className="va-brand-year"> 2026</span>
      </Link>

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
    </div>
  );
}
