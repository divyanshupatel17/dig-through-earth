import type { Result } from './geo';
import { facts, headline, num } from './words';
import type { Stage } from './stage';
const FONT = '"Bricolage Grotesque Variable", system-ui, sans-serif';

/** 1200x675 picture, drawn on the device. */
export async function makeCard(stage: Stage, r: Result, site: string): Promise<Blob> {
  await document.fonts.load(`800 60px ${FONT}`);
  const W = 1200, H = 675, c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = W; c.height = H;
  const S = 675, X = W - S + 8, shot = stage.snapshot(S);
  g.fillStyle = '#030303'; g.fillRect(0, 0, W, H); g.drawImage(shot.image, X, 0);
  const fade = g.createLinearGradient(X, 0, X + 150, 0); fade.addColorStop(0, '#030303'); fade.addColorStop(1, '#03030300'); g.fillStyle = fade; g.fillRect(X - 2, 0, 152, H);
  const ember = g.createRadialGradient(W - S / 2, H / 2, 60, W - S / 2, H / 2, 620); ember.addColorStop(0, '#ff6a1f26'); ember.addColorStop(1, '#ff6a1f00'); g.globalCompositeOperation = 'lighter'; g.fillStyle = ember; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';

  const pin = ([x, y]: [number, number], color: string, label: string, above: boolean) => {
    const px = X + x * S, py = y * S, halo = g.createRadialGradient(px, py, 0, px, py, 44); halo.addColorStop(0, color); halo.addColorStop(0.25, color + '88'); halo.addColorStop(1, color + '00');
    g.fillStyle = halo; g.fillRect(px - 44, py - 44, 88, 88); g.fillStyle = '#fff'; g.beginPath(); g.arc(px, py, 7, 0, 7); g.fill();
    g.font = `700 24px ${FONT}`; let t = label; while (g.measureText(t).width > 300) t = t.slice(0, -2).trimEnd() + '…';
    const w = g.measureText(t).width + 28, bx = Math.min(W - w - 20, Math.max(X + 20, px - w / 2)), by = above ? Math.max(14, py - 66) : Math.min(H - 56, py + 24);
    g.fillStyle = '#05060ae0'; g.beginPath(); g.roundRect(bx, by, w, 42, 21); g.fill(); g.strokeStyle = color; g.lineWidth = 2; g.stroke(); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(t, bx + 14, by + 22); g.textBaseline = 'alphabetic';
  };
  pin(shot.start, '#ff7a33', r.fromName.replace(/^near /, ''), true); pin(shot.exit, '#a9dcff', r.place.replace(/^the /, ''), false);

  const wrap = (text: string, size: number, max: number) => { g.font = `800 ${size}px ${FONT}`; const lines = ['']; for (const w of text.split(' ')) { const i = lines.length - 1, t = lines[i] ? `${lines[i]} ${w}` : w; if (g.measureText(t).width > max && lines[i]) lines.push(w); else lines[i] = t; } return lines; };
  let size = 62, lines = wrap(headline(r), size, 500); while ((lines.length > 5 || lines.some((l) => g.measureText(l).width > 510)) && size > 34) lines = wrap(headline(r), (size -= 3), 500);
  const lh = size * 1.06, top = 292 - (lines.length * lh) / 2 + size * 0.5;
  g.fillStyle = '#fff6ee'; g.shadowColor = '#030303'; g.shadowBlur = 18; lines.forEach((l, i) => g.fillText(l, 56, top + i * lh)); g.shadowBlur = 0;
  g.fillStyle = '#ff8a4a'; g.font = `800 40px ${FONT}`; g.fillText(`${num(r.km)} km`, 56, 522); const kw = g.measureText(`${num(r.km)} km`).width;
  g.fillStyle = '#c9c3bd'; g.font = `500 24px ${FONT}`; g.fillText('straight down', 56 + kw + 14, 522); g.fillText(facts(r), 56, 558);
  g.fillStyle = '#fff6ee'; g.font = `700 24px ${FONT}`; g.fillText(site, 56, 622);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('no image'))), 'image/png'));
}
