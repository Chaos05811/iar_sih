import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import bodyHTML from './home-body.html?raw';
import './home.css';

/**
 * This mirrors the original index.html 1:1 (markup + styles copied verbatim)
 * with the inline <script> re-implemented as a React effect so it plays
 * nicely with mount/unmount and React Router.
 */
export default function Home() {
  const navigate = useNavigate();
  const rootRef = useRef(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const EVENT_DATE = new Date('2026-09-19T09:00:00+05:30');

    // ---------------- Preloader ----------------
    const preloader = root.querySelector('#preloader');
    const fill = root.querySelector('#preloaderFill');
    const status = root.querySelector('#preloaderStatus');
    const statusMsgs = ['INITIALIZING BRIEFING…', 'LOADING OPERATIVE FILE…', 'READY.'];
    let preloaderTimer = null;
    let hideTimer = null;

    function hidePreloader() {
      preloader.classList.add('is-hidden');
      hideTimer = setTimeout(() => {
        preloader.style.display = 'none';
      }, 550);
    }

    if (reducedMotion) {
      hidePreloader();
    } else {
      let pct = 0;
      let msgIdx = 0;
      status.textContent = statusMsgs[0];
      preloaderTimer = setInterval(() => {
        pct += Math.random() * 18 + 8;
        if (pct >= 100) {
          pct = 100;
          fill.style.width = pct + '%';
          status.textContent = statusMsgs[2];
          clearInterval(preloaderTimer);
          hideTimer = setTimeout(hidePreloader, 320);
          return;
        }
        fill.style.width = pct + '%';
        if (pct > 40 && msgIdx === 0) {
          msgIdx = 1;
          status.textContent = statusMsgs[1];
        }
      }, 130);
    }

    // ---------------- Custom cursor ----------------
    const isFinePointer = window.matchMedia('(pointer:fine)').matches;
    let rafId = null;
    let onMouseMove = null;
    let onMouseOver = null;
    let onMouseOut = null;
    let onMouseDown = null;

    if (isFinePointer) {
      document.body.classList.add('cursor-ready');
      const dot = root.querySelector('#cursorDot');
      const ring = root.querySelector('#cursorRing');
      let mx = window.innerWidth / 2;
      let my = window.innerHeight / 2;
      let rx = mx;
      let ry = my;

      onMouseMove = (e) => {
        mx = e.clientX;
        my = e.clientY;
        dot.style.transform = `translate(${mx}px,${my}px) translate(-50%,-50%)`;
      };
      window.addEventListener('mousemove', onMouseMove);

      const raf = () => {
        rx += (mx - rx) * 0.18;
        ry += (my - ry) * 0.18;
        ring.style.transform = `translate(${rx}px,${ry}px) translate(-50%,-50%)`;
        rafId = requestAnimationFrame(raf);
      };
      rafId = requestAnimationFrame(raf);

      onMouseOver = (e) => {
        if (e.target.closest('a, button, .hoverable, input, textarea')) {
          document.body.classList.add('cursor-hover');
        }
      };
      onMouseOut = (e) => {
        if (e.target.closest('a, button, .hoverable, input, textarea')) {
          document.body.classList.remove('cursor-hover');
        }
      };
      document.addEventListener('mouseover', onMouseOver);
      document.addEventListener('mouseout', onMouseOut);

      onMouseDown = (e) => {
        const p = document.createElement('div');
        p.className = 'cursor-pulse';
        p.style.transform = `translate(${e.clientX}px,${e.clientY}px) translate(-50%,-50%)`;
        document.body.appendChild(p);
        setTimeout(() => p.remove(), 520);
      };
      document.addEventListener('mousedown', onMouseDown);
    }

    // ---------------- Countdown ----------------
    const elDays = root.querySelector('#cdDays');
    const elHours = root.querySelector('#cdHours');
    const elMins = root.querySelector('#cdMins');
    const elSecs = root.querySelector('#cdSecs');

    function pad(n) {
      return String(n).padStart(2, '0');
    }

    function tickCountdown() {
      let diff = EVENT_DATE.getTime() - Date.now();
      if (diff < 0) diff = 0;
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      elDays.textContent = pad(d);
      elHours.textContent = pad(h);
      elMins.textContent = pad(m);
      elSecs.textContent = pad(s);
    }
    tickCountdown();
    const countdownTimer = setInterval(tickCountdown, 1000);

    // ---------------- Scroll reveals + stat bars ----------------
    const revealTargets = root.querySelectorAll('.feature-tile, .agent-card');
    let io = null;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible');
              if (entry.target.classList.contains('agent-card')) {
                entry.target.querySelectorAll('.stat-fill').forEach((bar) => {
                  bar.style.width = bar.getAttribute('data-value') + '%';
                });
              }
              io.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.2 }
      );
      revealTargets.forEach((t) => io.observe(t));
    } else {
      revealTargets.forEach((t) => t.classList.add('is-visible'));
      root.querySelectorAll('.stat-fill').forEach((bar) => {
        bar.style.width = bar.getAttribute('data-value') + '%';
      });
    }

    // ---------------- Wire "Register" CTAs to the real sign-up route ----------------
    const registerLinks = root.querySelectorAll('a[href="#register"]');
    const onRegisterClick = (e) => {
      e.preventDefault();
      navigate('/signup');
    };
    registerLinks.forEach((link) => link.addEventListener('click', onRegisterClick));

    return () => {
      if (preloaderTimer) clearInterval(preloaderTimer);
      if (hideTimer) clearTimeout(hideTimer);
      clearInterval(countdownTimer);
      if (rafId) cancelAnimationFrame(rafId);
      if (onMouseMove) window.removeEventListener('mousemove', onMouseMove);
      if (onMouseOver) document.removeEventListener('mouseover', onMouseOver);
      if (onMouseOut) document.removeEventListener('mouseout', onMouseOut);
      if (onMouseDown) document.removeEventListener('mousedown', onMouseDown);
      if (io) io.disconnect();
      registerLinks.forEach((link) => link.removeEventListener('click', onRegisterClick));
      document.body.classList.remove('cursor-ready', 'cursor-hover');
    };
  }, [navigate]);

  return <div ref={rootRef} dangerouslySetInnerHTML={{ __html: bodyHTML }} />;
}
