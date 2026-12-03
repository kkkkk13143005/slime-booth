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
    this.data = { words: {}, songs: {}, lists: [], days: [], prefs: { end: 'stop', navHide: true, guide: false } };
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
  song(id) { return (Object.hasOwn(this.data.songs, id) && this.data.songs[id]) || { at: 0, line: -1, memo: '', memoAt: 0 }; }
  setSong(id, patch) { this.data.songs[id] = { ...this.song(id), ...patch }; this.save(); }
  /** 歌曲筆記：寫入時記下時間，單字本的「歌曲筆記」分頁依這個排。 */
  setMemo(id, memo) { this.setSong(id, { memo, memoAt: this.now() }); }
  /** 有寫筆記的歌，最近改過的在前。 */
  notes() { return Object.entries(this.data.songs).filter(([, s]) => s.memo.trim()).map(([id, s]) => ({ id, memo: s.memo, at: s.memoAt || 0 })).sort((a, b) => b.at - a.at); }
  // 自訂歌單：只放網站上有的歌。
  lists() { return this.data.lists; }
  list(id) { return this.data.lists.find(l => l.id === id) || null; }
  createList(name) {
    const l = { id: 'l' + this.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name.trim() || '我的歌單', songs: [] };
    this.data.lists.push(l); this.save(); return l;
  }
  renameList(id, name) { const l = this.list(id); if (l && name.trim()) { l.name = name.trim(); this.save(); } }
  deleteList(id) { this.data.lists = this.data.lists.filter(l => l.id !== id); this.save(); }
  /** 加入或移出，回傳現在是否在歌單裡。 */
  toggleInList(id, song) {
    const l = this.list(id); if (!l) return false;
    const has = l.songs.includes(song);
    l.songs = has ? l.songs.filter(s => s !== song) : [...l.songs, song];
    this.save(); return !has;
  }
  /** 朋友分享來的歌單：另存一份新的。 */
  addSharedList(name, songs) { const l = this.createList(name); l.songs = [...songs]; this.save(); return l; }
  /** 練習打卡：記今天的日期（本地時間）。 */
  markDay() { const d = dayKey(this.now()); if (!this.data.days.includes(d)) { this.data.days = [...this.data.days, d].slice(-400); this.save(); } }
  get days() { return this.data.days; }
  get endMode() { return this.data.prefs.end; }
  set endMode(m) { this.data.prefs.end = m; this.save(); }
  /** 播放時收起導航列（預設開，小手機比較有空間）。 */
  /** 看過使用說明，首頁就不再顯示「第一次來？」。 */
  get guideSeen() { return this.data.prefs.guide; }
  set guideSeen(on) { this.data.prefs.guide = !!on; this.save(); }
  get navHide() { return this.data.prefs.navHide; }
  set navHide(on) { this.data.prefs.navHide = !!on; this.save(); }
  export() { return JSON.stringify({ app: 'SlimeBoothWeb', version: 1, ...this.data }, null, 1); }
  import(text) {
    const o = JSON.parse(text);
    if (o.app !== 'SlimeBoothWeb') throw new Error('不是 Slime Booth 的備份');
    const d = clean(o);
    Object.assign(this.data.words, d.words); Object.assign(this.data.songs, d.songs);
    this.data.days = [...new Set([...this.data.days, ...d.days])].sort().slice(-400);
    for (const l of d.lists) { const i = this.data.lists.findIndex(x => x.id === l.id); if (i >= 0) this.data.lists[i] = l; else this.data.lists.push(l); }
    this.save();
    return Object.values(d.words).filter(r => r.saved).length;
  }
}
export const KEY = 'slimebooth';
/** 播完後：停止、單曲循環、播下一首。 */
export const END_MODES = ['stop', 'one', 'next'];
/** 清單裡的下一首；最後一首或不在清單裡時是 null。 */
export function nextIn(queue, id) { const i = queue.indexOf(id); return i >= 0 && i + 1 < queue.length ? queue[i + 1] : null; }

/** 只收格式正確的欄位，備份檔被改壞也不會讓網頁壞掉。 */
function clean(o) {
  const num = (x, d = 0) => (Number.isFinite(x) ? x : d), str = x => (typeof x === 'string' ? x : '');
  const out = { words: {}, songs: {}, lists: [], days: [], prefs: { end: END_MODES.includes(o?.prefs?.end) ? o.prefs.end : 'stop', navHide: o?.prefs?.navHide !== false, guide: o?.prefs?.guide === true } };
  for (const l of Array.isArray(o?.lists) ? o.lists : []) if (l && typeof l.id === 'string')
    out.lists.push({ id: l.id, name: str(l.name) || '我的歌單', songs: Array.isArray(l.songs) ? l.songs.filter(x => typeof x === 'string') : [] });
  for (const [w, r] of Object.entries(o?.words || {})) if (r && typeof r === 'object')
    out.words[w] = { saved: !!r.saved, note: str(r.note), known: !!r.known, at: num(r.at), song: str(r.song), line: num(r.line), created: num(r.created) };
  out.days = [...new Set((Array.isArray(o?.days) ? o.days : []).filter(d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d)))].sort().slice(-400);
  for (const [id, s] of Object.entries(o?.songs || {})) if (s && typeof s === 'object')
    out.songs[id] = { at: num(s.at), line: num(s.line, -1), memo: str(s.memo), memoAt: num(s.memoAt) };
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

const pad = n => String(n).padStart(2, '0');
/** 本地時間的日期，例：2026-12-01。 */
export const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/** 連續練習天數：今天還沒練時，從昨天往回算。 */
export function streak(days, now) {
  const has = new Set(days), d = new Date(now); let n = 0;
  if (!has.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (has.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/** 分享歌單的連結只放歌單名稱和歌曲編號，不帶單字或筆記。 */
export const shareHash = l => `#/share/${encodeURIComponent(l.name)}/${l.songs.map(encodeURIComponent).join(',')}`;
export function parseShare(name, ids, known) {
  const dec = x => { try { return decodeURIComponent(x || ''); } catch { return ''; } };
  const songs = [...new Set((ids || '').split(',').map(dec))].filter(id => id && known(id)).slice(0, 100);
  return { name: dec(name).trim().slice(0, 30) || '朋友的歌單', songs };
}

/** 單字本匯出成 CSV（Excel、Google 試算表、Anki 都能開）。 */
export function wordsCsv(rows) {
  // 開頭是 = + - @ 的格子，Excel 會當成公式；前面補一個空格讓它保持文字。
  const cell = x => { let t = String(x ?? ''); if (/^[=+\-@]/.test(t)) t = ' ' + t; return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const head = ['單字', '中文', '詞性', '筆記', '歌曲', '狀態'];
  return '\ufeff' + [head, ...rows.map(r => [r.w, r.zh, r.pos, r.note, r.song, r.known ? '記得了' : '還不熟'])].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** 新進歌曲：依加入日期新到舊；days 天內的算新歌。 */
export const NEW_DAYS = 14, NEW_LIST_DAYS = 30;
export const addedMs = s => (s.added ? new Date(s.added.length === 10 ? s.added + 'T00:00' : s.added + ':00').getTime() : 0);
export const byNewest = songs => [...songs].sort((a, b) => (b.added || '').localeCompare(a.added || ''));
/** latest 有給時，只標最近一次加入的那批。 */
export const isNew = (s, now, days = NEW_DAYS, latest = '') => !!s.added && now - addedMs(s) < days * 86400000 && (!latest || s.added === latest);
