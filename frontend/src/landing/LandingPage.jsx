import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import markup from './landing.markup.html?raw';
import { initLanding } from './initLanding';
import './landing.css';

/**
 * Clean landing page from iar_sih-landingpage-v2.
 * Auth UI is intentionally excluded — Register routes to React /signup.
 */
export default function LandingPage() {
  const rootRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!rootRef.current) return undefined;

    const cleanup = initLanding({
      onRegister: () => navigate('/signup'),
    });

    return () => {
      if (typeof cleanup === 'function') cleanup();
    };
  }, [navigate]);

  return (
    <div
      className="landing-root"
      ref={rootRef}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
