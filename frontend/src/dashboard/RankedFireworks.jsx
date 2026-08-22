import { useEffect, useRef } from 'react';

const DURATION_MS = 3 * 60 * 1000;
const PALETTE = [
  [255, 214, 64],
  [255, 92, 160],
  [80, 255, 214],
  [255, 120, 48],
  [140, 180, 255],
  [255, 255, 255],
  [255, 60, 90],
  [120, 255, 90],
];

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function pick(arr) {
  return arr[(Math.random() * arr.length) | 0];
}

/**
 * Full-screen celebration overlay. Runs 3 minutes then unmounts itself via onDone.
 */
export default function RankedFireworks({ onDone }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let w = 0;
    let h = 0;
    const rockets = [];
    const sparks = [];
    let running = true;
    let raf = 0;
    const started = performance.now();
    let lastBurst = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    function spawnRocket() {
      const color = pick(PALETTE);
      rockets.push({
        x: rand(w * 0.08, w * 0.92),
        y: h + 20,
        vx: rand(-1.4, 1.4),
        vy: rand(-h * 0.018, -h * 0.012),
        targetY: rand(h * 0.12, h * 0.48),
        color,
        trail: [],
      });
    }

    function explode(x, y, color, huge) {
      const count = huge ? 160 + ((Math.random() * 80) | 0) : 90 + ((Math.random() * 40) | 0);
      const speed = huge ? 14 : 9;
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + rand(-0.08, 0.08);
        const mag = rand(0.35, 1) * speed * (huge && i % 7 === 0 ? 1.45 : 1);
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * mag,
          vy: Math.sin(angle) * mag,
          life: 1,
          decay: rand(0.008, 0.018),
          size: huge ? rand(2.4, 5.6) : rand(1.6, 3.4),
          color: i % 9 === 0 ? [255, 255, 240] : color,
          flicker: Math.random(),
        });
      }
      // inner flash ring
      for (let i = 0; i < 28; i += 1) {
        const angle = rand(0, Math.PI * 2);
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * rand(1, 4),
          vy: Math.sin(angle) * rand(1, 4),
          life: 1,
          decay: 0.04,
          size: rand(6, 14),
          color: [255, 255, 255],
          flicker: 1,
        });
      }
    }

    function burstNow(huge) {
      const x = rand(w * 0.12, w * 0.88);
      const y = rand(h * 0.1, h * 0.42);
      explode(x, y, pick(PALETTE), huge);
    }

    // Opening volley — fill the sky immediately
    for (let i = 0; i < 6; i += 1) spawnRocket();
    burstNow(true);
    burstNow(true);
    burstNow(false);

    const tick = (now) => {
      if (!running) return;
      const elapsed = now - started;
      if (elapsed >= DURATION_MS) {
        running = false;
        onDone?.();
        return;
      }

      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, w, h);

      const fadeStart = DURATION_MS - 4000;
      const intensity = elapsed < fadeStart ? 1 : 1 - (elapsed - fadeStart) / 4000;
      const interval = elapsed < 2500 ? 220 : 380;
      if (now - lastBurst > interval && intensity > 0.15) {
        lastBurst = now;
        if (Math.random() > 0.35) spawnRocket();
        else burstNow(Math.random() > 0.45);
        if (Math.random() > 0.7) burstNow(true);
      }

      ctx.globalCompositeOperation = 'lighter';

      for (let i = rockets.length - 1; i >= 0; i -= 1) {
        const r = rockets[i];
        r.vy += 0.045;
        r.x += r.vx;
        r.y += r.vy;
        r.trail.push({ x: r.x, y: r.y });
        if (r.trail.length > 14) r.trail.shift();

        for (let t = 0; t < r.trail.length; t += 1) {
          const p = r.trail[t];
          const a = t / r.trail.length;
          ctx.fillStyle = `rgba(${r.color[0]},${r.color[1]},${r.color[2]},${0.25 * a})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.2 * a, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = `rgb(${r.color[0]},${r.color[1]},${r.color[2]})`;
        ctx.beginPath();
        ctx.arc(r.x, r.y, 3.2, 0, Math.PI * 2);
        ctx.fill();

        if (r.y <= r.targetY || r.vy >= 0) {
          explode(r.x, r.y, r.color, true);
          if (Math.random() > 0.55) explode(r.x + rand(-40, 40), r.y + rand(-30, 30), pick(PALETTE), false);
          rockets.splice(i, 1);
        }
      }

      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        const s = sparks[i];
        s.vy += 0.055;
        s.vx *= 0.992;
        s.vy *= 0.992;
        s.x += s.vx;
        s.y += s.vy;
        s.life -= s.decay;
        if (s.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        const a = Math.max(0, s.life) * intensity;
        const twinkle = 0.65 + Math.sin((now / 90 + s.flicker) * 8) * 0.35;
        ctx.fillStyle = `rgba(${s.color[0]},${s.color[1]},${s.color[2]},${a * twinkle})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * s.life, 0, Math.PI * 2);
        ctx.fill();
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [onDone]);

  return (
    <canvas
      ref={canvasRef}
      className="rk-fireworks"
      aria-hidden="true"
    />
  );
}
