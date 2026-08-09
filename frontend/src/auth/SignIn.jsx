import React, { useState } from 'react';
import AuthLayout from './AuthLayout';
import { EyeIcon, EyeOffIcon } from './AuthIcons';
import './auth.css';

const EMAIL_WHITELIST = [
  'test1@gmail.com',
  'test2@gmail.com',
  'test3@gmail.com',
  'test4@gmail.com',
  'test5@gmail.com',
  'test6@gmail.com',
  'test7@gmail.com',
  'test8@gmail.com',
  'test9@gmail.com',
  'test10@gmail.com',
];

function isAllowedEmail(email) {
  const normalized = String(email).trim().toLowerCase();
  return normalized.endsWith('@iar.ac.in') || EMAIL_WHITELIST.includes(normalized);
}

/**
 * Player login + forgot-password panel (same AuthLayout shell).
 * Forgot flow calls `onResetPassword(email)` then shows a confirmation screen.
 */
export default function SignIn({ onSubmit, onResetPassword, onSwitchToSignUp, registrationClosed = false }) {
  const [mode, setMode] = useState('signin'); // signin | forgot | sent
  const [form, setForm] = useState({ identifier: '', password: '', remember: false });
  const [resetEmail, setResetEmail] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
  };

  const openForgot = () => {
    setError('');
    setResetEmail(String(form.identifier || '').trim().toLowerCase());
    setMode('forgot');
  };

  const backToSignIn = () => {
    setError('');
    setBusy(false);
    setMode('signin');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.identifier || !form.password) {
      setError('ENTER YOUR CREDENTIALS TO CONTINUE.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      if (onSubmit) await onSubmit(form);
      else console.log('Sign in payload:', form);
    } catch (err) {
      setError(String(err?.message || 'SIGN IN FAILED.').toUpperCase());
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    const email = String(resetEmail || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('ENTER A VALID COLLEGE MAIL ID.');
      return;
    }
    if (!isAllowedEmail(email)) {
      setError('ONLY INSTITUTE OF ADVANCED RESEARCH (@IAR.AC.IN) EMAIL ADDRESSES ARE ALLOWED.');
      return;
    }
    if (!onResetPassword) {
      setError('PASSWORD RESET IS NOT AVAILABLE.');
      return;
    }

    setError('');
    setBusy(true);
    try {
      await onResetPassword(email);
      setForm((prev) => ({ ...prev, identifier: email }));
      setMode('sent');
    } catch (err) {
      setError(String(err?.message || 'RESET FAILED.').toUpperCase());
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'sent') {
    return (
      <AuthLayout
        eyebrow="ACCESS // RESET"
        title="CHECK YOUR INBOX"
        subtitle="If an account exists for that address, Firebase sent a reset link."
        footer={
          <>
            READY TO LOCK IN?{' '}
            <button type="button" className="va-link" onClick={backToSignIn}>
              BACK TO SIGN IN
            </button>
          </>
        }
      >
        <div className="va-reset-done">
          <p className="va-ok">
            RESET EMAIL DISPATCHED TO <strong>{resetEmail}</strong>.
          </p>
          <p className="va-hint">
            Open the link in that email to choose a new password. Check spam if it is not in your
            inbox within a few minutes.
          </p>
          <button type="button" className="va-btn" onClick={backToSignIn}>
            RETURN TO LOGIN
          </button>
        </div>
      </AuthLayout>
    );
  }

  if (mode === 'forgot') {
    return (
      <AuthLayout
        eyebrow="ACCESS // RESET"
        title="RESET PASSWORD"
        subtitle="We will email a secure link to set a new password."
        footer={
          <>
            REMEMBERED IT?{' '}
            <button type="button" className="va-link" onClick={backToSignIn} disabled={busy}>
              BACK TO SIGN IN
            </button>
          </>
        }
      >
        <form className="va-form" onSubmit={handleReset} noValidate>
          <label className="va-field">
            <span className="va-label">College email</span>
            <input
              className="va-input"
              type="email"
              name="resetEmail"
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
              placeholder="you@iar.ac.in"
              autoComplete="email"
              autoFocus
              disabled={busy}
            />
          </label>

          <p className="va-hint">
            Use the same @iar.ac.in address you registered with. The link expires after a short
            time.
          </p>

          {error && <p className="va-error">{error}</p>}

          <button type="submit" className="va-btn" disabled={busy}>
            {busy ? 'SENDING…' : 'SEND RESET LINK'}
          </button>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      eyebrow="ACCESS // 01"
      title="PLAYER LOGIN"
      subtitle="Enter your credentials to rejoin the sprint."
      footer={
        registrationClosed ? null : (
          <>
            NEW TO THE SPRINT?{' '}
            <button type="button" className="va-link" onClick={onSwitchToSignUp}>
              CREATE PROFILE
            </button>
          </>
        )
      }
    >
      <form className="va-form" onSubmit={handleSubmit} noValidate>
        <label className="va-field">
          <span className="va-label">Email</span>
          <input
            className="va-input"
            type="email"
            name="identifier"
            value={form.identifier}
            onChange={handleChange}
            placeholder="you@iar.ac.in"
            autoComplete="username"
            disabled={busy}
          />
        </label>

        <label className="va-field">
          <span className="va-label">Password</span>
          <div className="va-input-wrap">
            <input
              className="va-input"
              type={showPassword ? 'text' : 'password'}
              name="password"
              value={form.password}
              onChange={handleChange}
              placeholder="••••••••"
              autoComplete="current-password"
              disabled={busy}
            />
            <button
              type="button"
              className="va-eye"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              disabled={busy}
            >
              {showPassword ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>
        </label>

        <div className="va-row">
          <label className="va-check">
            <input
              type="checkbox"
              name="remember"
              checked={form.remember}
              onChange={handleChange}
              disabled={busy}
            />
            <span className="va-checkbox" />
            REMEMBER ME
          </label>
          <button type="button" className="va-link va-link-muted" onClick={openForgot} disabled={busy}>
            FORGOT PASSWORD?
          </button>
        </div>

        {error && <p className="va-error">{error}</p>}

        <button type="submit" className="va-btn" disabled={busy}>
          {busy ? 'LOCKING IN…' : 'LOCK IN'}
        </button>
      </form>
    </AuthLayout>
  );
}
