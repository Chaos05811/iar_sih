import { useState } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "../lib/firebase.js";

export default function AdminLogin({ onSignedIn }) {
  const [email, setEmail] = useState("admin@iar.ac.in");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const normalized = String(email || "").trim().toLowerCase();
      await signInWithEmailAndPassword(auth, normalized, password);
      onSignedIn?.();
    } catch (err) {
      const code = err?.code;
      if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
        setError("Invalid email or password.");
      } else if (code === "auth/too-many-requests") {
        setError("Too many attempts. Try again later.");
      } else {
        setError(err?.message || "Sign in failed.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ap-login-shell">
      <form className="ap-login-card" onSubmit={handleSubmit}>
        <span className="ap-login-eyebrow">// SIH Sprint 2026</span>
        <h1>Admin Access</h1>
        <p className="ap-login-copy">Sign in with an authorized admin account.</p>

        <label className="ap-login-field">
          <span>Email</span>
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>

        <label className="ap-login-field">
          <span>Password</span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>

        {error ? <p className="ap-login-error">{error}</p> : null}

        <button type="submit" className="ap-login-btn" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}
