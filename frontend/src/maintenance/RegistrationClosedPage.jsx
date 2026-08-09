import React from 'react';
import { useNavigate } from 'react-router-dom';
import AuthLayout from '../auth/AuthLayout';
import '../auth/auth.css';

/**
 * Auth-themed gate when REGISTRATION_CLOSED is true.
 * Toggle via frontend/src/maintenance/enabled.js
 */
export default function RegistrationClosedPage() {
  const navigate = useNavigate();

  return (
    <AuthLayout
      eyebrow="STATUS // CLOSED"
      title="REGISTRATION CLOSED"
      subtitle="New profiles are not being accepted right now."
      footer={
        <>
          ALREADY HAVE AN ACCOUNT?{' '}
          <button type="button" className="va-link" onClick={() => navigate('/signin')}>
            PLAYER LOGIN
          </button>
        </>
      }
    >
      <div className="va-reset-done">
        <p className="va-hint">
          <strong style={{ color: 'var(--va-red)', letterSpacing: '1px' }}>REGISTRATION CLOSED.</strong>
          <br />
          Signup is temporarily unavailable. Existing players can still sign in.
        </p>
        <p className="va-hint">Check back later or contact the organizers if you need access.</p>
        <button type="button" className="va-btn" onClick={() => navigate('/signin')}>
          GO TO LOGIN
        </button>
      </div>
    </AuthLayout>
  );
}
