import React, { useState } from 'react';
import AuthLayout from './AuthLayout';
import { EyeIcon, EyeOffIcon } from './AuthIcons';
import './auth.css';

const BRANCHES = [
  'B.Tech Computer Engineering',
  'B.Tech Information Technology',
  'BCA',
  'B.Sc. (Hons.) Artificial Intelligence and Data Science',
  'B.Sc. Digital Forensics and Cyber Security (DFCS)',
  'M.Sc. Data Science',
  'M.Sc. IT',
  'M.Sc. Digital Forensics and Cyber Security (DFCS)',
  'MCA',

  'B.Sc. (Hons.) Biotechnology',
  'B.Sc. (Hons.) Microbiology',
  'B.Sc. (Hons.) Biomedical Sciences',
  'B.Sc. (Hons.) Forensic Science',
  'B.Tech Biotechnology',
  'B.Tech Chemical Engineering',
  'M.Sc. Biotechnology',
  'M.Sc. Biotechnology (DBT Supported)',
  'M.Sc. Microbiology',
  'M.Sc. Chemistry (Analytical)',
  'M.Sc. Chemistry (Organic)',
  'M.Sc. Chemistry (Quality Control)',
  'M.Sc. Clinical Embryology',
  'M.Sc. Forensic Science',
  'M.Tech Biotechnology',

  'B.A. Public Administration',
  'B.A. Psychology',
  'B.A. English',
  'B.Sc. (Hons.) Quantum Technology',
  'B.Lib.I.Sc.',
  'BBA',
  'MBA',
  'Executive MBA (IBM Collaborated)',
  'M.Com (Global Accounting)',
];

const SEMESTERS = ['1', '3', '5', '7'];

const GENDERS = ['Male', 'Female'];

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

const IAR_EMAIL_ERROR =
  'Only Institute of Advanced Research (@iar.ac.in) email addresses are allowed.';

function isAllowedEmail(email) {
  const normalized = String(email).trim().toLowerCase();
  return normalized.endsWith('@iar.ac.in') || EMAIL_WHITELIST.includes(normalized);
}

export default function SignUp({ onSubmit, onSwitchToSignIn }) {
  const [form, setForm] = useState({
    fullName: '',
    branch: '',
    semester: '',
    gender: '',
    phone: '',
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (
      !form.fullName ||
      !form.branch ||
      !form.semester ||
      !form.gender ||
      !form.phone ||
      !form.email ||
      !form.password ||
      !form.confirmPassword
    ) {
      setError('FILL IN ALL REQUIRED FIELDS TO ENTER THE SPRINT.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      setError('ENTER A VALID COLLEGE MAIL ID.');
      return;
    }
    if (!isAllowedEmail(form.email)) {
      setError(IAR_EMAIL_ERROR);
      return;
    }
    if (!/^\d{10}$/.test(form.phone.replace(/\s+/g, ''))) {
      setError('PHONE NO MUST BE 10 DIGITS.');
      return;
    }
    if (form.password.length < 6) {
      setError('PASSWORD MUST BE AT LEAST 6 CHARACTERS.');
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
    try {
      if (onSubmit) await onSubmit({ ...form, phone: form.phone.replace(/\s+/g, '') });
      else console.log('Sign up payload:', form);
    } catch (err) {
      setError(String(err?.message || 'SIGN UP FAILED.').toUpperCase());
    }
  };

  return (
    <AuthLayout
      eyebrow="PROFILE // 01"
      title="CREATE PROFILE"
      subtitle="Drop your stats and lock into SIH Sprint 2026."
      footer={
        <>
          ALREADY IN THE SPRINT?{' '}
          <button type="button" className="va-link" onClick={onSwitchToSignIn}>
            LOGIN
          </button>
        </>
      }
    >
      <form className="va-form" onSubmit={handleSubmit} noValidate>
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

        <div className="va-grid-2">
          <label className="va-field">
            <span className="va-label">Branch</span>
            <select
              className="va-input va-select"
              name="branch"
              value={form.branch}
              onChange={handleChange}
            >
              <option value="" disabled>
                Select branch
              </option>
              {BRANCHES.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>

          <label className="va-field">
            <span className="va-label">Sem</span>
            <select
              className="va-input va-select"
              name="semester"
              value={form.semester}
              onChange={handleChange}
            >
              <option value="" disabled>
                Select sem
              </option>
              {SEMESTERS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="va-field">
          <span className="va-label">Gender</span>
          <select
            className="va-input va-select"
            name="gender"
            value={form.gender}
            onChange={handleChange}
          >
            <option value="" disabled>
              Select gender
            </option>
            {GENDERS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </label>

        <label className="va-field">
          <span className="va-label">Phone No</span>
          <input
            className="va-input"
            type="tel"
            name="phone"
            value={form.phone}
            onChange={handleChange}
            placeholder="10-digit number"
            autoComplete="tel"
            inputMode="numeric"
            maxLength={10}
          />
        </label>

        <label className="va-field">
          <span className="va-label">White College Mail ID</span>
          <input
            className="va-input"
            type="email"
            name="email"
            value={form.email}
            onChange={handleChange}
            placeholder="you@college.edu"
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
          ENTER THE SPRINT
        </button>
      </form>
    </AuthLayout>
  );
}
