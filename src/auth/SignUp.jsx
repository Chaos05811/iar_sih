import React, { useState } from 'react';
import AuthLayout from './AuthLayout';
import { EyeIcon, EyeOffIcon } from './AuthIcons';
import './auth.css';

export default function SignUp({ onSubmit, onSwitchToSignIn }) {
  const [form, setForm] = useState({
    fullName: '',
    teamName: '',
    email: '',
    password: '',
    confirmPassword: '',
    agree: false,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.fullName || !form.email || !form.password || !form.confirmPassword) {
      setError('FILL IN ALL REQUIRED FIELDS.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('PASSWORDS DO NOT MATCH.');
      return;
    }
    if (!form.agree) {
      setError('ACCEPT THE SPRINT RULES TO CONTINUE.');
      return;
    }
    setError('');
    if (onSubmit) onSubmit(form);
    else console.log('Sign up payload:', form);
  };

  return (
    <AuthLayout
      eyebrow="ACCESS // 02"
      title="AGENT ENLISTMENT"
      subtitle="Create your profile to join SIH Sprint 2026."
      footer={
        <>
          ALREADY AN AGENT?{' '}
          <button type="button" className="va-link" onClick={onSwitchToSignIn}>
            LOGIN
          </button>
        </>
      }
    >
      <form className="va-form" onSubmit={handleSubmit} noValidate>
        <div className="va-grid-2">
          <label className="va-field">
            <span className="va-label">Full Name</span>
            <input
              className="va-input"
              type="text"
              name="fullName"
              value={form.fullName}
              onChange={handleChange}
              placeholder="Your name"
              autoComplete="name"
            />
          </label>
          <label className="va-field">
            <span className="va-label">Team Name</span>
            <input
              className="va-input"
              type="text"
              name="teamName"
              value={form.teamName}
              onChange={handleChange}
              placeholder="Optional"
            />
          </label>
        </div>

        <label className="va-field">
          <span className="va-label">Email</span>
          <input
            className="va-input"
            type="email"
            name="email"
            value={form.email}
            onChange={handleChange}
            placeholder="agent@sih-sprint.in"
            autoComplete="email"
          />
        </label>

        <div className="va-grid-2">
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
                autoComplete="new-password"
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
          <label className="va-field">
            <span className="va-label">Confirm Password</span>
            <input
              className="va-input"
              type={showPassword ? 'text' : 'password'}
              name="confirmPassword"
              value={form.confirmPassword}
              onChange={handleChange}
              placeholder="••••••••"
              autoComplete="new-password"
            />
          </label>
        </div>

        <label className="va-check">
          <input type="checkbox" name="agree" checked={form.agree} onChange={handleChange} />
          <span className="va-checkbox" />
          I ACCEPT THE SPRINT RULES &amp; CODE OF CONDUCT
        </label>

        {error && <p className="va-error">{error}</p>}

        <button type="submit" className="va-btn">
          LOCK IN
        </button>
      </form>
    </AuthLayout>
  );
}
