import { useEffect, useRef } from 'react';

interface Star {
  x: number;
  y: number;
  r: number;
  depth: number; // 0.2 (far) -> 1.0 (near)
  baseAlpha: number;
  speed: number;
  phase: number;
  color: string;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  length: number;
  width: number;
}

interface StarfieldCanvasProps {
  className?: string;
  density?: number;
  parallax?: boolean;
  shootingStars?: boolean;
}

const STAR_COLORS = ['#F7F9FF', '#DDE6FF', '#D7D2F7', '#F6E6C6', '#CFE0FF'];

export function StarfieldCanvas({
  className = '',
  density = 85,
  parallax = false,
  shootingStars = false,
}: StarfieldCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery =
      typeof window !== 'undefined'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let prefersReduced = motionQuery?.matches ?? false;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let stars: Star[] = [];
    let meteors: ShootingStar[] = [];
    let nextMeteorAt = performance.now() + 2600 + Math.random() * 2800;
    let lastTime = performance.now();

    // Smooth pointer + scroll parallax state
    let targetPx = 0;
    let targetPy = 0;
    let curPx = 0;
    let curPy = 0;
    let scrollOffset = window.scrollY || 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      stars = Array.from({ length: density }, () => {
        const isBright = Math.random() > 0.84;
        const depth = isBright ? 0.65 + Math.random() * 0.35 : 0.18 + Math.random() * 0.55;
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          r: isBright ? Math.random() * 1.15 + 1.05 : Math.random() * 0.95 + 0.32,
          depth,
          baseAlpha: isBright ? Math.random() * 0.35 + 0.55 : Math.random() * 0.42 + 0.18,
          speed: Math.random() * 0.0012 + 0.00035,
          phase: Math.random() * Math.PI * 2,
          color: STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)],
        };
      });
    };

    const spawnMeteor = () => {
      const startX = width * (0.08 + Math.random() * 0.68);
      const startY = height * (0.02 + Math.random() * 0.34);
      const angle = (22 + Math.random() * 16) * (Math.PI / 180);
      const speed = 460 + Math.random() * 240;
      meteors.push({
        x: startX,
        y: startY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: 0.72 + Math.random() * 0.48,
        length: 95 + Math.random() * 90,
        width: 1.3 + Math.random() * 0.8,
      });
    };

    const drawFrame = (time: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (time - lastTime) / 1000));
      lastTime = time;

      ctx.clearRect(0, 0, width, height);

      if (parallax && !prefersReduced) {
        curPx += (targetPx - curPx) * 0.05;
        curPy += (targetPy - curPy) * 0.05;
      } else {
        curPx = 0;
        curPy = 0;
      }

      const scrollShift = parallax && !prefersReduced ? Math.min(scrollOffset, height) * 0.16 : 0;

      for (const s of stars) {
        const twinkle = prefersReduced
          ? 1
          : 0.62 + Math.sin(time * s.speed + s.phase) * 0.38;

        let sx = s.x + curPx * 22 * s.depth;
        let sy = s.y + curPy * 16 * s.depth - scrollShift * s.depth;

        // Wrap cleanly so parallax never leaves empty edges
        sx = ((sx % width) + width) % width;
        sy = ((sy % height) + height) % height;

        const alpha = Math.min(1, s.baseAlpha * twinkle);

        if (s.r > 1.35) {
          ctx.globalAlpha = alpha * 0.24;
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(sx, sy, s.r * 3.1, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.globalAlpha = alpha;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Occasional shooting stars (never drawn when reduced motion is enabled)
      if (shootingStars && !prefersReduced) {
        if (time >= nextMeteorAt && meteors.length < 2) {
          spawnMeteor();
          nextMeteorAt = time + 4800 + Math.random() * 6200;
        }

        const remaining: ShootingStar[] = [];
        for (const m of meteors) {
          m.life += dt;
          if (m.life >= m.maxLife) continue;
          m.x += m.vx * dt;
          m.y += m.vy * dt;

          const progress = m.life / m.maxLife;
          const fade = Math.sin(progress * Math.PI);
          const speedLen = Math.hypot(m.vx, m.vy) || 1;
          const tailX = m.x - (m.vx / speedLen) * m.length * (0.6 + 0.4 * fade);
          const tailY = m.y - (m.vy / speedLen) * m.length * (0.6 + 0.4 * fade);

          const grad = ctx.createLinearGradient(m.x, m.y, tailX, tailY);
          grad.addColorStop(0, `rgba(255, 252, 240, ${0.95 * fade})`);
          grad.addColorStop(0.28, `rgba(212, 175, 106, ${0.58 * fade})`);
          grad.addColorStop(1, 'rgba(184, 179, 230, 0)');

          ctx.globalAlpha = 1;
          ctx.strokeStyle = grad;
          ctx.lineWidth = m.width;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(m.x, m.y);
          ctx.lineTo(tailX, tailY);
          ctx.stroke();

          // Soft meteor head glint
          ctx.fillStyle = `rgba(255, 255, 255, ${0.95 * fade})`;
          ctx.beginPath();
          ctx.arc(m.x, m.y, m.width * 1.15, 0, Math.PI * 2);
          ctx.fill();

          remaining.push(m);
        }
        meteors = remaining;
      }

      ctx.globalAlpha = 1;
      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!parallax || prefersReduced) return;
      targetPx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * -1;
      targetPy = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * -1;
    };

    const handleScroll = () => {
      scrollOffset = window.scrollY || 0;
    };

    const handleMotionChange = (e: MediaQueryListEvent) => {
      prefersReduced = e.matches;
      window.cancelAnimationFrame(rafId);
      if (prefersReduced) {
        meteors = [];
        drawFrame(performance.now());
      } else {
        lastTime = performance.now();
        nextMeteorAt = lastTime + 2800 + Math.random() * 2400;
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    resize();
    rafId = window.requestAnimationFrame(drawFrame);
    window.addEventListener('resize', resize);
    if (parallax) {
      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      window.addEventListener('scroll', handleScroll, { passive: true });
    }
    motionQuery?.addEventListener('change', handleMotionChange);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      if (parallax) {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('scroll', handleScroll);
      }
      motionQuery?.removeEventListener('change', handleMotionChange);
    };
  }, [density, parallax, shootingStars]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none select-none ${className}`}
    />
  );
}
