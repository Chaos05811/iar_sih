import React from 'react';
import './maintenance.css';

/**
 * Lightweight maintenance screen (copied from standalone maintenance/index.html).
 * Safe to delete this entire folder after maintenance ends.
 */
export default function MaintenancePage() {
  return (
    <div className="va-shell">
      <div className="va-stage">
        <div className="va-panel">
          <div className="va-panel-topbar">
            <span className="va-panel-tab" aria-hidden="true" />
            <span className="va-panel-eyebrow">Status // Offline</span>
          </div>

          <h1 className="va-title">UNDER MAINTENANCE</h1>
          <p className="va-subtitle">We&apos;ll be back shortly.</p>

          <div className="va-body">
            <p className="va-message">
              <strong>Under maintenance.</strong>
              <br />
              Please visit again in a few moments.
            </p>
            <p className="va-hint">Thanks for your patience</p>
          </div>
        </div>
      </div>
    </div>
  );
}
