/* Grafiche della Cabina social, disegnate nel browser: nessun costo, nessun logo di terzi.
   Stile scelto da Raoul: minimalista, blu, azzurro e bianco, con il rosa solo nei piccoli dettagli. */
export interface CardSpec {
  layout: 'tesi' | 'dato' | 'punti' | 'confronto'; label: string; title: string;
  number?: string; text?: string; points?: string[]; versus?: { name: string; text: string }[];
}
export const CARD_SIZE = { linkedin: [1080, 1080], instagram: [1080, 1350], medium: [1200, 627] } as const;

const BLUE = '#17408B', INK = '#1E3358', AZURE = '#7DB8EE', MIST = '#E6F1FC', PINK = '#F28BB0', WHITE = '#FFFFFF', SOFT = '#61759A';
const DISPLAY = '"Bricolage Grotesque", system-ui, sans-serif', BODY = 'Figtree, system-ui, sans-serif';

type Ctx = CanvasRenderingContext2D;
export function wrapText(measure: (s: string) => number, text: string, width: number): string[] {
  const out: string[] = []; let cur = '';
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const t = cur ? `${cur} ${w}` : w;
    if (!cur || measure(t) <= width) cur = t; else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  return out;
}
const setFont = (c: Ctx, px: number, bold: boolean, display = false) => { c.font = `${bold ? (display ? 700 : 600) : 400} ${px}px ${display ? DISPLAY : BODY}`; };
/** Corpo più grande che sta in larghezza e altezza date. */
function fit(c: Ctx, text: string, width: number, height: number, max: number, min: number, bold: boolean, display: boolean, lh: number) {
  for (let px = max; ; px -= 2) {
    setFont(c, px, bold, display);
    const lines = wrapText((s) => c.measureText(s).width, text, width);
    if (px <= min || (lines.length * px * lh <= height && lines.every((l) => c.measureText(l).width <= width))) return { px, lines, h: lines.length * px * lh };
  }
}
function put(c: Ctx, f: { px: number; lines: string[] }, x: number, y: number, lh: number, color: string, bold: boolean, display = false) {
  setFont(c, f.px, bold, display); c.fillStyle = color; c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  f.lines.forEach((l, i) => c.fillText(l, x, y + f.px * 0.82 + i * f.px * lh));
  const last = f.lines[f.lines.length - 1] ?? '';
  return { x: x + c.measureText(last).width, y: y + f.px * 0.82 + (f.lines.length - 1) * f.px * lh };
}
const dot = (c: Ctx, x: number, y: number, r: number, color: string) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); };

export async function drawCard(canvas: HTMLCanvasElement, spec: CardSpec, size: readonly [number, number], source: string, author: string): Promise<void> {
  await Promise.all([document.fonts.load(`700 80px ${DISPLAY}`), document.fonts.load(`400 40px ${BODY}`), document.fonts.load(`600 40px ${BODY}`)]).catch(() => undefined);
  const [W, H] = size, wide = W / H > 1.4;
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d')!;
  const m = wide ? 72 : 88, foot = wide ? 64 : 88, tw = W - 2 * m;
  c.fillStyle = WHITE; c.fillRect(0, 0, W, H);
  // Segno distintivo: un disco azzurro tenue che esce dall'angolo, con un arco blu sottile.
  const R = Math.min(W, H) * 0.22;
  dot(c, W, 0, R, MIST);
  c.strokeStyle = AZURE; c.lineWidth = 3; c.beginPath(); c.arc(W, 0, R + 22, Math.PI / 2, Math.PI); c.stroke();

  // Etichetta in alto, con il primo dettaglio rosa.
  const top = m;
  if (spec.label) {
    dot(c, m + 8, top + 16, 8, PINK);
    setFont(c, wide ? 26 : 30, true); c.fillStyle = BLUE; c.textBaseline = 'middle'; c.textAlign = 'left';
    c.fillText(spec.label, m + 32, top + 17);
  }
  // Piè di pagina: autore a sinistra, fonte a destra.
  const fy = H - foot + 6;
  setFont(c, wide ? 22 : 26, true); c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.fillStyle = BLUE; c.fillText(author, m, fy);
  const aw = c.measureText(author).width;
  setFont(c, wide ? 20 : 24, false); c.textAlign = 'right'; c.fillStyle = SOFT;
  let src = `Fonte: ${source}`; while (src.length > 12 && c.measureText(src).width > tw - aw - 40) src = `${src.slice(0, -2).trimEnd()}…`;
  c.fillText(src, W - m, fy); c.textAlign = 'left';

  // Il contenuto parte sotto il disco, così il titolo non lo tocca mai.
  const y0 = wide ? top + 64 : R + 44, y1 = fy - (wide ? 50 : 76), area = y1 - y0;
  const TL = 1.08, BL = 1.36, gap = wide ? 26 : 44;
  const bodyMax = wide ? 30 : 40;
  const titleW = wide ? tw * 0.86 : tw;
  const period = (p: { x: number; y: number }, px: number) => dot(c, p.x + px * 0.17, p.y - px * 0.07, px * 0.085, PINK); // il punto finale rosa
  const bare = (s: string) => s.replace(/[.\s]+$/, '');
  const ends = /[?!…]$/.test(spec.title);

  if (spec.layout === 'dato') {
    const n = fit(c, spec.number!, tw, area * 0.42, wide ? 170 : 300, 90, true, true, 1);
    const t = fit(c, bare(spec.title), titleW - 20, area * (spec.text ? 0.3 : 0.45), wide ? 46 : 66, 30, true, true, 1.12);
    const b = spec.text ? fit(c, spec.text, tw, area * 0.18, bodyMax - 4, 22, false, false, BL) : null;
    const h = n.px * 0.86 + gap * 1.5 + t.h + (b ? gap * 0.6 + b.h : 0); let y = y0 + Math.max(0, (area - h) / 2);
    put(c, n, m - n.px * 0.03, y, 1, BLUE, true, true); y += n.px * 0.86;
    c.fillStyle = AZURE; c.fillRect(m, y + gap * 0.6, wide ? 90 : 130, 6); y += gap * 1.5;
    const e = put(c, t, m, y, 1.12, INK, true, true); if (!ends) period(e, t.px); y += t.h;
    if (b) put(c, b, m, y + gap * 0.6, BL, SOFT, false);
    return;
  }

  const more = spec.layout === 'punti' || spec.layout === 'confronto';
  const t = fit(c, bare(spec.title), titleW - 24, area * (more ? 0.42 : spec.text ? 0.68 : 0.95), more ? (wide ? 46 : H > W ? 84 : 72) : (wide ? 74 : 112), 32, true, true, TL);
  if (!more) {
    const b = spec.text ? fit(c, spec.text, tw * 0.92, area * 0.26, bodyMax, 22, false, false, BL) : null;
    const h = t.h + (b ? gap + b.h : 0), y = y0 + Math.max(0, (area - h) / 2);
    const e = put(c, t, m, y, TL, BLUE, true, true); if (!ends) period(e, t.px);
    if (b) put(c, b, m, y + t.h + gap, BL, INK, false);
    return;
  }
  const rest = area - t.h - gap;
  if (spec.layout === 'punti') {
    const pts = spec.points!, ind = wide ? 50 : 72, sep = wide ? 16 : 34;
    const px = Math.min(...pts.map((p) => fit(c, p, tw - ind, (rest - sep * (pts.length - 1)) / pts.length, wide ? 30 : H > W ? 52 : 44, 20, false, false, 1.25).px));
    const rows = pts.map((p) => { setFont(c, px, false); const lines = wrapText((s) => c.measureText(s).width, p, tw - ind); return { px, lines, h: lines.length * px * 1.25 }; });
    const h = t.h + gap + rows.reduce((s, r) => s + r.h, 0) + sep * (rows.length - 1); let y = y0 + Math.max(0, (area - h) / 2);
    const e = put(c, t, m, y, TL, BLUE, true, true); if (!ends) period(e, t.px); y += t.h + gap;
    rows.forEach((r, i) => {
      put(c, r, m + ind, y, 1.25, INK, false);
      c.strokeStyle = AZURE; c.lineWidth = wide ? 5 : 7; c.lineCap = 'round'; c.beginPath(); c.moveTo(m, y + px * 0.52); c.lineTo(m + ind * 0.45, y + px * 0.52); c.stroke();
      y += r.h + (i < rows.length - 1 ? sep : 0);
    });
    return;
  }
  const g = 24, bw = (tw - g) / 2, pad = wide ? 24 : 36, np = wide ? 28 : 40;
  const bodies = spec.versus!.map((v) => v.text);
  const px = Math.min(...bodies.map((s) => fit(c, s, bw - 2 * pad, rest - 2 * pad - np * 1.7, wide ? 26 : 36, 18, false, false, 1.3).px));
  const cols = bodies.map((s) => { setFont(c, px, false); const lines = wrapText((x) => c.measureText(x).width, s, bw - 2 * pad); return { px, lines, h: lines.length * px * 1.3 }; });
  const names = spec.versus!.map((v) => fit(c, v.name, bw - 2 * pad, np * 1.2, np, 20, true, true, 1.1));
  const bh = 2 * pad + np * 1.5 + Math.max(...cols.map((x) => x.h)), h = t.h + gap + bh; let y = y0 + Math.max(0, (area - h) / 2);
  const e = put(c, t, m, y, TL, BLUE, true, true); if (!ends) period(e, t.px); y += t.h + gap;
  cols.forEach((r, i) => {
    const x = m + i * (bw + g);
    c.fillStyle = i ? BLUE : MIST; c.beginPath(); c.roundRect(x, y, bw, bh, 20); c.fill();
    put(c, names[i], x + pad, y + pad, 1.1, i ? WHITE : BLUE, true, true);
    put(c, r, x + pad, y + pad + np * 1.5, 1.3, i ? WHITE : INK, false);
  });
}
