import React from 'react';
import { BrowserRouter, Routes, Route, useNavigate } from 'react-router-dom';
import LandingPage from './LandingPage';
import SignIn from './SignIn';
import SignUp from './SignUp';
import Homepage from './components/Homepage';

function SignInRoute() {
  const navigate = useNavigate();
  return (
    <SignIn
      onSwitchToSignUp={() => navigate('/signup')}
      onSubmit={(data) => {
        console.log('Sign in:', data);
        navigate('/home');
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
        // After signing up, redirect to login page
        navigate('/signin');
      }}
    />
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/signin" element={<SignInRoute />} />
        <Route path="/signup" element={<SignUpRoute />} />
        <Route path="/home" element={<Homepage />} />
      </Routes>
    </BrowserRouter>
  );
}
