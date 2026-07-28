import React, { useState } from 'react';
import AuthLayout from './AuthLayout';
import { EyeIcon, EyeOffIcon } from './AuthIcons';
import './auth.css';

export default function SignIn({ onSubmit, onSwitchToSignUp }) {
  const [form, setForm] = useState({ identifier: '', password: '', remember: false });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.identifier || !form.password) {
      setError('ENTER YOUR CREDENTIALS TO CONTINUE.');
      return;
    }
    setError('');
    try {
      if (onSubmit) await onSubmit(form);
      else console.log('Sign in payload:', form);
    } catch (err) {
      setError(String(err?.message || 'SIGN IN FAILED.').toUpperCase());
    }
  };

  return (
    <AuthLayout
      eyebrow="ACCESS // 01"
      title="PLAYER LOGIN"
      subtitle="Enter your credentials to rejoin the sprint."
      footer={
        <>
          NEW TO THE SPRINT?{' '}
          <button type="button" className="va-link" onClick={onSwitchToSignUp}>
            CREATE PROFILE
          </button>
        </>
      }
    >
      <form className="va-form" onSubmit={handleSubmit} noValidate>
        <label className="va-field">
          <span className="va-label">Email / Username</span>
          <input
            className="va-input"
            type="text"
            name="identifier"
            value={form.identifier}
            onChange={handleChange}
            placeholder="you@college.edu"
            autoComplete="username"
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
            />
            <button
              type="button"
              className="va-eye"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>
        </label>

        <div className="va-row">
          <label className="va-check">
            <input type="checkbox" name="remember" checked={form.remember} onChange={handleChange} />
            <span className="va-checkbox" />
            REMEMBER ME
          </label>
          <button type="button" className="va-link va-link-muted">
            FORGOT PASSWORD?
          </button>
        </div>

        {error && <p className="va-error">{error}</p>}

        <button type="submit" className="va-btn">
          LOCK IN
        </button>
      </form>
    </AuthLayout>
  );
}
