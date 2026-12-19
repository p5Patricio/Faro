import type { CardState, MagicBentoSettings, Particle } from './types.ts';

export function resizeStarCanvases(
  canvases: (HTMLCanvasElement | null)[],
  rects: (DOMRect | null)[],
  ratio: number,
) {
  canvases.forEach((canvas, index) => {
    const rect = rects[index];
    if (!canvas || !rect) return;
    const width = Math.max(1, Math.round(rect.width * ratio));
    const height = Math.max(1, Math.round(rect.height * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  });
}

export function seedParticles(state: CardState, rect: DOMRect, count: number): Particle[] {
  if (state.particles && state.particles.length === count) return state.particles;
  state.particles = Array.from({ length: count }, () => ({
    x: Math.random() * rect.width,
    y: Math.random() * rect.height,
    vx: (Math.random() - 0.5) * 6,
    vy: -4 - Math.random() * 10,
    size: 0.6 + Math.random() * 1.1,
    phase: Math.random() * Math.PI * 2,
    rate: 1.2 + Math.random() * 2.4,
  }));
  return state.particles;
}

export function drawCardStars(
  canvas: HTMLCanvasElement | null,
  rect: DOMRect,
  state: CardState,
  settings: MagicBentoSettings,
  lx: number,
  ly: number,
  dt: number,
  now: number,
) {
  if (!canvas) return;
  const context = canvas.getContext('2d');
  if (!context) return;
  const ratio = canvas.width / Math.max(1, rect.width);
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  if (state.stars < 0.004) return;
  const particles = seedParticles(state, rect, settings.particleCount);
  const reach = settings.spotlightRadius * 0.75;
  const [r, g, b] = settings.glow;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  for (const particle of particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    if (particle.y < -4) {
      particle.y = rect.height + 4;
      particle.x = Math.random() * rect.width;
    }
    if (particle.x < -4) particle.x = rect.width + 4;
    if (particle.x > rect.width + 4) particle.x = -4;
    const distance = Math.hypot(particle.x - lx, particle.y - ly) / reach;
    if (distance >= 1) continue;
    const falloff = 1 - distance * distance * (3 - 2 * distance);
    const twinkle = 0.55 + 0.45 * Math.sin(now * 0.001 * particle.rate + particle.phase);
    const alpha = state.stars * falloff * twinkle;
    if (alpha < 0.01) continue;
    context.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
    context.beginPath();
    context.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    context.fill();
  }
}
