// The one loud piece: mountain, torn sun and climber. Used on the home screen, in setup and in empty places.
import { el } from './kit.js';

export const scene = () => el('div.scene', { 'aria-hidden': 'true' },
  el('img.scene-sun', { src: 'ds/art/sun-torn.svg', alt: '' }), el('div.scene-peak', {}, el('img', { src: 'ds/art/matterhorn.webp', alt: '' }), el('img.scene-climber', { src: 'ds/art/climber-ink.svg', alt: '' })));

export const cover = (title, text) => el('header.cover', {}, el('div.cover-text', {}, el('h1.cover-title', {}, title), text && el('p', {}, text)), scene());

/** An empty screen: one drawing, one sentence, what to do. */
export const emptyPlace = (title, text, ...actions) => el('div.empty', {}, el('div.empty-art', { 'aria-hidden': 'true' }, el('img', { src: 'ds/art/sun-torn.svg', alt: '' }), el('img.empty-climber', { src: 'ds/art/climber-ink.svg', alt: '' })), el('h2.ct-subheading', {}, title), el('p', {}, text), el('div.row', {}, actions));

/** The app icon: a rock ledge, a climber on it, the sun behind. Colours come from the tokens. */
export async function drawIcon() {
  const css = getComputedStyle(document.body), c = (n) => css.getPropertyValue(n).trim();
  const [night, pink, paper, ink] = ['--bg', '--accent', '--scrap-edge', '--on-scrap'].map(c);
  return (g, s) => {
    const k = s / 256; g.scale(k, k); g.lineJoin = g.lineCap = 'round';
    g.beginPath(); g.roundRect(22, 22, 212, 212, 48); g.fillStyle = night; g.fill(); g.save(); g.clip();
    g.beginPath(); g.arc(150, 104, 62, 0, 7); g.fillStyle = paper; g.fill(); g.beginPath(); g.arc(150, 104, 55, 0, 7); g.fillStyle = pink; g.fill();
    g.beginPath(); g.moveTo(10, 140); g.lineTo(60, 146); g.lineTo(96, 141); g.lineTo(168, 147); g.lineTo(178, 158); g.lineTo(150, 172); g.lineTo(158, 190); g.lineTo(128, 214); g.lineTo(132, 246); g.lineTo(10, 246); g.closePath();
    g.fillStyle = ink; g.fill(); g.strokeStyle = paper; g.lineWidth = 7; g.stroke();
    g.lineWidth = 5; g.beginPath(); g.moveTo(62, 148); g.lineTo(74, 178); g.lineTo(60, 206); g.moveTo(74, 178); g.lineTo(112, 194); g.stroke();
    g.translate(112, 62); g.scale(1.42, 1.42); g.strokeStyle = g.fillStyle = ink; g.lineWidth = 5.5;
    g.beginPath(); g.arc(26, 9, 4.6, 0, 7); g.fill();
    g.stroke(new Path2D('M21 18 L32 20 L40 12M13 32 L23 36 L24 42M13 32 L5 41 L0 54')); g.lineWidth = 9; g.stroke(new Path2D('M21 18 L13 32'));
    g.restore();
  };
}
