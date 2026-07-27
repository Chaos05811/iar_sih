import React from 'react';
import { BrowserRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import LandingPage from './landing/LandingPage';
import SignIn from './auth/SignIn';
import SignUp from './auth/SignUp';
import AgentSelect from './agent-select/AgentSelect';
import MainMenu from './dashboard/MainMenu';
import MainPage from './dashboard/MainPage';
import CompetitivePage from './dashboard/CompetitivePage';
import OperativeMarket from './dashboard/OperativeMarket';
import AmbientEffects from './shared/AmbientEffects';

function saveProfile(data) {
  try {
    localStorage.setItem('sihProfile', JSON.stringify(data));
  } catch {
    /* ignore */
  }
}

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
        const hasAgent = localStorage.getItem('sihSelectedAgent');
        navigate(hasAgent ? '/menu' : '/agent-select');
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
        saveProfile(data);
        if (data?.fullName) {
          localStorage.setItem('sihPlayerName', data.fullName);
        }
        navigate('/agent-select');
      }}
    />
  );
}

function AmbientGate() {
  const { pathname } = useLocation();
  const onDashboard =
    pathname.startsWith('/menu') ||
    pathname.startsWith('/home-nested') ||
    pathname.startsWith('/competitive') ||
    pathname.startsWith('/tracks');
  if (onDashboard) return null;
  return <AmbientEffects />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AmbientGate />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/signin" element={<SignInRoute />} />
        <Route path="/signup" element={<SignUpRoute />} />
        <Route path="/agent-select" element={<AgentSelect />} />
        <Route path="/menu" element={<MainMenu />} />
        {/* Standalone / nested routes kept for compatibility */}
        <Route path="/home-nested" element={<MainPage />} />
        <Route path="/competitive" element={<CompetitivePage />} />
        <Route path="/competitive-nested" element={<CompetitivePage isNested />} />
        <Route path="/tracks" element={<OperativeMarket />} />
        <Route path="/tracks-nested" element={<OperativeMarket />} />
      </Routes>
    </BrowserRouter>
  );
}
