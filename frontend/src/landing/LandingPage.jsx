import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import markup from './landing.markup.html?raw';
import { initLanding } from './initLanding';
import { auth } from '../lib/firebase';
import './landing.css';

/**
 * Clean landing page from iar_sih-landingpage-v2.
 * Auth UI is intentionally excluded — Register routes to React /signup.
 * Logged-in visitors can return to home via the nav CTA.
 */
export default function LandingPage() {
  const rootRef = useRef(null);
  const navigate = useNavigate();
  const isSignedIn = Boolean(auth.currentUser);

  useEffect(() => {
    if (!rootRef.current) return undefined;

    const cleanup = initLanding({
      onRegister: () => navigate(isSignedIn ? '/menu' : '/signup'),
      registerLabel: isSignedIn ? 'Home' : null,
    });

    return () => {
      if (typeof cleanup === 'function') cleanup();
    };
  }, [navigate, isSignedIn]);

  return (
    <div
      className="landing-root"
      ref={rootRef}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
