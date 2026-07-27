import React from 'react';
import { BrowserRouter, Routes, Route, useNavigate } from 'react-router-dom';
import Home from './Home';
import SignIn from './SignIn';
import SignUp from './SignUp';
import MainMenu from './MainMenu';
import CompetitivePage from './CompetitivePage';
import OperativeMarket from './OperativeMarket';
import MainPage from './MainPage';

function SignInRoute() {
  const navigate = useNavigate();
  return (
    <SignIn
      onSwitchToSignUp={() => navigate('/signup')}
      onSubmit={(data) => {
        console.log('Sign in:', data);
        navigate('/menu');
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
        navigate('/signin');
      }}
    />
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/signin" element={<SignInRoute />} />
        <Route path="/signup" element={<SignUpRoute />} />
        <Route path="/menu" element={<MainMenu />} />
        <Route path="/competitive" element={<CompetitivePage />} />
        <Route path="/competitive-nested" element={<CompetitivePage isNested={true} />} />
        <Route path="/tracks" element={<OperativeMarket />} />
        <Route path="/tracks-nested" element={<OperativeMarket />} />
        <Route path="/home-nested" element={<MainPage />} />
      </Routes>
    </BrowserRouter>
  );
}
