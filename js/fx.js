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
