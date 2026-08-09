import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Routes, Route, useNavigate } from 'react-router-dom';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import LandingPage from './landing/LandingPage';
import SignIn from './auth/SignIn';
import SignUp from './auth/SignUp';
import AgentSelect from './agent-select/AgentSelect';
import MainMenu from './dashboard/MainMenu';
import MainPage from './dashboard/MainPage';
import CompetitivePage from './dashboard/CompetitivePage';
import OperativeMarket from './dashboard/OperativeMarket';
import AmbientEffects from './shared/AmbientEffects';
import { auth } from './lib/firebase';
import { api } from './lib/api';
import { cacheProfile, clearCachedSession, readCachedProfile, routeAfterAuth } from './lib/authSession';
import { seedMyTeamFromProfile } from './dashboard/teamStore';
import { ensureLiveSocket } from './lib/liveTeam';
import { forceEndSession, isSessionRevokedError } from './lib/sessionEnd';
/* === MAINTENANCE CONNECTIONS (remove both after maintenance) === */
import { MAINTENANCE_ENABLED, REGISTRATION_CLOSED } from './maintenance/enabled';
import MaintenancePage from './maintenance/MaintenancePage';
import RegistrationClosedPage from './maintenance/RegistrationClosedPage';
/* === end maintenance imports === */

async function upsertProfileFromSignup(data, email) {
  return api.createProfile({
    name: data.fullName,
    email,
    branch: data.branch,
    sem: Number(data.semester),
    gender: data.gender,
    phone_no: data.phone,
  });
}

async function hydrateSession(firebaseUser) {
  if (!firebaseUser) {
    clearCachedSession();
    return null;
  }
  try {
    // Force refresh so revoked tokens fail promptly after admin delete.
    await firebaseUser.getIdToken(true);
    const me = await api.getMe();
    cacheProfile(me);
    seedMyTeamFromProfile(me);
    return me;
  } catch (error) {
    if (isSessionRevokedError(error) || error?.status === 401) {
      // Auth/profile wiped while client still had a session.
      // Skip during signup (Auth exists, no cached profile yet).
      const hadProfile = Boolean(readCachedProfile()?.email);
      if (hadProfile || isSessionRevokedError(error)) {
        await forceEndSession('/');
      }
    }
    return null;
  }
}

/** Wait for Firebase Auth restore (IndexedDB) before routing. */
function AuthBoot({ children }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      // Unblock UI as soon as Auth knows the user; hydrate profile in background
      setReady(true);
      if (user) {
        // Do not wait for GET /me — open WebSocket immediately for fast squad
        ensureLiveSocket().catch((err) => console.warn('[ws]', err?.message || err));
        hydrateSession(user);
      } else {
        clearCachedSession();
      }
    });
    return unsub;
  }, []);

  if (!ready) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          background: '#05070a',
          color: 'rgba(255,255,255,0.55)',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          letterSpacing: '0.12em',
          fontSize: 12,
        }}
      >
        RESTORING SESSION…
      </div>
    );
  }

  return children;
}

function RequireAuth({ children }) {
  if (!auth.currentUser) {
    return <Navigate to="/signin" replace />;
  }
  return children;
}

function GuestOnly({ children }) {
  if (auth.currentUser) {
    const profile = readCachedProfile();
    const dest = profile
      ? routeAfterAuth({
          agentCardId: profile.agentCardId,
          role: profile.role,
        })
      : '/agent-select';
    return <Navigate to={dest} replace />;
  }
  return children;
}

function SignInRoute() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  return (
    <SignIn
      registrationClosed={REGISTRATION_CLOSED}
      onSwitchToSignUp={() => navigate('/signup')}
      onResetPassword={async (email) => {
        try {
          await sendPasswordResetEmail(auth, email);
        } catch (error) {
          const code = error?.code;
          if (code === 'auth/invalid-email') {
            throw new Error('ENTER A VALID COLLEGE MAIL ID.');
          }
          if (code === 'auth/too-many-requests') {
            throw new Error('TOO MANY ATTEMPTS. WAIT A MOMENT AND TRY AGAIN.');
          }
          // Enumeration protection / missing user: still show success in UI by resolving.
          // Only surface hard failures; user-not-found is treated as soft-success below.
          if (code === 'auth/user-not-found') {
            return;
          }
          throw new Error(error?.message || 'COULD NOT SEND RESET EMAIL.');
        }
      }}
      onSubmit={async (data) => {
        if (busy) return;
        setBusy(true);
        try {
          const email = String(data.identifier || '').trim().toLowerCase();
          await signInWithEmailAndPassword(auth, email, data.password);
          try {
            const me = await api.getMe();
            cacheProfile(me);
            seedMyTeamFromProfile(me);
            navigate(routeAfterAuth(me));
          } catch (profileError) {
            if (profileError?.status === 401) {
              throw new Error('ACCOUNT FOUND BUT PROFILE INCOMPLETE. USE CREATE PROFILE TO FINISH SIGNUP.');
            }
            throw profileError;
          }
        } catch (error) {
          const code = error?.code;
          if (code === 'auth/user-not-found') {
            throw new Error('NO ACCOUNT YET. USE CREATE PROFILE TO SIGN UP FIRST.');
          }
          if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
            throw new Error('INVALID EMAIL OR PASSWORD. TRY AGAIN OR RESET YOUR PASSWORD.');
          }
          if (code === 'auth/invalid-email') {
            throw new Error('ENTER A VALID COLLEGE MAIL ID.');
          }
          if (code === 'auth/too-many-requests') {
            throw new Error('TOO MANY ATTEMPTS. WAIT A MOMENT AND TRY AGAIN.');
          }
          throw new Error(error?.message || 'SIGN IN FAILED.');
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}

function SignUpRoute() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  return (
    <SignUp
      onSwitchToSignIn={() => navigate('/signin')}
      onSubmit={async (data) => {
        if (busy) return;
        setBusy(true);
        try {
          const email = String(data.email || '').trim().toLowerCase();
          try {
            await createUserWithEmailAndPassword(auth, email, data.password);
          } catch (authError) {
            if (authError?.code !== 'auth/email-already-in-use') {
              throw authError;
            }

            // Firebase account exists — only finish signup if Firestore profile is missing.
            try {
              await signInWithEmailAndPassword(auth, email, data.password);
            } catch {
              throw new Error('EMAIL ALREADY REGISTERED. SIGN IN INSTEAD.');
            }

            try {
              await api.getMe();
              await signOut(auth);
              throw new Error('EMAIL ALREADY REGISTERED. SIGN IN INSTEAD.');
            } catch (meError) {
              if (meError?.message?.includes('EMAIL ALREADY REGISTERED')) {
                throw meError;
              }
              if (meError?.status !== 401) {
                await signOut(auth).catch(() => {});
                throw meError;
              }
              // 401: auth ok, no profile yet — allow createProfile below
            }
          }

          const profile = await upsertProfileFromSignup(data, email);
          cacheProfile(profile);
          seedMyTeamFromProfile(profile);
          navigate(profile?.agentCardId ? routeAfterAuth(profile) : '/agent-select');
        } catch (error) {
          const code = error?.code;
          if (
            code === 'auth/email-already-in-use' ||
            String(error?.message || '').includes('EMAIL ALREADY REGISTERED')
          ) {
            throw new Error('EMAIL ALREADY REGISTERED. SIGN IN INSTEAD.');
          }
          if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
            throw new Error('EMAIL ALREADY REGISTERED. SIGN IN INSTEAD.');
          }
          if (error?.status === 409) {
            throw new Error('EMAIL ALREADY REGISTERED. SIGN IN INSTEAD.');
          }
          throw new Error(error?.message || 'SIGN UP FAILED.');
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}

/** Logged-in visitors land on home; guests see the marketing page. */
function RootRoute() {
  if (auth.currentUser) {
    return <Navigate to="/menu" replace />;
  }
  return <LandingPage />;
}

export default function App() {
  /* === MAINTENANCE GATE (connection #2) — delete this whole if-block to go live === */
  if (MAINTENANCE_ENABLED) {
    return (
      <BrowserRouter>
        <Routes>
          <Route path="*" element={<MaintenancePage />} />
        </Routes>
      </BrowserRouter>
    );
  }
  /* === end maintenance gate === */

  return (
    <BrowserRouter>
      <AmbientEffects />
      <AuthBoot>
        <Routes>
          <Route path="/" element={<RootRoute />} />
          <Route path="/landing" element={<LandingPage />} />
          <Route
            path="/signin"
            element={
              <GuestOnly>
                <SignInRoute />
              </GuestOnly>
            }
          />
          <Route
            path="/signup"
            element={
              <GuestOnly>
                {REGISTRATION_CLOSED ? <RegistrationClosedPage /> : <SignUpRoute />}
              </GuestOnly>
            }
          />
          <Route
            path="/agent-select"
            element={
              <RequireAuth>
                <AgentSelect />
              </RequireAuth>
            }
          />
          <Route
            path="/menu"
            element={
              <RequireAuth>
                <MainMenu />
              </RequireAuth>
            }
          />
          <Route path="/home-nested" element={<MainPage />} />
          <Route path="/competitive" element={<CompetitivePage />} />
          <Route path="/competitive-nested" element={<CompetitivePage isNested />} />
          <Route path="/tracks" element={<OperativeMarket />} />
          <Route path="/tracks-nested" element={<OperativeMarket />} />
        </Routes>
      </AuthBoot>
    </BrowserRouter>
  );
}
