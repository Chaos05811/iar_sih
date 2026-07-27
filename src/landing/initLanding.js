/**
 * Landing page interactions from iar_sih-landingpage-v2 (auth SPA code removed).
 * @param { onRegister?: () => void } options
 * @returns {() => void} cleanup
 */
export function initLanding(options = {}) {
  const { onRegister } = options;

var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      /* ---------------------------------------------------------
         ⚙️ EVENT CONFIG — edit these for your actual event
         --------------------------------------------------------- */
      var EVENT_DATE = new Date('2026-09-19T09:00:00+05:30');

      /* ---------------------------------------------------------
         PRELOADER
         --------------------------------------------------------- */
      var preloader = document.getElementById('preloader');
      var fill = document.getElementById('preloaderFill');
      var status = document.getElementById('preloaderStatus');
      var statusMsgs = ['INITIALIZING BRIEFING…', 'LOADING OPERATIVE FILE…', 'READY.'];
      var PRELOAD_DURATION = 4600; // ~4.5-5s, gives the SIH/SPRINT title animation room to land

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
         COUNTDOWN — held at 00:00:00:00 until the date is announced
         --------------------------------------------------------- */
      var elDays = document.getElementById('cdDays');
      var elHours = document.getElementById('cdHours');
      var elMins = document.getElementById('cdMins');
      var elSecs = document.getElementById('cdSecs');

      elDays.textContent = '00';
      elHours.textContent = '00';
      elMins.textContent = '00';
      elSecs.textContent = '00';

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
         MISSION MAP — moving unit blips (2 blue, 3 red)
         Confinement is read straight from the map image's own pixels
         (alpha for transparent art, brightness for black-background
         art): a dot
         is only allowed on pixels where the map art is opaque, so
         units can never wander onto the transparent background.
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
          document.getElementById('dot-r2'),
          document.getElementById('dot-r3')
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
          pixels = ctx.getImageData(0, 0, w, h).data;
        } catch (e) {
          pixels = null;
        }

        function isWalkable(px, py) {
          if (px < 0 || py < 0 || px >= w || py >= h) return false;
          if (!pixels) return true;
          var idx = ((py | 0) * w + (px | 0)) * 4;
          var a = pixels[idx + 3];
          if (a < 40) return false;
          var r = pixels[idx], g = pixels[idx + 1], b = pixels[idx + 2];
          var brightness = Math.max(r, g, b);
          return brightness > 18;
        }

        function findWalkablePoint() {
          for (var i = 0; i < 500; i++) {
            var x = Math.random() * w;
            var y = Math.random() * h;
            if (isWalkable(x, y)) return { x: x, y: y };
          }
          return { x: w / 2, y: h / 2 };
        }

        var SPEED = w * 0.0011;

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
          u.el.style.left = (u.x / w * 100) + '%';
          u.el.style.top = (u.y / h * 100) + '%';
        }

        function stepUnits() {
          units.forEach(function (u) {
            u.turnTimer -= 1;
            if (u.turnTimer <= 0) {
              var dir = Math.random() * Math.PI * 2;
              u.vx = Math.cos(dir) * SPEED;
              u.vy = Math.sin(dir) * SPEED;
              u.turnTimer = 60 + Math.random() * 140;
            }

            var nx = u.x + u.vx;
            var ny = u.y + u.vy;

            if (isWalkable(nx, ny)) {
              u.x = nx;
              u.y = ny;
            } else {
              var placed = false;
              for (var i = 0; i < 10; i++) {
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
              if (!placed) {
                u.turnTimer = 0;
              }
            }

            place(u);
          });
        }

        // Place once before revealing — avoids the 0,0 corner flash
        units.forEach(function (u) {
          place(u);
          u.el.style.visibility = 'visible';
        });

        if (!reducedMotion) {
          mapIntervalId = setInterval(stepUnits, 45);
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
         REGISTER → React auth routes
         --------------------------------------------------------- */
      var navRegisterBtn = document.getElementById('navRegisterBtn');
      var heroRegisterBtn = document.getElementById('heroRegisterBtn');
      var footerRegisterBtn = document.querySelector('.register-cta .btn-primary');

      function goRegister(e) {
        if (e) e.preventDefault();
        if (typeof onRegister === 'function') onRegister();
      }

      if (navRegisterBtn) navRegisterBtn.addEventListener('click', goRegister);
      if (heroRegisterBtn) heroRegisterBtn.addEventListener('click', goRegister);
      if (footerRegisterBtn) footerRegisterBtn.addEventListener('click', goRegister);

  return function cleanup() {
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
