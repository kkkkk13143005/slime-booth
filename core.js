// 純邏輯：同步、區間、單字本、複習。不碰畫面，用 node 測試。
export const LEAD = 0.25, EPS = 0.05, MARGIN = 0.5;

export function indexAt(lines, t) {
  let found = -1;
  for (let i = 0; i < lines.length; i++) { if (lines[i].s <= t + LEAD + EPS) found = i; else break; }
  return found;
}
export const seekTarget = (lines, i) => Math.max(0, lines[i].s - LEAD);

/** 在 [a, b] 句之間循環：播完或跑到外面就回傳要跳回的秒數，否則 null。 */
export function repeatJump(lines, a, b, t) {
  if (a < 0 || b >= lines.length || a > b) return null;
  return t >= lines[b].e - EPS || t < lines[a].s - LEAD - MARGIN ? seekTarget(lines, a) : null;
}

/** 重複狀態：單句重複與 AB 區間互斥。 */
export class Loop {
  constructor() { this.one = -1; this.a = -1; this.b = -1; }
  get range() { return this.one >= 0 ? [this.one, this.one] : this.b >= 0 ? [this.a, this.b] : null; }
  get marked() { return this.a < 0 ? null : [this.a, this.b < 0 ? this.a : this.b]; }
  toggleOne(i) { const on = this.one < 0; this.clear(); if (on) this.one = Math.max(0, i); }
  pressAB(i) {
    i = Math.max(0, i);
    if (this.a < 0) { this.one = -1; this.a = i; }
    else if (this.b < 0) { const a = Math.min(this.a, i); this.b = Math.max(this.a, i); this.a = a; }
    else this.clear();
  }
  clear() { this.one = this.a = this.b = -1; }
  /** 主動跳到某句：單句重複跟著換句，跳出區間就取消區間。 */
  moved(i) {
    if (this.one >= 0) this.one = i;
    else if (this.b >= 0 && (i < this.a || i > this.b)) this.clear();
  }
  step(i, d, count) {
    if (this.one < 0 && this.b >= 0) return d > 0 ? (i >= this.b ? this.a : i + 1) : (i <= this.a ? this.b : i - 1);
    return Math.min(count - 1, Math.max(0, i < 0 ? 0 : i + d));
  }
}

/** 學生的資料。storage 只要有 getItem/setItem；壞掉或被擋就只留在記憶體。 */
export class Store {
  constructor(storage, now = Date.now) {
    this.storage = storage; this.now = now;
    this.data = { words: {}, songs: {} };
    try { this.data = clean(JSON.parse(storage.getItem(KEY))); } catch { /* 第一次開，或被瀏覽器擋住 */ }
  }
  save() { try { this.storage.setItem(KEY, JSON.stringify(this.data)); return true; } catch { return false; } }
  word(w) { return Object.hasOwn(this.data.words, w) ? this.data.words[w] : null; }
  put(w, row) {
    if (row.saved || row.note.trim()) this.data.words[w] = row; else delete this.data.words[w];
    this.save();
  }
  blank(song, line) { return { saved: false, note: '', known: false, at: 0, song, line, created: this.now() }; }
  toggle(w, song, line) {
    const r = this.word(w);
    const next = r ? { ...r, saved: !r.saved } : { ...this.blank(song, line), saved: true };
    if (next.saved && r) Object.assign(next, { song, line, created: this.now() });
    this.put(w, next);
    return next.saved;
  }
  setNote(w, note, song, line) { this.put(w, { ...(this.word(w) || this.blank(song, line)), note }); }
  answered(w, known) { const r = this.word(w); if (r) this.put(w, { ...r, known, at: this.now() }); }
  saved() {
    return Object.entries(this.data.words).filter(([, r]) => r.saved).map(([w, r]) => ({ w, ...r })).sort((a, b) => b.created - a.created);
  }
  song(id) { return (Object.hasOwn(this.data.songs, id) && this.data.songs[id]) || { at: 0, line: -1, memo: '' }; }
  setSong(id, patch) { this.data.songs[id] = { ...this.song(id), ...patch }; this.save(); }
  export() { return JSON.stringify({ app: 'SlimeBoothWeb', version: 1, ...this.data }, null, 1); }
  import(text) {
    const o = JSON.parse(text);
    if (o.app !== 'SlimeBoothWeb') throw new Error('不是 Slime Booth 的備份');
    const d = clean(o);
    Object.assign(this.data.words, d.words); Object.assign(this.data.songs, d.songs);
    this.save();
    return Object.values(d.words).filter(r => r.saved).length;
  }
}
export const KEY = 'slimebooth';

/** 只收格式正確的欄位，備份檔被改壞也不會讓網頁壞掉。 */
function clean(o) {
  const num = (x, d = 0) => (Number.isFinite(x) ? x : d), str = x => (typeof x === 'string' ? x : '');
  const out = { words: {}, songs: {} };
  for (const [w, r] of Object.entries(o?.words || {})) if (r && typeof r === 'object')
    out.words[w] = { saved: !!r.saved, note: str(r.note), known: !!r.known, at: num(r.at), song: str(r.song), line: num(r.line), created: num(r.created) };
  for (const [id, s] of Object.entries(o?.songs || {})) if (s && typeof s === 'object')
    out.songs[id] = { at: num(s.at), line: num(s.line, -1), memo: str(s.memo) };
  return out;
}

/** 不熟的先出現，再來是最久沒看的。 */
export const reviewOrder = list => [...list].sort((a, b) => a.known - b.known || a.at - b.at || a.created - b.created).map(x => x.w);

export class Review {
  constructor(list) { this.queue = reviewOrder(list); this.pos = 0; this.flipped = false; this.unsure = []; }
  get current() { return this.queue[this.pos] ?? null; }
  answer(known) { if (!known) this.unsure.push(this.current); this.pos++; this.flipped = false; }
  drop(w) {
    const i = this.queue.indexOf(w); if (i < 0) return;
    if (i < this.pos) this.pos--; else if (i === this.pos) this.flipped = false;
    this.queue.splice(i, 1); this.unsure = this.unsure.filter(x => x !== w);
  }
  again() { this.queue = this.unsure; this.unsure = []; this.pos = 0; this.flipped = false; }
}
