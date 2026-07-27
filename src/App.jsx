import React from 'react';
import { BrowserRouter, Routes, Route, useNavigate } from 'react-router-dom';
import LandingPage from './landing/LandingPage';
import SignIn from './auth/SignIn';
import SignUp from './auth/SignUp';
import AgentSelect from './agent-select/AgentSelect';
import AmbientEffects from './shared/AmbientEffects';

function SignInRoute() {
  const navigate = useNavigate();
  return (
    <SignIn
      onSwitchToSignUp={() => navigate('/signup')}
      onSubmit={(data) => {
        console.log('Sign in:', data);
        if (data?.identifier) {
          localStorage.setItem('sihPlayerName', String(data.identifier).split('@')[0]);
        }
        navigate('/agent-select');
      }}
    />
  );
}

function SignUpRoute() {
  const navigate = useNavigate();
  return (
    <SignUp
      onSwitchToSignIn={() => navigate('/signin')}
      onSubmit={(data) => {
        console.log('Sign up:', data);
        if (data?.fullName) {
          localStorage.setItem('sihPlayerName', data.fullName);
        }
        navigate('/agent-select');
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
      </Routes>
    </BrowserRouter>
  );
}
