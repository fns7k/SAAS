import { useEffect, useRef } from 'react';

type SignalFieldProps = {
  className?: string;
  active?: number | null;
  interactive?: boolean;
  rings?: number;
};

const AMBER = '200, 155, 84';
const SAGE = '159, 184, 164';

export function SignalField({ className = '', active = null, interactive = false, rings = 7 }: SignalFieldProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeRef = useRef<number | null>(active);
  activeRef.current = active;

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !host || !ctx) return;

    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 1;
    let height = 1;
    let frame = 0;
    let running = false;
    let energy = 0;
    let force = 0;
    let driftX = 0;
    let driftY = 0;
    let inView = true;
    const pointer = { x: 0, y: 0, inside: false };

    const size = () => {
      const rect = host.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (now: number) => {
      const t = reduced ? 1.4 : now / 1000;
      ctx.clearRect(0, 0, width, height);
      const cx = width / 2;
      const cy = height * 0.5;
      const base = Math.min(width, height) * 0.47;
      const focus = activeRef.current == null ? -1 : Math.min(rings - 1, activeRef.current + 1);
      const px = cx + driftX * base * 0.08;
      const py = cy + driftY * base * 0.08;

      const glow = ctx.createRadialGradient(px, py, 0, px, py, base * 0.7);
      glow.addColorStop(0, `rgba(${AMBER}, .11)`);
      glow.addColorStop(0.5, `rgba(${AMBER}, .04)`);
      glow.addColorStop(1, `rgba(${AMBER}, 0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(px, py, base * 0.7, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < rings; i += 1) {
        const radius = base * (0.22 + (0.78 * i) / (rings - 1));
        const isFocus = i === focus;
        const amp = isFocus ? 4 + energy * 14 : 1.5 + energy * 4;
        const speed = reduced ? 0 : t * (isFocus ? 1.5 : 0.35);
        const steps = 180;
        ctx.beginPath();
        for (let s = 0; s <= steps; s += 1) {
          const a = (s / steps) * Math.PI * 2;
          const wave = Math.sin(a * (isFocus ? 7 : 3) + speed + i * 0.55) * amp;
          const wobble = Math.sin(a * 2 + t * 0.2 + i) * radius * 0.004;
          const r = radius + wave + wobble;
          const x = px + Math.cos(a) * r;
          const y = py + Math.sin(a) * r * 0.92;
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = isFocus ? `rgba(${AMBER}, .9)` : `rgba(${SAGE}, ${i === 0 ? 0.3 : 0.15})`;
        ctx.lineWidth = isFocus ? 1.4 : 1;
        ctx.stroke();
      }

      for (let k = 0; k < 60; k += 1) {
        const a = (k / 60) * Math.PI * 2;
        const long = k % 5 === 0;
        ctx.beginPath();
        ctx.moveTo(px + Math.cos(a) * (base - (long ? 8 : 4)), py + Math.sin(a) * (base - (long ? 8 : 4)) * 0.92);
        ctx.lineTo(px + Math.cos(a) * (base + 2), py + Math.sin(a) * (base + 2) * 0.92);
        ctx.strokeStyle = long ? `rgba(${AMBER}, .34)` : `rgba(${SAGE}, .16)`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      const pulse = reduced ? 0 : (Math.sin(t * 2.2) + 1) * 0.6;
      ctx.beginPath();
      ctx.arc(px, py, 2.4 + pulse, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${AMBER}, .95)`;
      ctx.fill();
    };

    const loop = (now: number) => {
      energy += (force - energy) * 0.06;
      const goalX = pointer.inside ? (pointer.x / width - 0.5) * 2 : 0;
      const goalY = pointer.inside ? (pointer.y / height - 0.5) * 2 : 0;
      driftX += (goalX - driftX) * 0.05;
      driftY += (goalY - driftY) * 0.05;
      draw(now);
      frame = requestAnimationFrame(loop);
    };

    const start = () => {
      if (running || reduced) return;
      running = true;
      frame = requestAnimationFrame(loop);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(frame);
    };

    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const rect = host.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      pointer.inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
      pointer.x = x;
      pointer.y = y;
      if (!pointer.inside) { force = 0; return; }
      const dx = (x - rect.width / 2) / (rect.width / 2);
      const dy = (y - rect.height / 2) / (rect.height / 2);
      force = Math.max(0, 1 - Math.hypot(dx, dy) * 0.75);
    };

    const observer = new IntersectionObserver(entries => {
      inView = entries.some(entry => entry.isIntersecting);
      if (inView && !document.hidden) start();
      else stop();
    });
    const visibility = () => {
      if (document.hidden) stop();
      else if (inView) start();
    };
    const onResize = () => {
      size();
      if (reduced) draw(performance.now());
    };

    size();
    if (reduced) draw(performance.now());
    else {
      observer.observe(host);
      document.addEventListener('visibilitychange', visibility);
      if (interactive) window.addEventListener('pointermove', move, { passive: true });
    }
    window.addEventListener('resize', onResize);

    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('resize', onResize);
      stop();
    };
  }, [interactive, rings]);

  return <div ref={hostRef} className={`signal-field ${className}`} aria-hidden="true">
    <canvas ref={canvasRef} />
  </div>;
}
