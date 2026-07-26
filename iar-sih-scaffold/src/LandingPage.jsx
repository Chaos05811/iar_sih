import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import './landing.css';

export default function LandingPage() {
  const navigate = useNavigate();
  const preloaderRef = useRef(null);
  const fillRef = useRef(null);
  const statusRef = useRef(null);
  const agentCardRef = useRef(null);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const EVENT_DATE = new Date('2026-09-19T09:00:00+05:30');

    /* ---- PRELOADER ---- */
    const preloader = preloaderRef.current;
    const fill = fillRef.current;
    const status = statusRef.current;
    const statusMsgs = ['INITIALIZING BRIEFING…', 'LOADING OPERATIVE FILE…', 'READY.'];

    function hidePreloader() {
      preloader.classList.add('is-hidden');
      setTimeout(() => { preloader.style.display = 'none'; }, 550);
    }

    if (reducedMotion) {
      hidePreloader();
    } else {
      let pct = 0;
      let msgIdx = 0;
      status.textContent = statusMsgs[0];
      const iv = setInterval(() => {
        pct += Math.random() * 18 + 8;
        if (pct >= 100) {
          pct = 100;
          fill.style.width = pct + '%';
          status.textContent = statusMsgs[2];
          clearInterval(iv);
          setTimeout(hidePreloader, 320);
          return;
        }
        fill.style.width = pct + '%';
        if (pct > 40 && msgIdx === 0) { msgIdx = 1; status.textContent = statusMsgs[1]; }
      }, 130);
    }

    /* ---- CUSTOM CURSOR ---- */
    const isFinePointer = window.matchMedia('(pointer:fine)').matches;
    let rafId;
    if (isFinePointer) {
      document.body.classList.add('cursor-ready');
      const dot = document.getElementById('cursorDot');
      const ring = document.getElementById('cursorRing');
      let mx = window.innerWidth / 2, my = window.innerHeight / 2;
      let rx = mx, ry = my;

      const onMove = (e) => { mx = e.clientX; my = e.clientY; dot.style.transform = `translate(${mx}px,${my}px) translate(-50%,-50%)`; };
      window.addEventListener('mousemove', onMove);

      function raf() {
        rx += (mx - rx) * 0.18;
        ry += (my - ry) * 0.18;
        ring.style.transform = `translate(${rx}px,${ry}px) translate(-50%,-50%)`;
        rafId = requestAnimationFrame(raf);
      }
      raf();

      const onOver = (e) => { if (e.target.closest('a, button, .hoverable, input, textarea')) document.body.classList.add('cursor-hover'); };
      const onOut = (e) => { if (e.target.closest('a, button, .hoverable, input, textarea')) document.body.classList.remove('cursor-hover'); };
      const onDown = (e) => {
        const p = document.createElement('div');
        p.className = 'cursor-pulse';
        p.style.transform = `translate(${e.clientX}px,${e.clientY}px) translate(-50%,-50%)`;
        document.body.appendChild(p);
        setTimeout(() => { p.remove(); }, 520);
      };

      document.addEventListener('mouseover', onOver);
      document.addEventListener('mouseout', onOut);
      document.addEventListener('mousedown', onDown);

      // Cleanup stored for later
      window.__cursorCleanup = () => {
        window.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseover', onOver);
        document.removeEventListener('mouseout', onOut);
        document.removeEventListener('mousedown', onDown);
        cancelAnimationFrame(rafId);
        document.body.classList.remove('cursor-ready', 'cursor-hover');
      };
    }

    /* ---- COUNTDOWN ---- */
    const elDays = document.getElementById('cdDays');
    const elHours = document.getElementById('cdHours');
    const elMins = document.getElementById('cdMins');
    const elSecs = document.getElementById('cdSecs');

    function pad(n) { return String(n).padStart(2, '0'); }

    function tickCountdown() {
      let diff = EVENT_DATE.getTime() - Date.now();
      if (diff < 0) diff = 0;
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      if (elDays) elDays.textContent = pad(d);
      if (elHours) elHours.textContent = pad(h);
      if (elMins) elMins.textContent = pad(m);
      if (elSecs) elSecs.textContent = pad(s);
    }
    tickCountdown();
    const countdownIv = setInterval(tickCountdown, 1000);

    /* ---- SCROLL REVEALS + STAT BARS ---- */
    const revealTargets = document.querySelectorAll('.feature-tile, .agent-card');
    let io;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver((entries) => {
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
      }, { threshold: 0.2 });
      revealTargets.forEach((t) => io.observe(t));
    } else {
      revealTargets.forEach((t) => t.classList.add('is-visible'));
      document.querySelectorAll('.stat-fill').forEach((bar) => {
        bar.style.width = bar.getAttribute('data-value') + '%';
      });
    }

    return () => {
      clearInterval(countdownIv);
      if (io) io.disconnect();
      if (window.__cursorCleanup) { window.__cursorCleanup(); delete window.__cursorCleanup; }
    };
  }, []);

  const handleRegister = (e) => {
    e.preventDefault();
    navigate('/signup');
  };

  return (
    <>
      {/* ===== PRELOADER ===== */}
      <div className="preloader" id="preloader" ref={preloaderRef}>
        <div className="preloader-inner">
          <div className="preloader-logo">SIH<span>//</span>SPRINT 2026</div>
          <div className="preloader-bar"><div className="preloader-fill" id="preloaderFill" ref={fillRef}></div></div>
          <div className="preloader-status" id="preloaderStatus" ref={statusRef}>INITIALIZING BRIEFING…</div>
        </div>
      </div>

      {/* ===== CUSTOM CURSOR ===== */}
      <div className="cursor-dot" id="cursorDot"></div>
      <div className="cursor-ring" id="cursorRing">
        <span className="cr-line cr-h"></span>
        <span className="cr-line cr-v"></span>
        <span className="cr-corner tl"></span>
        <span className="cr-corner tr"></span>
        <span className="cr-corner bl"></span>
        <span className="cr-corner br"></span>
      </div>

      {/* ===== BACKGROUND ===== */}
      <div className="bg">
        <div className="bg-base"></div>
        <div className="bg-wall bg-wall-left"></div>
        <div className="bg-wall bg-wall-right"></div>
        <div className="bg-shaft"></div>
        <div className="bg-grid"></div>
        <div className="bg-noise"></div>
        <div className="bg-scan"></div>
        <div className="bg-dust" aria-hidden="true">
          <span></span><span></span><span></span><span></span><span></span><span></span>
        </div>
        <div className="corner-flag cf-tl"></div>
        <div className="corner-flag cf-br"></div>
      </div>

      {/* ===== NAVBAR ===== */}
      <header className="navbar">
        <a href="#top" className="brand hoverable">
          <span className="brand-mark">S</span>
          <span className="brand-text">SIH SPRINT<small>// CAMPUS HACKATHON 2026</small></span>
        </a>
        <nav className="nav-links">
          <a href="#about">About</a>
          <a href="#tracks">Tracks</a>
          <a href="#register" className="btn btn-primary btn-sm" onClick={handleRegister}>Register</a>
        </nav>
      </header>

      <div className="ticker" aria-hidden="true">
        <div className="ticker-track">
          <span>// REGISTRATIONS OPEN&nbsp;&nbsp;&nbsp;•&nbsp;&nbsp;&nbsp;24-HOUR BUILD SPRINT&nbsp;&nbsp;&nbsp;•&nbsp;&nbsp;&nbsp;ALL BRANCHES &amp; YEARS WELCOME&nbsp;&nbsp;&nbsp;•&nbsp;&nbsp;&nbsp;TOP TEAMS ADVANCE TO SMART INDIA HACKATHON 2026&nbsp;&nbsp;&nbsp;•&nbsp;&nbsp;&nbsp;BUILD. PITCH. DEPLOY.&nbsp;&nbsp;&nbsp;•&nbsp;&nbsp;&nbsp;</span>
          <span>// REGISTRATIONS OPEN&nbsp;&nbsp;&nbsp;•&nbsp;&nbsp;&nbsp;24-HOUR BUILD SPRINT&nbsp;&nbsp;&nbsp;•&nbsp;&nbsp;&nbsp;ALL BRANCHES &amp; YEARS WELCOME&nbsp;&nbsp;&nbsp;•&nbsp;&nbsp;&nbsp;TOP TEAMS ADVANCE TO SMART INDIA HACKATHON 2026&nbsp;&nbsp;&nbsp;•&nbsp;&nbsp;&nbsp;BUILD. PITCH. DEPLOY.&nbsp;&nbsp;&nbsp;•&nbsp;&nbsp;&nbsp;</span>
        </div>
      </div>

      <div className="page" id="top">

        {/* ===== HERO ===== */}
        <section className="hero" id="home">
          <div className="wrap hero-grid">

            <div className="hero-left">
              <div className="eyebrow reveal is-visible">CAMPUS INTERNAL HACKATHON — BRIEFING 01</div>

              <h1 className="hero-title">
                <div className="row"><span>SIH</span></div>
                <div className="row"><span className="accent">SPRINT</span><span className="slash">//</span><span>2026</span></div>
              </h1>

              <p className="hero-tag reveal is-visible reveal-delay-1">
                The on-campus qualifier for <b>Smart India Hackathon 2026</b>. One night, real government
                &amp; industry problem statements, and a straight shot at representing your college on the
                national stage. Squad up.
              </p>

              <div className="hero-cta reveal is-visible reveal-delay-2">
                <a href="#register" className="btn btn-primary hoverable" onClick={handleRegister}>Register Your Squad</a>
                <a href="#about" className="btn btn-ghost hoverable">View Briefing</a>
              </div>

              <div className="hero-meta reveal is-visible reveal-delay-3">
                <div className="meta-item">
                  <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="1"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>
                  <div><div className="m-label">Date</div><div className="m-value">19–20 SEP 2026</div></div>
                </div>
                <div className="meta-item">
                  <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s7-7.4 7-12.6A7 7 0 0 0 5 9.4C5 14.6 12 22 12 22Z"/><circle cx="12" cy="9" r="2.4"/></svg>
                  <div><div className="m-label">Venue</div><div className="m-value">MAIN AUDITORIUM</div></div>
                </div>
                <div className="meta-item">
                  <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M2.5 20c.6-3.6 3.3-6 6.5-6s5.9 2.4 6.5 6"/><circle cx="17" cy="8.5" r="2.4"/><path d="M16 14.2c2.5.4 4.4 2.5 4.9 5.8"/></svg>
                  <div><div className="m-label">Squad Size</div><div className="m-value">UP TO 6 OPERATIVES</div></div>
                </div>
              </div>

              <div className="countdown reveal is-visible reveal-delay-3">
                <div className="countdown-label">Mission Starts In</div>
                <div className="countdown-digits">
                  <div className="cd-block"><span id="cdDays">00</span><small>Days</small></div>
                  <div className="cd-sep">:</div>
                  <div className="cd-block"><span id="cdHours">00</span><small>Hrs</small></div>
                  <div className="cd-sep">:</div>
                  <div className="cd-block"><span id="cdMins">00</span><small>Min</small></div>
                  <div className="cd-sep">:</div>
                  <div className="cd-block"><span id="cdSecs">00</span><small>Sec</small></div>
                </div>
              </div>
            </div>

            {/* SIGNATURE: Agent Card */}
            <div className="hero-right">
              <div className="agent-card" id="agentCard" ref={agentCardRef}>
                <div className="ac-head">
                  <span className="ac-eyebrow">Operative File</span>
                  <span className="ac-id">NO. 2026-01</span>
                </div>

                <div className="ac-figure">
                  <div className="ring"></div>
                  <svg className="operator-svg" viewBox="0 0 200 260" aria-hidden="true">
                    <defs>
                      <linearGradient id="opGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#3CE7D4"/>
                        <stop offset="100%" stopColor="#FF3B54"/>
                      </linearGradient>
                    </defs>
                    <circle cx="100" cy="52" r="29" fill="none" stroke="url(#opGrad)" strokeWidth="2"/>
                    <line x1="100" y1="81" x2="100" y2="98" stroke="url(#opGrad)" strokeWidth="2"/>
                    <path d="M40 246 L54 122 Q100 96 146 122 L160 246" fill="none" stroke="url(#opGrad)" strokeWidth="2" strokeLinejoin="round"/>
                    <path d="M80 100 Q100 116 120 100" fill="none" stroke="url(#opGrad)" strokeWidth="1.6"/>
                    <path d="M52 126 L36 148 L57 154" fill="none" stroke="url(#opGrad)" strokeWidth="1.4"/>
                    <path d="M148 126 L164 148 L143 154" fill="none" stroke="url(#opGrad)" strokeWidth="1.4"/>
                    <line x1="80" y1="146" x2="80" y2="206" stroke="url(#opGrad)" strokeWidth="1" opacity="0.55"/>
                    <line x1="120" y1="146" x2="120" y2="206" stroke="url(#opGrad)" strokeWidth="1" opacity="0.55"/>
                    <path d="M68 156 L132 156" stroke="url(#opGrad)" strokeWidth="1" opacity="0.55"/>
                    <path d="M70 176 L130 176" stroke="url(#opGrad)" strokeWidth="1" opacity="0.4"/>
                  </svg>
                  <div className="ac-scan"></div>
                </div>

                <div className="ac-class">
                  <div className="cn">You</div>
                  <div className="cs">Class: Innovator</div>
                </div>

                <div className="ac-stats">
                  <div className="stat-row">
                    <span className="sl">Innovation</span>
                    <div className="stat-bar"><div className="stat-fill" data-value="88"></div></div>
                    <span className="sv">88</span>
                  </div>
                  <div className="stat-row">
                    <span className="sl">Speed</span>
                    <div className="stat-bar"><div className="stat-fill" data-value="92"></div></div>
                    <span className="sv">92</span>
                  </div>
                  <div className="stat-row">
                    <span className="sl">Impact</span>
                    <div className="stat-bar"><div className="stat-fill" data-value="80"></div></div>
                    <span className="sv">80</span>
                  </div>
                  <div className="stat-row">
                    <span className="sl">Teamwork</span>
                    <div className="stat-bar"><div className="stat-fill" data-value="95"></div></div>
                    <span className="sv">95</span>
                  </div>
                </div>

                <div className="ac-status">
                  <span className="dot"></span>
                  <span>Status: Ready To Deploy</span>
                </div>
              </div>
            </div>

          </div>
        </section>

        {/* ===== ABOUT ===== */}
        <section className="about" id="about">
          <div className="wrap">
            <div className="about-top reveal">
              <div className="eyebrow">About</div>
              <h2 className="about-title">About <span className="accent">SIH Sprint</span> 2026</h2>
              <p className="about-copy">
                <b>SIH Sprint</b> is our campus's internal round of the <b>Smart India Hackathon</b> —
                the Government of India's nationwide innovation initiative run by the Ministry of
                Education's Innovation Cell and AICTE. Before any team can represent our college at the
                national stage, they earn it here first.
              </p>
              <p className="about-copy">
                Open to every branch and every year, teams of up to six get one continuous build sprint
                to take a real problem statement — pulled from the same domains national SIH tackles,
                think healthcare, agriculture, smart cities, fintech, and sustainability — from idea to
                working prototype. Faculty and industry mentors are on the floor throughout, and a
                judging panel picks the squads who move forward to represent us at SIH 2026 nationals.
              </p>
            </div>

            <div className="feature-grid" id="tracks">
              <div className="feature-tile reveal">
                <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>
                <h3>24-Hour Build Sprint</h3>
                <p>One continuous stretch from problem statement to working demo. No breaks in the mission clock.</p>
              </div>
              <div className="feature-tile reveal reveal-delay-1">
                <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.2"/><circle cx="12" cy="12" r="0.6" fill="currentColor"/></svg>
                <h3>Real Problem Statements</h3>
                <p>Pulled from the same government and industry domains national SIH runs on — not toy prompts.</p>
              </div>
              <div className="feature-tile reveal reveal-delay-2">
                <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M2.5 20c.6-3.6 3.3-6 6.5-6s5.9 2.4 6.5 6"/><path d="M16 4.2a3.2 3.2 0 0 1 0 6.2M19.5 20c-.4-2.6-1.7-4.5-3.5-5.5"/></svg>
                <h3>Mentor Support</h3>
                <p>Faculty and industry mentors circulate all night to help you scope, build, and pitch.</p>
              </div>
              <div className="feature-tile reveal reveal-delay-3">
                <svg viewBox="0 0 24 24" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 3v18"/><path d="M5 4h13l-3 4 3 4H5"/></svg>
                <h3>Gateway to SIH Nationals</h3>
                <p>Winning squads are nominated to carry our college's flag at Smart India Hackathon 2026.</p>
              </div>
            </div>
          </div>
        </section>

        {/* ===== FOOTER ===== */}
        <footer className="footer">
          <div className="footer-left"><b>SIH SPRINT 2026</b> — the internal hackathon, built for the campus.</div>
          <div className="footer-right">Registrations Open // Squad Up</div>
        </footer>

      </div>
    </>
  );
}
