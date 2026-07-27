import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, useNavigate } from 'react-router-dom';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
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
import { cacheProfile, routeAfterAuth } from './lib/authSession';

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

function SignInRoute() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  return (
    <SignIn
      onSwitchToSignUp={() => navigate('/signup')}
      onSubmit={async (data) => {
        if (busy) return;
        setBusy(true);
        try {
          const email = String(data.identifier || '').trim().toLowerCase();
          await signInWithEmailAndPassword(auth, email, data.password);
          try {
            const me = await api.getMe();
            cacheProfile(me);
            navigate(routeAfterAuth(me));
          } catch (profileError) {
            // Auth account exists but profile was never saved — finish via signup form data path
            if (profileError?.status === 401) {
              throw new Error('ACCOUNT FOUND BUT PROFILE INCOMPLETE. USE CREATE PROFILE TO FINISH SIGNUP.');
            }
            throw profileError;
          }
        } catch (error) {
          const code = error?.code;
          if (code === 'auth/user-not-found' || code === 'auth/invalid-credential') {
            throw new Error('NO ACCOUNT YET. USE CREATE PROFILE TO SIGN UP FIRST.');
          }
          if (code === 'auth/wrong-password' || code === 'auth/invalid-email') {
            throw new Error('INVALID CREDENTIALS.');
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
            // Interrupted earlier signup (Auth user exists, profile missing) — sign in and finish profile.
            if (authError?.code === 'auth/email-already-in-use') {
              await signInWithEmailAndPassword(auth, email, data.password);
            } else {
              throw authError;
            }
          }

          const profile = await upsertProfileFromSignup(data, email);
          cacheProfile(profile);
          navigate(profile?.agentCardId ? routeAfterAuth(profile) : '/agent-select');
        } catch (error) {
          const code = error?.code;
          if (code === 'auth/email-already-in-use') {
            throw new Error('EMAIL ALREADY REGISTERED. SIGN IN INSTEAD.');
          }
          if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
            throw new Error('EMAIL ALREADY REGISTERED. SIGN IN WITH THE CORRECT PASSWORD.');
          }
          throw new Error(error?.message || 'SIGN UP FAILED.');
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AmbientEffects />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/signin" element={<SignInRoute />} />
        <Route path="/signup" element={<SignUpRoute />} />
        <Route path="/agent-select" element={<AgentSelect />} />
        <Route path="/menu" element={<MainMenu />} />
        <Route path="/home-nested" element={<MainPage />} />
        <Route path="/competitive" element={<CompetitivePage />} />
        <Route path="/competitive-nested" element={<CompetitivePage isNested />} />
        <Route path="/tracks" element={<OperativeMarket />} />
        <Route path="/tracks-nested" element={<OperativeMarket />} />
      </Routes>
    </BrowserRouter>
  );
}
