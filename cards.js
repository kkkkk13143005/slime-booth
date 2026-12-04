// 社群圖卡：在手機上直接用 canvas 畫 1080×1350（4:5）的圖，存圖或分享到限動。
// 個人單字卡（單字本勾選的字）和歌曲單字卡（副歌重點＋10 個字）。不放 MV 縮圖，用網站的 icon 當 logo。
const W = 1080, H = 1350, PAD = 72;
const C = { bg: '#e6e6e8', surface: '#f5f5f6', ink: '#141416', muted: '#6b6b71', line: '#c3c4c8', yellow: '#f2cf63', coral: '#ee9a86', mint: '#8fcbb0', blue: '#9cbffb' };
const FONT = '"Pix", "PingFang TC", "Noto Sans TC", sans-serif';
const SITE = 'kkkkk13143005.github.io/slime-booth', IG = '@ssica.ver.94';

const loadImg = src => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });

function canvas() {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.fillStyle = C.bg; x.fillRect(0, 0, W, H); x.textBaseline = 'alphabetic';
  return [c, x];
}
function round(x, l, t, w, h, r, fill, stroke) {
  x.beginPath(); x.roundRect(l, t, w, h, r);
  if (fill) { x.fillStyle = fill; x.fill(); }
  if (stroke) { x.strokeStyle = stroke; x.lineWidth = 3; x.stroke(); }
}
function font(x, size, color = C.ink) { x.font = `${size}px ${FONT}`; x.fillStyle = color; }
/** 依寬度斷行（中文逐字、韓文和英文逐詞），最多 max 行，超過加…。 */
function wrap(x, text, width, max = 2) {
  const tokens = String(text).match(/[가-힣\w~～().,'’\-]+|\s+|./gu) || [], lines = [];
  let cur = '';
  for (const t of tokens) {
    const next = cur + t;
    if (x.measureText(next).width <= width || !cur) { cur = next; continue; }
    lines.push(cur.trim()); cur = t.trimStart();
    if (lines.length === max) break;
  }
  if (lines.length < max && cur.trim()) lines.push(cur.trim());
  if (lines.length === max && tokens.join('').trim() !== lines.join('').replace(/\s/g, '') && x.measureText(lines[max - 1] + '…').width > 0) {
    let last = lines[max - 1]; const all = tokens.join('');
    if (all.replace(/\s/g, '').length > lines.join('').replace(/\s/g, '').length) {
      while (last && x.measureText(last + '…').width > width) last = last.slice(0, -1);
      lines[max - 1] = last + '…';
    }
  }
  return lines;
}
function text(x, lines, l, t, lh) { lines.forEach((s, i) => x.fillText(s, l, t + i * lh)); return t + lines.length * lh; }

async function header(x, icon, title, sub) {
  if (icon) { x.imageSmoothingEnabled = false; x.drawImage(icon, PAD, PAD - 6, 96, 96); }
  font(x, 30, C.muted); x.fillText('Slime Booth 聽歌學韓文', PAD + 120, PAD + 30);
  font(x, 52); const tl = wrap(x, title, W - PAD * 2 - 120, 1); x.fillText(tl[0], PAD + 120, PAD + 88);
  if (sub) { font(x, 30, C.muted); x.fillText(wrap(x, sub, W - PAD * 2, 1)[0], PAD, PAD + 160); }
}
function footer(x, icon) {
  const y = H - PAD - 64;
  x.strokeStyle = C.line; x.lineWidth = 3; x.setLineDash([10, 10]); x.beginPath(); x.moveTo(PAD, y - 28); x.lineTo(W - PAD, y - 28); x.stroke(); x.setLineDash([]);
  if (icon) { x.imageSmoothingEnabled = false; x.drawImage(icon, PAD, y, 64, 64); }
  font(x, 30); x.fillText('Slime Booth', PAD + 84, y + 28);
  font(x, 26, C.muted); x.fillText(SITE, PAD + 84, y + 64);
  font(x, 30); const ig = 'IG ' + IG; x.fillText(ig, W - PAD - x.measureText(ig).width, y + 46);
}

/** 個人單字卡：最多 6 個字，每個字一張小卡（單字、釋義、詞性、自己的筆記、出自哪首歌）。 */
export async function wordCard(words) {
  await document.fonts.load(`40px Pix`);
  const [c, x] = canvas(), icon = await loadImg('img/icon.png');
  const d = new Date();
  await header(x, icon, '我的單字卡', `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} · ${words.length} 個單字`);
  const top = PAD + 200, bottom = H - PAD - 120, gap = 24, cols = words.length > 3 ? 2 : 1, rows = Math.ceil(words.length / cols);
  const cw = (W - PAD * 2 - gap * (cols - 1)) / cols, ch = Math.min(rows <= 2 ? 380 : 300, (bottom - top - gap * (rows - 1)) / rows);
  words.forEach((w, i) => {
    const l = PAD + (i % cols) * (cw + gap), t = top + Math.floor(i / cols) * (ch + gap);
    round(x, l, t, cw, ch, 28, C.surface, C.line);
    x.fillStyle = [C.yellow, C.mint, C.blue, C.coral][i % 4]; x.fillRect(l + 28, t + 30, 12, 50);
    font(x, cols === 2 ? 52 : 60); const h = wrap(x, w.w, cw - 140, 1)[0]; x.fillText(h, l + 56, t + 76);
    if (w.pos) { font(x, 24, C.muted); x.fillText(w.pos, l + cw - 28 - x.measureText(w.pos).width, t + 70); }
    font(x, 32); let y = text(x, wrap(x, w.zh, cw - 84, 2), l + 28, t + 132, 42);
    if (w.note) { font(x, 26, C.muted); y = text(x, wrap(x, '✎ ' + w.note, cw - 84, ch > 260 ? 2 : 1), l + 28, y + 8, 34); }
    if (w.song) { font(x, 24, C.muted); x.fillText(wrap(x, '♪ ' + w.song, cw - 84, 1)[0], l + 28, t + ch - 26); }
  });
  footer(x, icon);
  return c;
}

/** 歌曲單字卡：歌名、歌手、副歌重點、10 個字。 */
export async function songCard(song, keys, words) {
  await document.fonts.load(`40px Pix`);
  const [c, x] = canvas(), icon = await loadImg('img/icon.png');
  await header(x, icon, song.title, song.artist);
  let y = PAD + 230;
  if (keys.length) {
    font(x, 30, C.muted); x.fillText('副歌重點', PAD, y); y += 24;
    for (const k of keys.slice(0, 2)) {
      round(x, PAD, y, W - PAD * 2, 92, 24, C.yellow, C.ink);
      font(x, 38); x.fillText(wrap(x, k, W - PAD * 2 - 60, 1)[0], PAD + 30, y + 60); y += 112;
    }
    y += 20;
  }
  font(x, 30, C.muted); x.fillText(`${words.length} 個單字`, PAD, y); y += 24;
  const gap = 20, cw = (W - PAD * 2 - gap) / 2, rows = Math.ceil(words.length / 2);
  const ch = Math.min(120, (H - PAD - 140 - y - gap * (rows - 1)) / rows);
  words.forEach((w, i) => {
    const l = PAD + (i % 2) * (cw + gap), t = y + Math.floor(i / 2) * (ch + gap);
    round(x, l, t, cw, ch, 22, C.surface, C.line);
    font(x, 40); const h = wrap(x, w.w, cw - 48, 1)[0]; x.fillText(h, l + 24, t + ch / 2 - 2);
    font(x, 26, C.muted); x.fillText(wrap(x, w.zh, cw - 48, 1)[0], l + 24, t + ch / 2 + 36);
  });
  footer(x, icon);
  return c;
}

/** 存圖或分享：手機支援就叫出分享選單（可直接發限動），不支援就下載。 */
export async function share(c, name, title) {
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancel'; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'saved';
}
