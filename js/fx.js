import { h, reducedMotion } from './dom.js';

export const petalBurst = (x, y, count = 10) => {
  const layer = document.getElementById('fx');
  if (!layer || reducedMotion()) return;
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const dist = 26 + Math.random() * 30;
    const p = h('span', {
      class: 'burst-petal',
      style: {
        left: `${x - 4}px`,
        top: `${y - 4}px`,
        '--dx': `${Math.cos(angle) * dist}px`,
        '--dy': `${Math.sin(angle) * dist - 10}px`,
        '--rot': `${Math.round(Math.random() * 360)}deg`,
      },
    });
    layer.append(p);
    setTimeout(() => p.remove(), 800);
  }
};

// Petals drifting down the whole screen: once a day on opening, and for the bigger moments.
export const petalFall = (count = 16) => {
  const layer = document.getElementById('fx');
  if (!layer || reducedMotion() || layer.querySelectorAll('.fall-petal').length > 40) return; // enough in the air already
  for (let i = 0; i < count; i++) {
    const secs = 4.5 + Math.random() * 3;
    const delay = Math.random() * 1.8;
    const size = 8 + Math.random() * 7;
    const p = h('span', {
      class: 'fall-petal',
      style: {
        left: `${((i + Math.random()) / count) * 100}%`,
        width: `${size}px`,
        height: `${size * 0.78}px`,
        animationDuration: `${secs}s`,
        animationDelay: `${delay}s`,
        '--sway': `${Math.round(Math.random() * 160 - 80)}px`,
        '--rot': `${Math.round(180 + Math.random() * 360)}deg`,
      },
    });
    layer.append(p);
    setTimeout(() => p.remove(), (secs + delay) * 1000 + 100);
  }
};
