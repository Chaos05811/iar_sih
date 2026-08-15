/**
 * Landing page interactions from iar_sih-landingpage-v2 (auth SPA code removed).
 * @param {{ onRegister?: () => void, registerLabel?: string | null }} options
 * @returns {() => void} cleanup
 */
export function initLanding(options = {}) {
  const { onRegister, registerLabel } = options;

var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      /* ---------------------------------------------------------
         ⚙️ EVENT CONFIG — edit these for your actual event
         --------------------------------------------------------- */
      var EVENT_DATE = new Date('2026-08-22T10:00:00+05:30');

      /* ---------------------------------------------------------
         PRELOADER
         --------------------------------------------------------- */
      var preloader = document.getElementById('preloader');
      var fill = document.getElementById('preloaderFill');
      var status = document.getElementById('preloaderStatus');
      var statusMsgs = ['INITIALIZING BRIEFING…', 'LOADING OPERATIVE FILE…', 'READY.'];
      var PRELOAD_DURATION = 2000; // 2s loading screen

      function hidePreloader() {
        preloader.classList.add('is-hidden');
        setTimeout(function () { preloader.style.display = 'none'; }, 620);
      }

      if (reducedMotion) {
        hidePreloader();
      } else {
        var start = performance.now();
        var msgIdx = 0;
        status.textContent = statusMsgs[0];
        fill.style.transition = 'width ' + PRELOAD_DURATION + 'ms linear';
        requestAnimationFrame(function () { fill.style.width = '100%'; });

        var iv = setInterval(function () {
          var elapsed = performance.now() - start;
          var pct = Math.min(100, (elapsed / PRELOAD_DURATION) * 100);
          if (pct > 42 && msgIdx === 0) { msgIdx = 1; status.textContent = statusMsgs[1]; }
          if (pct >= 92 && msgIdx === 1) { msgIdx = 2; status.textContent = statusMsgs[2]; }
          if (elapsed >= PRELOAD_DURATION) {
            clearInterval(iv);
            hidePreloader();
          }
        }, 90);
      }

      /* ---------------------------------------------------------
         COUNTDOWN — to 22 Aug 2026, 10:00 AM IST
         --------------------------------------------------------- */
      var elDays = document.getElementById('cdDays');
      var elHours = document.getElementById('cdHours');
      var elMins = document.getElementById('cdMins');
      var elSecs = document.getElementById('cdSecs');
      var countdownIntervalId = null;

      function pad2(n) {
        return String(n).padStart(2, '0');
      }

      function tickCountdown() {
        if (!elDays || !elHours || !elMins || !elSecs) return;
        var diff = EVENT_DATE.getTime() - Date.now();
        if (diff <= 0) {
          elDays.textContent = '00';
          elHours.textContent = '00';
          elMins.textContent = '00';
          elSecs.textContent = '00';
          if (countdownIntervalId) {
            clearInterval(countdownIntervalId);
            countdownIntervalId = null;
          }
          return;
        }
        var totalSecs = Math.floor(diff / 1000);
        var days = Math.floor(totalSecs / 86400);
        var hours = Math.floor((totalSecs % 86400) / 3600);
        var mins = Math.floor((totalSecs % 3600) / 60);
        var secs = totalSecs % 60;
        elDays.textContent = pad2(days);
        elHours.textContent = pad2(hours);
        elMins.textContent = pad2(mins);
        elSecs.textContent = pad2(secs);
      }

      tickCountdown();
      countdownIntervalId = setInterval(tickCountdown, 1000);

      /* ---------------------------------------------------------
         SCROLL REVEALS
         --------------------------------------------------------- */
      var revealTargets = document.querySelectorAll('.reveal');
      if ('IntersectionObserver' in window) {
        var io = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible');
              io.unobserve(entry.target);
            }
          });
        }, { threshold: 0.2 });
        revealTargets.forEach(function (t) { io.observe(t); });
      } else {
        revealTargets.forEach(function (t) { t.classList.add('is-visible'); });
      }

      /* ---------------------------------------------------------
         MISSION MAP — 2 blue + 2 red dots stay inside gray map art
         (black background is non-walkable)
         --------------------------------------------------------- */
      var mapStage = document.getElementById('heroMapStage');
      var mapImg = mapStage ? mapStage.querySelector('img') : null;
      var mapIntervalId = null;
      var mapStarted = false;

      function startMapUnits() {
        if (!mapStage || !mapImg || mapStarted) return;
        if (!mapImg.naturalWidth) return;
        mapStarted = true;

        var dotEls = [
          document.getElementById('dot-b1'),
          document.getElementById('dot-b2'),
          document.getElementById('dot-r1'),
          document.getElementById('dot-r2')
        ].filter(Boolean);
        if (!dotEls.length) return;

        var w = mapImg.naturalWidth || 1024;
        var h = mapImg.naturalHeight || 1024;

        var pixels = null;
        try {
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(mapImg, 0, 0, w, h);
          pixels = ctx.getImageData(0, 0, w, h);
          // Knock out near-black so only the map PNG art is visible
          var data = pixels.data;
          for (var pi = 0; pi < data.length; pi += 4) {
            var br = Math.max(data[pi], data[pi + 1], data[pi + 2]);
            if (br < 18) {
              data[pi + 3] = 0;
            }
          }
          ctx.putImageData(pixels, 0, 0);
          mapImg.src = canvas.toDataURL('image/png');
          pixels = pixels.data;
        } catch (e) {
          pixels = null;
        }

        function sampleBrightness(px, py) {
          if (px < 0 || py < 0 || px >= w || py >= h) return 0;
          if (!pixels) return 255;
          var idx = ((py | 0) * w + (px | 0)) * 4;
          if (pixels[idx + 3] < 40) return 0;
          return Math.max(pixels[idx], pixels[idx + 1], pixels[idx + 2]);
        }

        // Gray map floor is walkable; pure black void is not.
        // Sample a small neighborhood so dots stay away from edges.
        function isWalkable(px, py) {
          if (sampleBrightness(px, py) < 32) return false;
          var pad = Math.max(4, Math.round(w * 0.004));
          return (
            sampleBrightness(px - pad, py) >= 28 &&
            sampleBrightness(px + pad, py) >= 28 &&
            sampleBrightness(px, py - pad) >= 28 &&
            sampleBrightness(px, py + pad) >= 28
          );
        }

        function findWalkablePoint() {
          for (var i = 0; i < 800; i++) {
            var x = Math.random() * w;
            var y = Math.random() * h;
            if (isWalkable(x, y)) return { x: x, y: y };
          }
          return { x: w * 0.5, y: h * 0.55 };
        }

        // Map natural image coords → % of stage, accounting for object-fit: contain
        function contentRect() {
          var sw = mapStage.clientWidth || 1;
          var sh = mapStage.clientHeight || 1;
          var ir = w / h;
          var sr = sw / sh;
          var dw, dh, ox, oy;
          if (sr > ir) {
            dh = sh;
            dw = dh * ir;
            ox = (sw - dw) / 2;
            oy = 0;
          } else {
            dw = sw;
            dh = dw / ir;
            ox = 0;
            oy = (sh - dh) / 2;
          }
          return { sw: sw, sh: sh, dw: dw, dh: dh, ox: ox, oy: oy };
        }

        var SPEED = w * 0.00125;

        var units = dotEls.map(function (el) {
          var start = findWalkablePoint();
          var dir = Math.random() * Math.PI * 2;
          el.style.visibility = 'hidden';
          return {
            el: el,
            x: start.x,
            y: start.y,
            vx: Math.cos(dir) * SPEED,
            vy: Math.sin(dir) * SPEED,
            turnTimer: 60 + Math.random() * 140
          };
        });

        function place(u) {
          var r = contentRect();
          var left = r.ox + (u.x / w) * r.dw;
          var top = r.oy + (u.y / h) * r.dh;
          u.el.style.left = (left / r.sw * 100) + '%';
          u.el.style.top = (top / r.sh * 100) + '%';
        }

        function stepUnits() {
          units.forEach(function (u) {
            u.turnTimer -= 1;
            if (u.turnTimer <= 0) {
              var dir = Math.random() * Math.PI * 2;
              u.vx = Math.cos(dir) * SPEED;
              u.vy = Math.sin(dir) * SPEED;
              u.turnTimer = 50 + Math.random() * 120;
            }

            var nx = u.x + u.vx;
            var ny = u.y + u.vy;

            if (isWalkable(nx, ny)) {
              u.x = nx;
              u.y = ny;
            } else {
              var placed = false;
              for (var i = 0; i < 12; i++) {
                var dir2 = Math.random() * Math.PI * 2;
                var tvx = Math.cos(dir2) * SPEED;
                var tvy = Math.sin(dir2) * SPEED;
                var tx = u.x + tvx;
                var ty = u.y + tvy;
                if (isWalkable(tx, ty)) {
                  u.vx = tvx;
                  u.vy = tvy;
                  u.x = tx;
                  u.y = ty;
                  placed = true;
                  break;
                }
              }
              if (!placed) u.turnTimer = 0;
            }

            place(u);
          });
        }

        units.forEach(function (u) {
          place(u);
          u.el.style.visibility = 'visible';
        });

        window.addEventListener('resize', function () {
          units.forEach(place);
        });

        if (!reducedMotion) {
          mapIntervalId = setInterval(stepUnits, 40);
        }
      }

      function onMapLoad() {
        startMapUnits();
      }

      if (mapImg) {
        if (mapImg.complete && mapImg.naturalWidth) {
          startMapUnits();
        } else {
          mapImg.addEventListener('load', onMapLoad);
        }
      }

      /* ---------------------------------------------------------
         SMOOTH IN-PAGE NAV (single-page scroll)
         --------------------------------------------------------- */
      var navLinks = document.querySelectorAll('.navbar a[href^="#"], .btn[href^="#"]');
      navLinks.forEach(function (link) {
        link.addEventListener('click', function (e) {
          var href = link.getAttribute('href') || '';
          if (!href || href === '#') return;
          var id = href.slice(1);
          var target = document.getElementById(id);
          if (!target) return;
          e.preventDefault();
          target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
          history.replaceState(null, '', href);
        });
      });

      /* ---------------------------------------------------------
         REGISTER → React auth routes (or Home when signed in)
         --------------------------------------------------------- */
      var navRegisterBtn = document.getElementById('navRegisterBtn');
      var heroRegisterBtn = document.getElementById('heroRegisterBtn');
      var footerRegisterBtn = document.querySelector('.register-cta .btn-primary');

      if (registerLabel) {
        if (navRegisterBtn) navRegisterBtn.textContent = registerLabel;
        if (heroRegisterBtn) heroRegisterBtn.textContent = registerLabel;
        if (footerRegisterBtn) footerRegisterBtn.textContent = registerLabel;
      }

      function goRegister(e) {
        if (e) e.preventDefault();
        if (typeof onRegister === 'function') onRegister();
      }

      if (navRegisterBtn) navRegisterBtn.addEventListener('click', goRegister);
      if (heroRegisterBtn) heroRegisterBtn.addEventListener('click', goRegister);
      if (footerRegisterBtn) footerRegisterBtn.addEventListener('click', goRegister);

  return function cleanup() {
    if (countdownIntervalId) {
      clearInterval(countdownIntervalId);
      countdownIntervalId = null;
    }
    if (mapIntervalId) {
      clearInterval(mapIntervalId);
      mapIntervalId = null;
    }
    if (mapImg) {
      mapImg.removeEventListener('load', onMapLoad);
    }
    mapStarted = false;
  };
}
