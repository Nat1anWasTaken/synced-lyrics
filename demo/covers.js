// Original abstract "album covers" for the demo, painted on a canvas so the
// demo ships no third-party artwork. Each one is a dark field with a few large
// glowing shapes, like most real covers: that's what gives the background its
// light and shade.

function rng(seed) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const PALETTES = [
  { name: 'Ember', bg: ['#b5561c', '#4a1a08'], shapes: ['#f29d38', '#d4471f', '#ffd27a', '#3a0d05'] },
  { name: 'Tide', bg: ['#1d5bb0', '#0a1f45'], shapes: ['#2f7de1', '#41d3c6', '#b7e3ff', '#071436'] },
  { name: 'Bloom', bg: ['#a8286e', '#3d0a33'], shapes: ['#ff5fa2', '#a64dff', '#ffc2e0', '#2a0626'] },
  { name: 'Moss', bg: ['#4d8a2a', '#16300f'], shapes: ['#8fcf4a', '#3e8f3a', '#e8f5a1', '#0b1c0a'] },
];

/** Paint cover `i` (any integer) into a new 600 × 600 canvas. */
export function paintCover(i) {
  const p = PALETTES[((i % PALETTES.length) + PALETTES.length) % PALETTES.length];
  const r = rng(i * 7919 + 17);
  const c = document.createElement('canvas');
  c.width = c.height = 600;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 600, 600);
  bg.addColorStop(0, p.bg[0]);
  bg.addColorStop(1, p.bg[1]);
  g.fillStyle = bg;
  g.fillRect(0, 0, 600, 600);
  for (let k = 0; k < 7; k++) {
    const x = 60 + r() * 480;
    const y = 60 + r() * 480;
    const rad = 140 + r() * 220;
    const col = p.shapes[k % p.shapes.length];
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, col);
    gr.addColorStop(0.6, col + 'aa');
    gr.addColorStop(1, col + '00');
    g.fillStyle = gr;
    g.save();
    g.translate(x, y);
    g.rotate(r() * Math.PI);
    g.scale(1, 0.4 + r() * 0.8);
    g.beginPath();
    g.arc(0, 0, rad, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  // A hard-edged dark band, as many covers have type or a silhouette.
  g.fillStyle = 'rgba(0, 0, 0, 0.6)';
  g.save();
  g.translate(300, 300);
  g.rotate(-0.5 + r());
  g.fillRect(-400, -30 - r() * 40, 800, 70 + r() * 60);
  g.restore();
  return Object.assign(c, { coverName: p.name });
}
