import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import './ambient.css';
import { api } from '../lib/api';
import resultsMusic from '../dashboard/assets/bia-we-on-go.mp3';

const MUTE_KEY = 'sihAudioMuted';
const DEFAULT_MUSIC = '/bgmusicvalo.m4a';

/**
 * App-wide custom cursor + background music.
 * Stays mounted across all routes so the track never restarts/stops on navigation.
 * Default loop until results are declared, then BIA — We On Go.
 */
export default function AmbientEffects() {
  const ringRef = useRef(null);
  const audioRef = useRef(null);
  const { pathname } = useLocation();
  const onDashboard =
    pathname.startsWith('/menu') ||
    pathname.startsWith('/home-nested') ||
    pathname.startsWith('/competitive') ||
    pathname.startsWith('/tracks');
  // Auth forms need the native cursor — custom ring was hiding the OS pointer
  const onAuth = pathname === '/signin' || pathname === '/signup';

  const [muted, setMuted] = useState(false);
  const [resultsDeclared, setResultsDeclared] = useState(false);
  const playingRef = useRef(false);
  const trackSrc = resultsDeclared ? resultsMusic : DEFAULT_MUSIC;

  // Custom cursor — landing + app chrome; disabled on auth for visibility
  useEffect(() => {
    const fine = window.matchMedia('(pointer:fine)').matches;
    if (onAuth || !fine) {
      document.body.classList.remove('cursor-ready', 'cursor-hover');
      return undefined;
    }
    if (!ringRef.current) return undefined;

    const ring = ringRef.current;
    document.body.classList.add('cursor-ready');

    let mx = window.innerWidth / 2;
    let my = window.innerHeight / 2;
    let rx = mx;
    let ry = my;
    let rafId = 0;

    const onMove = (e) => {
      mx = e.clientX;
      my = e.clientY;
    };

    const tick = () => {
      rx += (mx - rx) * 0.32;
      ry += (my - ry) * 0.32;
      ring.style.transform = `translate(${rx}px,${ry}px) translate(-50%,-50%)`;
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    const onOver = (e) => {
      if (e.target.closest('a, button, .hoverable, input, textarea, label')) {
        document.body.classList.add('cursor-hover');
      }
    };
    const onOut = (e) => {
      if (e.target.closest('a, button, .hoverable, input, textarea, label')) {
        document.body.classList.remove('cursor-hover');
      }
    };
    const onDown = (e) => {
      const p = document.createElement('div');
      p.className = 'cursor-pulse';
      p.style.transform = `translate(${e.clientX}px,${e.clientY}px) translate(-50%,-50%)`;
      document.body.appendChild(p);
      setTimeout(() => p.remove(), 520);
    };

    window.addEventListener('mousemove', onMove);
    document.addEventListener('mouseover', onOver);
    document.addEventListener('mouseout', onOut);
    document.addEventListener('mousedown', onDown);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseover', onOver);
      document.removeEventListener('mouseout', onOut);
      document.removeEventListener('mousedown', onDown);
      document.body.classList.remove('cursor-ready', 'cursor-hover');
    };
  }, [onAuth]);

  useEffect(() => {
    let cancelled = false;
    const pull = async () => {
      try {
        const settings = await api.getAppSettings();
        if (!cancelled) setResultsDeclared(Boolean(settings?.resultsDeclared));
      } catch {
        if (!cancelled) setResultsDeclared(false);
      }
    };
    void pull();
    const timer = setInterval(pull, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  // Start / resume music from the beginning on each page load (refresh).
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return undefined;

    audio.loop = true;
    audio.currentTime = 0;

    if (muted) {
      audio.pause();
      playingRef.current = false;
      return undefined;
    }

    const events = ['click', 'touchstart', 'scroll', 'mousemove', 'keydown'];

    const tryPlay = () => {
      if (muted) return;
      if (!audio.paused) {
        playingRef.current = true;
        return;
      }
      const promise = audio.play();
      if (promise && typeof promise.then === 'function') {
        promise
          .then(() => {
            playingRef.current = true;
            events.forEach((evt) => window.removeEventListener(evt, tryPlay));
          })
          .catch(() => {});
      }
    };

    tryPlay();
    events.forEach((evt) => window.addEventListener(evt, tryPlay, { passive: true }));
    return () => events.forEach((evt) => window.removeEventListener(evt, tryPlay));
  }, [muted, trackSrc]);

  const toggleMute = (e) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio) return;

    if (audio.paused || muted) {
      audio
        .play()
        .then(() => {
          playingRef.current = true;
          setMuted(false);
          localStorage.setItem(MUTE_KEY, 'false');
        })
        .catch(() => {});
    } else {
      audio.pause();
      playingRef.current = false;
      setMuted(true);
      localStorage.setItem(MUTE_KEY, 'true');
    }
  };

  return (
    <>
      <audio ref={audioRef} src={trackSrc} loop preload="auto" autoPlay />

      <div className={`audio-dock${onDashboard ? ' audio-dock--dash' : ''}`}>
        <button
          type="button"
          className="audio-toggle hoverable"
          aria-label={muted ? 'Unmute music' : 'Mute music'}
          aria-pressed={!muted}
          onClick={toggleMute}
          title={muted ? 'Music off' : 'Music on'}
        >
          {!muted ? (
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <line x1="23" x2="17" y1="9" y2="15" />
              <line x1="17" x2="23" y1="9" y2="15" />
            </svg>
          )}
        </button>
      </div>

      <div
        className="cursor-ring"
        ref={ringRef}
        aria-hidden="true"
        style={onAuth ? { display: 'none' } : undefined}
      >
        <span className="cr-tick top" />
        <span className="cr-tick bottom" />
        <span className="cr-tick left" />
        <span className="cr-tick right" />
        <span className="cr-circle" />
      </div>
    </>
  );
}
