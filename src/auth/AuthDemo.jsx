import React, { useState } from 'react';
import SignIn from './SignIn';
import SignUp from './SignUp';

/**
 * Quick local preview — toggles between SignIn and SignUp.
 * Once you have routing (react-router-dom) set up, replace this
 * with actual routes, e.g.:
 *   <Route path="/signin" element={<SignIn onSwitchToSignUp={() => navigate('/signup')} />} />
 *   <Route path="/signup" element={<SignUp onSwitchToSignIn={() => navigate('/signin')} />} />
 */
export default function AuthDemo() {
  const [mode, setMode] = useState('signin');

  return mode === 'signin' ? (
    <SignIn onSwitchToSignUp={() => setMode('signup')} />
  ) : (
    <SignUp onSwitchToSignIn={() => setMode('signin')} />
  );
}
