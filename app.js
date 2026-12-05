import { indexAt, seekTarget, repeatJump, Loop, Store, Review, END_MODES, nextIn, streak, shareHash, parseShare, wordsCsv, byNewest, isNew, NEW_LIST_DAYS } from './core.js?v=723533f8';
import { wordCard, songCard as songImage, share as shareImage } from './cards.js?v=fbe5dfce';
import { icon } from './icons.js?v=7b5bf5d7';

/** 首頁「韓國人最近聽什麼？」用的歌單名稱（songs-src 的 playlist）。 */
const HOT = '2026年K歌熱門';
/** 「播下一首」照的清單：最後看過的歌單頁（韓國人最近聽什麼、篩選結果、我的歌單、主題、紀錄）。 */
let queue = [];
const setQueue = list => { queue = list.map(s => s.id); };
let autoplayNext = false;
const LINKS = [['雙語生活 IG', 'https://www.instagram.com/ssica.ver.94/'], ['韓文手寫字 IG', 'https://www.instagram.com/pan_inthebox/'], ['個人 Threads', 'https://www.threads.com/@ssica.ver.94']];
const aboutMe = () => `<div class="card stack about"><div class="row"><img class="avatar" src="img/me.webp" alt="開發者照片"><div class="grow"><b>Jessica Jarvis</b><br><span class="muted">@ssica.ver.94</span></div></div><p>希望用好玩的方式學習，讓學習成為一種快樂的日常！</p><p class="muted">一個靠韓文維生、一天到晚往韓國跑的女子，把某天突然冒出的靈感，努力做成了這個網站。站內影片全部合法內嵌官方 YouTube，多學一點韓文，還能順便幫自推刷點閱唷！</p><p class="muted">目前內容由我一個人維護，如果發現粗心、錯漏之處，或內容有侵權疑慮，歡迎私訊 IG 告訴我，我會盡快處理並下架。</p><p class="muted">另外，歌曲許願、網站建議、家教洽詢、翻譯案件、合作邀約……也都歡迎到 IG 找我！</p><div class="tags">${LINKS.map(([t, u]) => `<a class="pill" href="${u}" target="_blank" rel="noopener">${t}</a>`).join('')}</div></div>`;
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let storage; try { storage = window.localStorage; } catch { storage = { getItem() {}, setItem() { throw new Error('blocked'); } }; }
const store = new Store(storage);
const app = $('#app'), nav = $('#nav'), sheet = $('#sheet');
let D, songById, leave = null, review = null;

const thumb = s => `https://i.ytimg.com/vi/${s.youtube}/hqdefault.jpg`;
const songWords = s => [...new Set(s.lines.flatMap(l => l.w))];
const firstLine = (s, w) => s.lines.findIndex(l => l.w.includes(w));
// 有些字在不同歌裡意思不同：歌曲檔可寫 `키=鑰匙`，播放與該歌清單只顯示這首歌裡的意思；單字本、複習卡仍顯示完整釋義。
const meta = (w, s) => { const m = D.words[w] || { zh: '', pos: '' }; return s?.gloss?.[w] ? { ...m, zh: s.gloss[w] } : m; };
let toastTimer;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 1800); }
async function copy(t, msg) {
  try { await navigator.clipboard.writeText(t); }
  catch {
    const ta = Object.assign(document.createElement('textarea'), { value: t }); document.body.append(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); if (!ok) return toast('這個瀏覽器不能複製');
  }
  toast(msg);
}

// ---- 頁面 ----
const TABS = [['', 'Home', '首頁', '--yellow'], ['songs', 'Mic', '歌單', '--coral'], ['words', 'Book', '單字本', '--mint'], ['me', 'Person', '個人中心', '--blue']];
// 播放頁可收起導航列：底部只留一條把手，點一下或往上滑叫出來，4 秒沒動或點別處就收回。
let navTimer;
function navOpen(on) {
  clearTimeout(navTimer); nav.classList.toggle('open', on);
  $('#grip')?.setAttribute('aria-expanded', on); $('#grip')?.setAttribute('aria-label', on ? '收起選單' : '顯示選單');
  if (on) navTimer = setTimeout(() => navOpen(false), 4000);
}
function drawNav(cur, playing = false) {
  nav.hidden = cur === null;
  document.body.classList.toggle('playing', playing);
  const mini = playing && store.navHide;
  clearTimeout(navTimer); nav.className = mini ? 'mini' : '';
  const links = TABS.map(([p, i, l, c]) => `<a href="#/${p}" aria-label="${l}" style="--c:var(${c})" ${p === cur ? 'aria-current="page"' : ''}>${icon(i, 32)}</a>`).join('');
  nav.innerHTML = mini ? `<button id="grip" aria-expanded="false" aria-controls="navl" aria-label="顯示選單"><i></i></button><div id="navl">${links}</div>` : links;
  if (!mini) return;
  const g = $('#grip'); let y0 = null, swiped = false;
  g.onclick = () => { if (swiped) { swiped = false; return; } navOpen(!nav.classList.contains('open')); };
  g.onpointerdown = e => { y0 = e.clientY; swiped = false; };
  g.onpointermove = e => { if (y0 !== null && y0 - e.clientY > 12) { y0 = null; swiped = true; navOpen(true); } };
  g.onpointerup = g.onpointercancel = () => { y0 = null; };
  $('#navl').onpointerdown = () => navOpen(true); // 在選單上操作就重新計時
}
document.addEventListener('pointerdown', e => { if (nav.classList.contains('open') && !nav.contains(e.target)) navOpen(false); });
const latestBatch = () => D.songs.reduce((m, s) => (s.added > m ? s.added : m), '');
const songCard = s => `<a class="card song" href="#/song/${s.id}">${isNew(s, Date.now(), undefined, latestBatch()) ? '<span class="new">NEW</span>' : ''}<img src="${thumb(s)}" alt="" loading="lazy"><div><b>${esc(s.title)}</b><span class="muted t">${esc(s.artist)} · ${esc(s.level)}</span><p>${esc(s.note)}</p></div></a>`;
/** 今天、昨天、12/1、2025/12/1 */
function dayLabel(ms) {
  const d = new Date(ms), now = new Date(), day = x => Math.floor((x - x.getTimezoneOffset() * 60000) / 86400000);
  const diff = day(now) - day(d);
  if (diff === 0) return '今天';
  if (diff === 1) return '昨天';
  return (d.getFullYear() === now.getFullYear() ? '' : d.getFullYear() + '/') + (d.getMonth() + 1) + '/' + d.getDate();
}
const practiced = () => D.songs.filter(s => store.song(s.id).at).sort((a, b) => store.song(b.id).at - store.song(a.id).at);
const histCard = s => `<a class="card song" href="#/play/${s.id}"><img src="${thumb(s)}" alt="" loading="lazy"><div><b>${esc(s.title)}</b><span class="muted t">${dayLabel(store.song(s.id).at)} · ${esc(s.artist)}</span></div></a>`;
const empty = t => `<div class="empty"><img src="img/walk-1.webp" alt="">${t}</div>`;
const sec = (t, href) => `<div class="sec"><h2>${t}</h2>${href ? `<a href="${href}" aria-label="${t}：看全部">${icon('Arrow', 12)}</a>` : ''}</div>`;

function home() {
  drawNav('');
  const recent = practiced();
  const words = store.saved(), unsure = words.filter(w => !w.known).length, last = recent[0];
  app.innerHTML = `<div class="page"><header class="masthead"><div class="hero"><img src="img/icon.png" alt="Slime Booth 圖示"><h1>Slime Booth</h1></div>
  <p class="tagline">聽歌培養「外語耳」，選首喜歡的歌，增加多看到韓文單字的機會，開心地與韓文培養感情吧！</p></header>
  ${store.guideSeen ? '' : `<div class="card row first"><img src="img/walk-1.webp" alt=""><a class="grow" href="#/guide"><b>第一次來？</b><br><span class="muted">看看怎麼用 ›</span></a><button class="x" id="gx" aria-label="不再顯示">${icon('Close', 14)}</button></div>`}
  ${sec('新進歌曲', '#/songs/new')}<div class="hs">${byNewest(D.songs).slice(0, 10).map(songCard).join('')}</div>
  ${(setQueue(D.songs.filter(s => s.playlist === HOT)), '')}${sec('韓國人最近聽什麼？', '#/songs')}<div class="hs">${D.songs.filter(s => s.playlist === HOT).map(songCard).join('')}</div>
  ${sec('主題單字推薦')}<div class="hs">${D.themes.map(t => `<a class="card theme" href="#/theme/${t.id}"><span>${esc(t.title)}</span><span class="ko">${esc(t.words.slice(0, 3).join('、'))}</span><span class="muted">${esc(t.note)}</span></a>`).join('')}</div>
  ${last ? sec('繼續練') + `<a class="card song" href="#/play/${last.id}/${Math.max(0, store.song(last.id).line)}"><img src="${thumb(last)}" alt=""><div><b>${esc(last.title)}</b><span class="muted t">${esc(last.artist)} · 從第 ${Math.max(0, store.song(last.id).line) + 1} 句繼續</span></div></a>` + sec('練習紀錄', '#/history') + `<div class="hs">${recent.slice(0, 6).map(histCard).join('')}</div>` : ''}
  ${sec('單字本', '#/words')}<div class="card row">${words.length ? `<a class="grow" href="#/words">存了 ${words.length} 個單字<br><span class="muted">${unsure ? `${unsure} 個還不熟` : '全部記得了'}</span></a><button class="pill on" id="rv">開始複習</button>` : '<span class="muted">練歌時在單字卡上點兩下，單字就會收到這裡。</span>'}</div>
  ${sec('關於網站開發者')}${aboutMe()}</div>`;
  const b = $('#rv'); if (b) b.onclick = () => startReview(words);
  if ($('#gx')) $('#gx').onclick = () => { store.guideSeen = true; $('.first').remove(); };
}

const find = { q: '', list: '', tag: '' };
function songs() {
  drawNav('songs');
  const uniq = f => [...new Set(D.songs.flatMap(f))].filter(Boolean);
  const opts = (xs, cur) => xs.map(x => `<option value="${esc(x)}"${x === cur ? ' selected' : ''}>${esc(x)}</option>`).join('');
  app.innerHTML = `<div class="page"><h1>歌單</h1>
  <label class="search">${icon('Search', 16)}<input type="search" placeholder="搜尋歌名、歌手或單字" aria-label="搜尋歌曲" value="${esc(find.q)}"></label>
  <div class="selects"><select id="sl" aria-label="歌單"><option value="">全部歌單</option><option value="new"${find.list === 'new' ? ' selected' : ''}>新進歌曲</option>${opts(uniq(s => [s.playlist]), find.list)}${store.lists().length ? `<optgroup label="我的歌單">${store.lists().map(l => `<option value="my:${esc(l.id)}"${'my:' + l.id === find.list ? ' selected' : ''}>${esc(l.name)}</option>`).join('')}</optgroup>` : ''}</select>
  <select id="sg" aria-label="程度或主題"><option value="">全部主題</option><optgroup label="程度">${opts(uniq(s => [s.level]), find.tag)}</optgroup><optgroup label="主題">${opts(uniq(s => s.tags), find.tag)}</optgroup></select></div>
  <div id="mine" class="tags"></div><div id="sr" class="stack"></div></div>`;
  const list = () => {
    const q = find.q.trim().toLowerCase(), my = find.list.startsWith('my:') ? store.list(find.list.slice(3)) : null;
    if (find.list.startsWith('my:') && !my) find.list = '';
    const pool = my ? my.songs.map(id => songById[id]).filter(Boolean) : find.list === 'new' ? byNewest(D.songs).filter(s => isNew(s, Date.now(), NEW_LIST_DAYS)) : D.songs;
    const shown = pool.filter(s => (my || !find.list || find.list === 'new' || s.playlist === find.list) && (!find.tag || s.level === find.tag || s.tags.includes(find.tag))
      && (!q || [s.title, s.artist, s.note, ...s.tags, ...songWords(s).flatMap(w => [w, meta(w).zh])].some(x => x.toLowerCase().includes(q))));
    setQueue(shown);
    $('#sr').innerHTML = shown.map(songCard).join('') || empty(my ? '這個歌單還是空的。到歌曲頁按「加入我的歌單」。' : '找不到符合的歌。');
    const series = D.lists?.[find.list];
    $('#mine').innerHTML = my ? `<button class="ib" id="sh" aria-label="分享這個歌單">${icon('Share', 20)}</button><button class="pill" id="rn">改名</button><button class="pill" id="rm">刪除歌單</button>` : series ? '<button class="pill" id="sh">分享這個歌單</button>' : '';
    if (series) $('#sh').onclick = () => shareLink(`p/${series}.html`, `${find.list}｜Slime Booth 歌單`);
    if (!my) return;
    $('#sh').onclick = () => shareList(my);
    $('#rn').onclick = () => nameSheet('歌單改名', my.name, name => { store.renameList(my.id, name); songs(); });
    $('#rm').onclick = e => {
      if (e.currentTarget.dataset.sure) { store.deleteList(my.id); find.list = ''; songs(); toast('已刪除歌單'); return; }
      e.currentTarget.dataset.sure = 1; e.currentTarget.textContent = '再按一次刪除'; e.currentTarget.classList.add('on');
    };
  };
  $('input').oninput = e => { find.q = e.target.value; list(); };
  $('#sl').onchange = e => { find.list = e.target.value; list(); track(listPath(find.list)); };
  $('#sg').onchange = e => { find.tag = e.target.value; list(); };
  list();
}

function themePage(id) {
  const t = D.themes.find(x => x.id === id); if (!t) return go('#/');
  drawNav('');
  const inSongs = D.songs.filter(s => songWords(s).some(w => t.words.includes(w)));
  setQueue(inSongs);
  app.innerHTML = `<div class="page"><h1>${esc(t.title)}</h1><p>${esc(t.note)}</p>${t.words.map(w => wordRow(w)).join('')}${sec('這些單字出現在')}${inSongs.map(songCard).join('')}</div>`;
  app.querySelectorAll('[data-w]').forEach(b => b.onclick = () => {
    const w = b.dataset.w, s = inSongs.find(x => songWords(x).includes(w));
    wordSheet(w, s.id, firstLine(s, w), true, () => themePage(id));
  });
}

// 發音：用裝置內建的韓文語音；文法卡不唸，沒有韓文語音的裝置不顯示喇叭。
const canSay = (w, pos) => 'speechSynthesis' in window && pos !== '文法' && !w.startsWith('-') && (speechSynthesis.getVoices().length === 0 || speechSynthesis.getVoices().some(v => /^ko/i.test(v.lang)));
function say(w) {
  const u = new SpeechSynthesisUtterance(w), v = speechSynthesis.getVoices().find(x => /^ko/i.test(x.lang));
  u.lang = 'ko-KR'; u.rate = 1; if (v) u.voice = v;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}
const sayBtn = w => `<button class="say" data-say="${esc(w)}" aria-label="聽 ${esc(w)} 的發音">${icon('Speaker', 22)}</button>`;
document.addEventListener('click', e => { const b = e.target.closest('[data-say]'); if (b) { e.stopPropagation(); say(b.dataset.say); } }, true);
if ('speechSynthesis' in window) speechSynthesis.getVoices();
const wordRow = (w, extra = '', s) => { const m = meta(w, s), r = store.word(w), sp = canSay(w, m.pos); return `<div class="wrow${sp ? ' has-say' : ''}"><button class="card row" data-w="${esc(w)}" style="position:relative"><span class="grow"><span class="ko big">${esc(w)}</span><br>${esc(m.zh)}${r?.note ? `<br><span class="note muted">${esc(r.note)}</span>` : ''}</span>${extra || `<span class="muted${r?.saved ? ' mark' : ''}">${esc(m.pos)}</span>`}</button>${sp ? sayBtn(w) : ''}</div>`; };

function songPage(id) {
  const s = songById[id]; if (!s) return go('#/songs');
  drawNav('songs');
  const ws = songWords(s);
  app.innerHTML = `<div class="page"><img src="${thumb(s)}" alt="" style="width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:14px;background:var(--soft)">
  <div class="row"><div class="grow"><h1 class="ko">${esc(s.title)}</h1><span class="muted">${esc(s.artist)}</span></div><button class="ib" id="lyr" aria-label="查歌詞">${icon('Lyrics', 20)}</button><button class="ib" id="shs" aria-label="分享這首歌">${icon('Share', 20)}</button></div><p>${esc(s.note)}</p>
  <div class="tags"><span class="tag">${esc(s.level)}</span>${s.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
  <div class="two2"><a class="pill on" href="#/play/${s.id}">${icon('Play', 12)}開始練</a><button class="pill" id="al">${icon('Plus', 12)}加入我的歌單</button></div>
  ${sec(`這首歌的單字（${ws.length}）`)}${ws.map(w => wordRow(w, '', s)).join('')}</div>`;
  bindWords(s.id, () => songPage(id));
  if (!queue.includes(id)) setQueue(D.songs);
  $('#al').onclick = () => listSheet(id);
  $('#lyr').onclick = () => { openSheet(`<div class="row"><h1 class="grow">查歌詞</h1><button class="x" aria-label="關閉">${icon('Close', 18)}</button></div>${lyricLinks(s)}<p class="muted">會開新分頁搜尋，網站本身不放歌詞。</p>`); };
  $('#shs').onclick = () => {
    openSheet(`<div class="row"><h1 class="grow">分享與匯出</h1><button class="x" aria-label="關閉">${icon('Close', 18)}</button></div><div class="two2"><button class="pill" id="sl1">分享連結</button><button class="pill on" id="sl2">匯出單字卡</button></div><p class="muted">把重點單字卡存成圖，方便離線複習，也可以發限動分享唷！</p>`);
    $('#sl1').onclick = () => { closeSheet(); shareLink(`s/${s.id}.html`, `${s.title}｜Slime Booth`); };
    $('#sl2').onclick = () => cardSheet(() => songImage(s, s.keys.map(k => k.title), pickTen(s)), `SlimeBooth-${s.id}.png`, `${s.title}｜Slime Booth`);
  };
}

/** 把歌加進或移出我的歌單，也可以新建。 */
function listSheet(songId) {
  const draw = () => {
    openSheet(`<div class="row"><h1 class="grow">加入我的歌單</h1><button class="x" aria-label="關閉">${icon('Close', 18)}</button></div>
    <div class="tags">${store.lists().map(l => `<button class="pill" data-l="${esc(l.id)}" aria-pressed="${l.songs.includes(songId)}">${esc(l.name)}</button>`).join('') || '<span class="muted">還沒有歌單，先建一個吧。</span>'}</div>
    <label class="search"><input id="nn" placeholder="新歌單名稱，例如：通勤聽" aria-label="新歌單名稱" maxlength="20"></label><button class="pill on" id="mk" style="justify-self:start">建立並加入</button>`);
    sheet.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { const on = store.toggleInList(b.dataset.l, songId); b.setAttribute('aria-pressed', on); toast(on ? '已加入' : '已移出'); });
    $('#mk').onclick = () => { const l = store.createList($('#nn').value); store.toggleInList(l.id, songId); toast(`已加入「${l.name}」`); draw(); };
  };
  draw();
}
function nameSheet(title, value, done) {
  openSheet(`<div class="row"><h1 class="grow">${esc(title)}</h1><button class="x" aria-label="關閉">${icon('Close', 18)}</button></div><label class="search"><input id="nn" value="${esc(value)}" aria-label="歌單名稱" maxlength="20"></label><button class="pill on" id="ok" style="justify-self:start">儲存</button>`);
  $('#ok').onclick = () => { const v = $('#nn').value; closeSheet(); done(v); };
}
function bindWords(songId, redraw) {
  app.querySelectorAll('[data-w]').forEach(b => b.onclick = () => {
    const w = b.dataset.w, r = store.word(w), sid = songId || r?.song;
    wordSheet(w, sid, songId ? firstLine(songById[songId], w) : r?.line ?? 0, true, redraw, songId ? songById[songId] : null);
  });
}

let query = '', wordsTab = 'words'; // 分頁只在這次開網站時記住，重新打開一律從「單字」開始
function words() {
  drawNav('words');
  const all = store.saved(), notes = wordsTab === 'notes';
  app.innerHTML = `<div class="page"><div class="row"><h1 class="grow">單字本</h1>${!notes && all.length ? `<button class="ib" id="wc" aria-label="存成單字卡">${icon('Picture', 20)}</button><button class="ib" id="wcsv" aria-label="匯出 CSV">${icon('Download', 20)}</button><button class="pill on" id="rv">開始複習</button>` : ''}</div>
  <div class="seg" role="tablist" aria-label="單字本分頁"><button role="tab" data-t="words" aria-selected="${!notes}">單字</button><button role="tab" data-t="notes" aria-selected="${notes}">歌曲筆記</button></div>
  <label class="search">${icon('Search', 16)}<input type="search" placeholder="${notes ? '搜尋歌名、歌手或筆記' : '搜尋單字、意思或筆記'}" aria-label="${notes ? '搜尋歌曲筆記' : '搜尋單字'}" value="${esc(query)}"></label><div id="wl" class="stack"></div></div>`;
  app.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { if (wordsTab !== b.dataset.t) { wordsTab = b.dataset.t; words(); } });
  if ($('#rv')) $('#rv').onclick = () => startReview(store.saved());
  if ($('#wcsv')) $('#wcsv').onclick = () => download(wordsCsv(store.saved().map(r => ({ ...r, ...meta(r.w), song: songById[r.song]?.title || '' }))), 'SlimeBooth-words.csv', 'text/csv');
  if ($('#wc')) $('#wc').onclick = () => {
    const pick = new Set();
    openSheet(`<div class="row"><h1 class="grow">做成單字卡</h1><button class="x" aria-label="關閉">${icon('Close', 18)}</button></div><p class="muted">選 1 到 6 個字，做成一張可以存圖、發限動的單字卡。</p><div class="tags" id="wcl">${store.saved().map(r => `<button class="pill" aria-pressed="false" data-w="${esc(r.w)}">${esc(r.w)}</button>`).join('')}</div><button class="pill on" id="wcm" style="justify-self:center" disabled>做成圖卡</button>`);
    sheet.querySelectorAll('#wcl [data-w]').forEach(b => b.onclick = () => {
      const w = b.dataset.w;
      if (pick.has(w)) pick.delete(w); else if (pick.size < 6) pick.add(w); else return toast('最多 6 個字');
      b.setAttribute('aria-pressed', pick.has(w)); $('#wcm').disabled = !pick.size;
    });
    $('#wcm').onclick = () => cardSheet(() => wordCard([...pick].map(w => { const r = store.word(w), m = meta(w); return { w, zh: m.zh, pos: m.pos, note: r?.note || '', song: songById[r?.song]?.title || '' }; })), 'SlimeBooth-words.png', '我的單字卡｜Slime Booth');
  };
  const list = () => {
    const q = query.trim().toLowerCase();
    if (notes) {
      const shown = store.notes().filter(n => songById[n.id] && [songById[n.id].title, songById[n.id].artist, n.memo].some(x => x.toLowerCase().includes(q)));
      $('#wl').innerHTML = shown.map(n => noteCard(songById[n.id], n)).join('') || empty(store.notes().length ? '找不到符合的筆記。' : '練歌時按播放頁的筆記按鈕，<br>就能寫下這首歌的筆記。');
      $('#wl').querySelectorAll('.memo > button').forEach(b => b.onclick = () => {
        const c = b.parentElement, open = c.classList.toggle('open'); b.setAttribute('aria-expanded', open);
        if (open) $('textarea', c).focus();
      });
      $('#wl').querySelectorAll('.memo textarea').forEach(t => t.oninput = () => {
        store.setMemo(t.dataset.id, t.value); $('.pv', t.closest('.memo')).textContent = t.value;
      });
      return;
    }
    const shown = all.filter(r => [r.w, meta(r.w).zh, r.note].some(x => x.toLowerCase().includes(q)));
    $('#wl').innerHTML = shown.map(r => wordRow(r.w, `<span class="muted">${r.known ? '記得了' : '還不熟'}</span>`)).join('') || empty(all.length ? '找不到符合的單字。' : '練歌時在單字卡上點兩下，<br>單字就會收到這裡。');
    bindWords(null, words);
  };
  $('input').oninput = e => { query = e.target.value; list(); };
  list();
}
const noteCard = (s, n) => `<div class="card memo"><button aria-expanded="false"><img src="${thumb(s)}" alt="" loading="lazy"><span><b class="t">${esc(s.title)}</b><span class="muted t">${dayLabel(n.at || Date.now())} · ${esc(s.artist)}</span><span class="pv">${esc(n.memo)}</span></span></button>
  <div class="ed"><textarea data-id="${s.id}" aria-label="${esc(s.title)} 的筆記">${esc(n.memo)}</textarea><div class="row"><span class="muted grow">會自動存檔。</span><a class="pill on" href="#/play/${s.id}">${icon('Play', 12)}去練這首</a></div></div></div>`;

function startReview(list) { review = new Review(list); go('#/review'); }
function reviewPage() {
  drawNav('words');
  if (!review) return go('#/words');
  while (review.current && !store.word(review.current)?.saved) review.drop(review.current);
  const w = review.current;
  if (!w) {
    const n = review.unsure.length;
    app.innerHTML = `<div class="review"><h1>單字複習</h1><div style="margin:auto;text-align:center">${empty(n ? `這一輪 ${review.queue.length} 個單字，還有 ${n} 個不熟。` : '這一輪都記得了！')}<div class="row" style="justify-content:center">${n ? '<button class="pill on" id="ag">再練不熟的</button>' : ''}<button class="pill ${n ? '' : 'on'}" id="dn">完成</button></div></div></div>`;
    if (n) $('#ag').onclick = () => { review.again(); reviewPage(); };
    $('#dn').onclick = () => go('#/words');
    return;
  }
  const m = meta(w), r = store.word(w), s = songById[r.song];
  app.innerHTML = `<div class="review"><div class="row"><h1 class="grow">單字複習</h1><span>${review.pos + 1} / ${review.queue.length}</span></div>
  <div class="flip" id="fl" role="button" tabindex="0"><span class="front">${esc(w)}</span>${canSay(w, m.pos) ? sayBtn(w) : ''}${review.flipped ? `<span class="gloss">${esc(m.zh)}</span><span class="muted">${esc(m.pos)}</span>${r.note ? `<span class="note muted">${esc(r.note)}</span>` : ''}${s ? `<button class="pill" id="ls">回到那一句聽</button><span class="muted">${esc(s.title)} · ${esc(s.artist)}</span>` : ''}` : '<span class="muted">點一下看意思</span>'}</div>
  <div class="two"><button id="no">還不熟</button><button id="ok" class="on">記得了</button></div></div>`;
  const flip = () => { review.flipped = !review.flipped; reviewPage(); };
  $('#fl').onclick = flip;
  $('#fl').onkeydown = e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); flip(); } };
  if ($('#ls')) $('#ls').onclick = e => { e.stopPropagation(); go(`#/play/${s.id}/${r.line}`); };
  const ans = k => { store.answered(w, k); store.markDay(); review.answer(k); reviewPage(); };
  $('#no').onclick = () => ans(false); $('#ok').onclick = () => ans(true);
}

function history() {
  drawNav('');
  const list = practiced();
  setQueue(list);
  app.innerHTML = `<div class="page"><h1>練習紀錄</h1>${list.length ? list.map(s => `<a class="card row" href="#/play/${s.id}/${Math.max(0, store.song(s.id).line)}"><img src="${thumb(s)}" alt="" style="width:96px;aspect-ratio:16/9;object-fit:cover;border-radius:8px;background:var(--soft)"><span class="grow"><b class="t" style="display:block">${esc(s.title)}</b><span class="muted">${dayLabel(store.song(s.id).at)} · ${esc(s.artist)}</span></span></a>`).join('') : empty('練過的歌會依時間排在這裡。')}</div>`;
}

function download(text, name, type) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function stats() {
  const now = Date.now(), d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const week = D.songs.filter(s => store.song(s.id).at >= d.getTime()).length, saved = store.saved();
  const tile = (n, t) => `<div class="card stat"><b>${n}</b><span class="muted">${t}</span></div>`;
  return `<div class="two2">${tile(streak(store.days, now), '連續練習天數')}${tile(week, '這週練的歌')}${tile(saved.length, '收藏的單字')}${tile(saved.filter(r => r.known).length, '記得了的單字')}</div>`;
}
function me() {
  drawNav('me');
  const n = D.songs.filter(s => store.song(s.id).at).length;
  app.innerHTML = `<div class="page"><div class="row brand"><img src="img/walk-1.webp" alt=""><div><h1>個人中心</h1><a class="muted" href="#/history">練過 ${n} 首，看練習紀錄</a></div></div>
  ${stats()}
  <div id="crowd">${crowdCard()}</div>
  <a class="card row guide-link" href="#/guide"><img src="img/walk-1.webp" alt=""><span class="grow"><b>使用說明</b><br><span class="muted">看圖學會怎麼練、怎麼記</span></span>${icon('Arrow', 12)}</a>
  <div class="card"><p>單字和筆記只存在這支手機的瀏覽器裡。</p><p class="muted">太久沒開，iPhone 可能會清掉。請把網站「加入主畫面」，也可以偶爾備份。</p></div>
  <div class="card row"><div class="grow"><p>播放時收起導航列</p><p class="muted">播放頁底部只留一條把手，點一下或往上滑就會出現。</p></div><button class="pill" id="nh" role="switch" aria-checked="${store.navHide}">${store.navHide ? '開' : '關'}</button></div>
  <div class="tags"><button class="pill" id="ex">備份成檔案</button><label class="pill" tabindex="0">從備份還原<input type="file" id="im" accept="application/json,.json" class="back"></label></div>
  ${sec('關於網站開發者')}${aboutMe()}
  <div class="card"><p>資料來源</p><p class="muted">影片與字幕由 YouTube 播放。這裡不提供整首歌詞；歌曲與字幕的權利屬於原作者。介面字型：縫合像素字體（SIL OFL 1.1）。</p></div></div>`;
  $('#nh').onclick = e => { store.navHide = !store.navHide; e.currentTarget.setAttribute('aria-checked', store.navHide); e.currentTarget.textContent = store.navHide ? '開' : '關'; };
  $('#ex').onclick = () => download(store.export(), 'SlimeBooth-backup.json', 'application/json');
  $('#im').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const c = store.import(await f.text()); me(); toast(`已還原 ${c} 個單字`); } catch { toast('這個檔案不是 Slime Booth 的備份'); }
  };
}

// ---- 使用說明 ----
// 截圖由 tools/guide/shots.mjs 自動拍；編號標註用網頁疊上去，改字不用重拍。
const shot = (src, alt, dots) => `<figure class="phone"><img src="guide/${src}.webp" alt="${alt}" loading="lazy">${dots.map(([n, x, y]) => `<span class="dot" style="left:${x}%;top:${y}%">${n}</span>`).join('')}</figure>`;
const legend = items => `<ol class="legend">${items.map(t => `<li>${t}</li>`).join('')}</ol>`;
function guide() {
  drawNav('me');
  if (!store.guideSeen) store.guideSeen = true;
  app.innerHTML = `<div class="page guide">
  <a class="muted back-link" href="#/me"><span style="display:inline-block;transform:scaleX(-1)">${icon('Arrow', 10)}</span> 回個人中心</a>
  <div class="row brand"><img src="img/walk-1.webp" alt=""><h1>使用說明</h1></div>
  <div class="card big-idea"><b>最重要的一件事</b><p>不用排計畫，也不用一次學很多。多聽歌、多看字，讓自己常常碰到韓文，就會慢慢變強！</p></div>

  <details class="fold" id="g-start"><summary><span class="fold-ic">${icon('Play', 18)}</span><span class="grow"><b>三步驟上手</b><br><span class="muted">第一次來先看這裡</span></span><i class="chev"></i></summary><div class="fold-body">
  <h2 class="step"><span>1</span>挑一首歌</h2>
  <p>從「歌單」找歌。可以搜歌名、歌手，也可以直接搜想學的單字，看看哪首歌有用到。</p>
  ${shot('step1-songs', '歌單頁截圖', [[1, 7, 7], [2, 7, 13.4], [3, 54, 13.4], [4, 7, 22.5]])}
  ${legend(['搜尋歌名、歌手，或輸入單字找歌', '依歌單挑：歌手系列、新進歌曲、你自己建的歌單', '依程度或主題挑：戀愛、打氣、派對…', '點歌曲卡看介紹和單字，按「開始練」'])}

  <h2 class="step"><span>2</span>邊看 MV 邊看單字卡</h2>
  <p>按下播放，唱到哪一句，那一句的單字卡就會跳出來。歌詞看影片裡的韓文字幕就好。</p>
  ${shot('step2-player', '播放頁截圖', [[1, 7, 3.5], [2, 7, 27], [3, 7, 52], [4, 7, 81.5]])}
  ${legend(['MV 和韓文字幕（沒出現就按影片裡的 CC）', '史萊姆走到哪，就是唱到第幾句；拖曳可以跳句', '這一句的單字卡', '練唱工具：放慢、整首單字、筆記、單句重複、區間重播'])}

  <h2 class="step"><span>3</span>點兩下，收進單字本</h2>
  <p>看到不會的字，在單字卡上<b>連點兩下</b>就收藏起來，之後到「單字本」翻卡複習。</p>
  <div class="tapdemo" aria-hidden="true"><div class="w saved demo-w"><span class="ko">아픔</span>痛苦<i class="finger"></i></div><span class="demo-toast">已收藏</span></div>
  <p class="muted">只點一下，會打開這個字的說明和發音。</p>

  </div></details>
  <details class="fold" id="g-feat"><summary><span class="fold-ic">${icon('Lines', 18)}</span><span class="grow"><b>特色功能</b><br><span class="muted">單字一覽、練唱工具、複習、筆記</span></span><i class="chev"></i></summary><div class="fold-body">

  <details class="sub"><summary>整首單字一覽<i class="chev"></i></summary><div class="sub-body">
  <p>想先預習、或找某個字在哪一句？打開「整首單字」，每一句的單字一次列出來，點一句就跳過去聽。</p>
  ${shot('feat-all', '整首單字截圖', [[1, 7, 41], [2, 31, 85]])}
  ${legend(['每一句的單字，前面的數字是第幾句', '按這顆在「單字卡」和「整首單字」之間切換'])}

  </div></details>
  <details class="sub"><summary>練唱工具<i class="chev"></i></summary><div class="sub-body">
  <p>聽不清楚、跟不上，就用這些按鍵慢慢練：</p>
  <div class="abdemo" aria-hidden="true"><div class="ab-track"><b class="ab-a">A</b><b class="ab-b">B</b><img src="img/walk-1.webp" alt=""></div><span class="muted">按 A、再按 B，就在這一段來回重播</span></div>
  <ul class="tools">
    <li><span class="kbd">1x</span>放慢：1 倍 → 0.75 倍 → 0.5 倍</li>
    <li><span class="kbd">${icon('RepeatOne', 20)}</span>單句重複：同一句一直播，練到會唱</li>
    <li><span class="kbd">AB</span>區間重播：第一次按是起點，第二次按是終點，再按一次取消</li>
    <li><span class="kbd">${icon('EndStop', 16)}</span>播完後：停止、單曲循環、自動播下一首</li>
    <li><span class="kbd">${icon('Previous', 18)}</span>上一句、下一句：直接跳句</li>
  </ul>

  </div></details>
  <details class="sub"><summary>單字本與複習<i class="chev"></i></summary><div class="sub-body">
  <p>收藏的字都在「單字本」。按「開始複習」翻卡：先想意思，點一下看答案，再選「記得了」或「還不熟」。</p>
  <div class="phones">${shot('feat-words', '單字本截圖', [[1, 84, 4.5], [2, 55, 26]])}${shot('feat-review', '複習截圖', [[3, 22, 39], [4, 50, 89]])}</div>
  ${legend(['開始複習', '每個字記得了沒，一眼看得到', '先想意思，點一下翻到答案', '還不熟的字，下一輪會再出現'])}

  </div></details>
  <details class="sub"><summary>歌曲筆記與查歌詞<i class="chev"></i></summary><div class="sub-body">
  <p>播放時按「歌曲筆記」，可以寫下這首歌想記住的地方，也能查韓文歌詞和中文翻譯。寫過的筆記，都會整理在單字本的「歌曲筆記」分頁。</p>
  <div class="phones">${shot('feat-notes', '歌曲筆記截圖', [[1, 7, 66], [2, 7, 76]])}${shot('feat-notebook', '歌曲筆記分頁截圖', [[3, 62, 10], [4, 7, 29]])}</div>
  ${legend(['查歌詞：開 Naver 看韓文歌詞、開 Google 找中文翻譯', '筆記會自動存檔', '單字本的「歌曲筆記」分頁', '點開就能改，也能直接去練這首'])}

  </div></details>
  <details class="sub"><summary>歌曲頁：查歌詞、分享、自己的歌單<i class="chev"></i></summary><div class="sub-body">
  ${shot('feat-song', '歌曲頁截圖', [[1, 72, 25], [2, 86, 25], [3, 62, 51]])}
  ${legend(['查歌詞', '分享給朋友：貼到 Threads、LINE 會出現這首歌的預覽圖', '加入我的歌單：把想練的歌收在一起，也能分享整個歌單'])}

  </div></details>
  </div></details>
  <details class="fold" id="g-use"><summary><span class="fold-ic">${icon('Mic', 18)}</span><span class="grow"><b>活用方式</b><br><span class="muted">一首歌練一週、不同時間的用法</span></span><i class="chev"></i></summary><div class="fold-body">
  <div class="card big-idea"><p>練多少都可以，沒有標準答案。只要多聽歌、多看字，常常碰到韓文，耳朵和眼睛就會慢慢習慣。</p></div>

  <h3>一首歌練一週（參考就好）</h3>
  <ol class="timeline">
    <li><b>第 1 天</b>先聽整首，看單字卡跳出來，不用背。</li>
    <li><b>第 2 天</b>再聽一次，把不會的字點兩下收藏。</li>
    <li><b>第 3 天</b>用 0.75 倍和單句重複，跟著副歌唱。</li>
    <li><b>第 4 天</b>查歌詞、看翻譯，把想記住的寫進歌曲筆記。</li>
    <li><b>第 5 天</b>到單字本翻卡複習，再聽一次，會發現聽懂更多了。</li>
  </ol>

  <h3>不同時間的用法</h3>
  <div class="uses">
    <div class="card"><b>通勤、走路</b><p>戴耳機開「單句重複」，一句一句聽熟。</p></div>
    <div class="card"><b>睡前五分鐘</b><p>打開單字本翻幾張卡就好。</p></div>
    <div class="card"><b>搭配家教課</b><p>上課前先練指定的歌，課後把學到的文法寫進歌曲筆記，下次上課拿出來問。</p></div>
  </div>

  </div></details>
  <details class="fold" id="g-tip"><summary><span class="fold-ic">${icon('Star', 18)}</span><span class="grow"><b>小技巧</b><br><span class="muted">加入主畫面、收起導航列、備份</span></span><i class="chev"></i></summary><div class="fold-body">

  <details class="sub"><summary>加入主畫面，像 App 一樣全螢幕<i class="chev"></i></summary><div class="sub-body">
  <p>沒有網址列和工具列，畫面更大，資料也比較不會被手機清掉。</p>
  <div class="uses">
    <div class="card"><b>iPhone（Safari）</b><ol class="steps"><li>點下方的分享 <span class="kbd small">${icon('Share', 14)}</span></li><li>往下滑，選「加入主畫面」</li><li>按右上角「新增」</li></ol></div>
    <div class="card"><b>Android（Chrome）</b><ol class="steps"><li>點右上角 ⋮</li><li>選「加到主畫面」或「安裝應用程式」</li><li>按「新增」</li></ol></div>
  </div>

  </div></details>
  <details class="sub"><summary>播放時收起導航列<i class="chev"></i></summary><div class="sub-body">
  <p>播放頁底部只留一條小把手，畫面更大。點一下或往上滑就會出現，可以在個人中心關掉。</p>
  <div class="navdemo" aria-hidden="true"><div class="nd-screen"></div><div class="nd-grip"><i></i></div><div class="nd-nav">${['Home', 'Mic', 'Book', 'Person'].map(i => icon(i, 22)).join('')}</div><i class="finger"></i></div>

  </div></details>
  <details class="sub"><summary>記得偶爾備份<i class="chev"></i></summary><div class="sub-body">
  <p>單字和筆記只存在這支手機的瀏覽器裡。換手機前，先到個人中心「備份成檔案」，到新手機再「從備份還原」。</p>
  <p class="muted">本站用不含個人資料的匿名統計，只看有多少人來、看了哪些頁面，讀不到你的單字和筆記。</p>
  ${shot('tip-backup', '個人中心截圖', [[1, 5, 63.5]])}

  </div></details>
  </div></details>
  <details class="fold" id="g-faq"><summary><span class="fold-ic">${icon('Notebook', 18)}</span><span class="grow"><b>常見問題</b><br><span class="muted">影片不能播、單字會不會不見…</span></span><i class="chev"></i></summary><div class="fold-body">
  <div class="faq">
    <details><summary>影片不能播放？</summary><p>有些 MV 官方不開放在其他網站播放，按影片裡的「YouTube에서 보기」到 YouTube 看。網路不穩時，重新整理一下。</p></details>
    <details><summary>為什麼網站沒有整首歌詞？</summary><p>歌詞的版權屬於原作者，這裡只放單字卡和文法重點。歌詞請看影片的韓文字幕，或按「查歌詞」。</p></details>
    <details><summary>沒有字幕怎麼辦？</summary><p>先按影片裡的 CC 打開字幕。有些歌官方沒有韓文字幕，網站會提醒你，這時就專心聽、跟著單字卡練。</p></details>
    <details><summary>單字卡跟歌對不太上？</summary><p>有些歌的時間是用聲音比對的，可能差一點點。可以按上一句、下一句，或拖曳史萊姆調整。發現明顯對不上，歡迎到 IG 告訴我。</p></details>
    <details><summary>收藏的單字會不見嗎？</summary><p>清除瀏覽資料，或 iPhone 太久沒開網站，資料可能被清掉。加入主畫面、偶爾備份就比較安心。</p></details>
    <details><summary>想練的歌沒有？</summary><p>歡迎到 IG 許願，我會陸續加歌。</p></details>
  </div>
  </div></details>
  <a class="pill on" href="#/songs" style="align-self:center">${icon('Play', 12)}開始挑歌</a>
  </div>`;
}

// ---- 面板 ----
let sheetClose = null, sheetFrom = null;
function openSheet(html, onClose) {
  sheetFrom = document.activeElement;
  sheet.innerHTML = `<div role="dialog" aria-modal="true" aria-label="面板">${html}</div>`; sheet.hidden = false; sheetClose = onClose;
  sheet.onclick = e => { if (e.target === sheet) closeSheet(); };
  $('.x', sheet).onclick = closeSheet; $('.x', sheet).focus({ preventScroll: true });
}
function closeSheet() { if (sheet.hidden) return; sheet.hidden = true; sheet.innerHTML = ''; const f = sheetClose; sheetClose = null; f?.(); if (sheetFrom?.isConnected) sheetFrom.focus({ preventScroll: true }); }
addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

function wordSheet(w, song, line, listen, onClose, ctx) {
  const m = meta(w, ctx), r = store.word(w);
  openSheet(`<div class="row"><span class="ko big grow">${esc(w)}</span><button class="x" aria-label="關閉">${icon('Close', 18)}</button></div><p>${esc(m.zh)} <span class="muted">· ${esc(m.pos)}</span></p>
  <textarea placeholder="這個單字的筆記…" aria-label="單字筆記">${esc(r?.note || '')}</textarea>
  <div class="tags"><button class="pill" id="sv"></button><button class="pill" id="cp">複製單字</button>${listen && songById[song] ? '<button class="pill" id="ls">回到那一句聽</button>' : ''}</div>`, onClose);
  const label = () => { const on = !!store.word(w)?.saved; $('#sv').textContent = on ? '已收藏' : '收藏單字'; $('#sv').setAttribute('aria-pressed', on); };
  label();
  $('#sv').onclick = () => { store.toggle(w, song, line); label(); };
  $('#cp').onclick = () => copy(w, '已複製單字');
  $('textarea', sheet).oninput = e => store.setNote(w, e.target.value, song, line);
  if ($('#ls')) $('#ls').onclick = () => { sheetClose = null; closeSheet(); go(`#/play/${song}/${line}`); };
}

// ---- 播放頁 ----
let ytReady;
function loadYT() {
  return ytReady ??= new Promise((ok, no) => {
    window.onYouTubeIframeAPIReady = () => ok(window.YT);
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { ytReady = undefined; s.remove(); no(new Error('YouTube 載入失敗')); };
    document.head.append(s);
  });
}
const SPEEDS = [1, 0.75, 0.5];

function play(id, start) {
  const s = songById[id]; if (!s) return go('#/songs');
  drawNav('songs', true);
  const L = s.lines, loop = new Loop(), keyAt = new Map(s.keys.flatMap(k => k.lines.map(n => [n, k])));
  let yt = null, time = 0, playing = false, lastSeek = 0, speed = 0, all = false, shown = -2, dragTo = null, dead = false, tick;
  const startAt = Number.isInteger(start) && start >= 0 && start < L.length ? start : null;
  if (startAt !== null) time = seekTarget(L, startAt);
  app.innerHTML = `<div class="player"><div class="frame"><div class="vid"><div id="yt"></div></div><div class="info"><div class="row"><span class="grow t">${esc(s.title)}</span><span id="cnt"></span></div><div class="muted t">${esc(s.artist)}</div>
  <div class="track" id="tr" role="slider" tabindex="0" aria-label="歌曲進度" aria-valuemin="1" aria-valuemax="${L.length}"><canvas></canvas><img src="img/walk-1.webp" alt=""></div></div></div>
  <div class="err" id="err" hidden></div>${s.subs && s.subs !== 'official' ? `<p class="subs">${s.subs === 'auto' ? '這首只有自動字幕，可能不準' : '這首沒有韓文字幕'}，請專心聽，跟著單字卡練。</p>` : ''}<div class="stage" id="st"></div>
  <div class="keys"><button class="key" id="kv" aria-label="速度">1x</button><button class="key" id="kl" aria-label="整首單字" aria-pressed="false">${icon('Lines', 22)}</button><button class="key" id="kn" aria-label="歌曲筆記">${icon('Notebook', 24)}</button><button class="key" id="kr" aria-label="單句重複" aria-pressed="false">${icon('RepeatOne', 26)}</button><button class="key" id="ka" aria-label="區間重播" aria-pressed="false">AB</button></div>
  <div class="trans"><button id="em" class="side"></button><button id="pv" aria-label="前一句">${icon('Previous', 30)}</button><button id="pp" class="play" aria-label="播放">${icon('Play', 22)}</button><button id="nx" aria-label="後一句">${icon('Next', 30)}</button><span class="side" aria-hidden="true"></span></div></div>`;
  const st = $('#st'), tr = $('#tr'), cv = $('canvas', tr), slime = $('img', tr);

  const cur = () => { if (loop.one >= 0) return loop.one; const i = indexAt(L, time), r = loop.range; return r ? Math.min(r[1], Math.max(r[0], i)) : i; };
  const seek = t => { lastSeek = performance.now(); time = t; yt?.seekTo(t, true); };
  const goLine = i => { i = Math.max(0, Math.min(L.length - 1, i)); loop.moved(i); seek(seekTarget(L, i)); yt?.playVideo(); draw(); };

  const card = w => `<button class="w${store.word(w)?.saved ? ' saved' : ''}" data-c="${esc(w)}"><span class="ko">${esc(w)}</span>${esc(meta(w, s).zh)}</button>`;
  function stage() {
    const i = cur();
    if (all) {
      st.innerHTML = `<div class="linelist" style="margin:0">${L.map((l, n) => l.w.length || keyAt.has(n) ? `<button data-l="${n}" class="${n === i ? 'cur' : ''}"><span>${n + 1}</span><span class="ko">${esc(l.w.join('、') || keyAt.get(n).title)}</span></button>` : '').join('')}</div>`;
      $('.cur', st)?.scrollIntoView({ block: 'center' });
      st.querySelectorAll('[data-l]').forEach(b => b.onclick = () => goLine(+b.dataset.l));
      return;
    }
    if (i < 0) { st.innerHTML = `<div style="text-align:center" class="muted">按下播放，單字會跟著歌出現。<br>歌詞請看影片的韓文字幕；沒出現的話，按影片裡的 CC。</div>`; return; }
    const k = keyAt.get(i), ws = L[i].w;
    st.innerHTML = `<div>${k ? `<div class="keyline"><span class="ko">${esc(k.title)}</span><p class="note card">${esc(k.note)}</p></div>` : ''}${ws.length ? `<div class="words">${ws.map(card).join('')}</div>` : k ? '' : '<p class="muted" style="text-align:center">這一句沒有單字卡，看字幕跟著唱吧。</p>'}</div>`;
    st.scrollTop = 0;
    st.querySelectorAll('[data-c]').forEach(bindCard);
  }
  // 點一下開面板，兩下收藏。
  function bindCard(b) {
    let timer = 0; const w = b.dataset.c, line = cur();
    b.onclick = e => {
      if (timer) { clearTimeout(timer); timer = 0; const on = store.toggle(w, s.id, line); b.classList.toggle('saved', on); toast(on ? '已收藏' : '已取消收藏'); return; }
      const open = () => { timer = 0; if (!dead) wordSheet(w, s.id, line, false, () => { if (!dead) stage(); }, s); };
      if (e.detail === 0) open(); else timer = setTimeout(open, 280); // 鍵盤操作直接開
    };
  }
  let frame = 0;
  function track(i) {
    const W = tr.clientWidth, H = tr.clientHeight; if (!W) return;
    const dpr = devicePixelRatio || 1, c = cv.getContext('2d');
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const X = n => 22 + (W - 44) * n / Math.max(1, L.length - 1), here = X(Math.max(0, i)), m = loop.marked;
    for (let x = 0; x + 4 <= W; x += 8) {
      const inR = m && x + 4 >= X(m[0]) - 4 && x <= X(m[1]) + 4;
      c.fillStyle = inR ? '#ee9a86' : x <= here ? '#141416' : '#c3c4c8'; c.fillRect(x, H - 5, 4, 4);
    }
    slime.style.transform = `translateX(${here - 22}px)`;
  }
  function draw(force) {
    const i = dragTo ?? cur(), m = loop.marked;
    $('#cnt').textContent = `${Math.max(0, i + 1)} / ${L.length}`;
    tr.setAttribute('aria-valuenow', Math.max(1, i + 1)); tr.setAttribute('aria-valuetext', `第 ${Math.max(1, i + 1)} 句`);
    track(i);
    $('#kr').setAttribute('aria-pressed', loop.one >= 0); $('#ka').setAttribute('aria-pressed', !!m); $('#ka').textContent = m && loop.b < 0 ? 'A_' : 'AB';
    const now = cur();
    if (now !== shown || force) {
      const moved = now !== shown; shown = now;
      if (!all || force) stage(); else { st.querySelectorAll('[data-l]').forEach(b => b.classList.toggle('cur', +b.dataset.l === now)); }
      if (moved && now >= 0) store.setSong(s.id, { line: now });
    }
    if (all) st.querySelectorAll('[data-l]').forEach(b => b.classList.toggle('in', !!m && +b.dataset.l >= m[0] && +b.dataset.l <= m[1]));
  }

  $('#kv').onclick = e => { speed = (speed + 1) % SPEEDS.length; yt?.setPlaybackRate(SPEEDS[speed]); e.currentTarget.textContent = SPEEDS[speed] + 'x'; e.currentTarget.setAttribute('aria-pressed', speed > 0); };
  $('#kl').onclick = e => { all = !all; e.currentTarget.setAttribute('aria-pressed', all); draw(true); };
  $('#kn').onclick = () => {
    openSheet(`<div class="row"><h1 class="grow">歌曲筆記</h1><button class="x" aria-label="關閉">${icon('Close', 18)}</button></div>${lyricLinks(s)}<textarea style="min-height:160px" placeholder="寫下這首歌想記住的地方…" aria-label="歌曲筆記">${esc(store.song(s.id).memo)}</textarea><p class="muted">會自動存檔。</p>`);
    $('textarea', sheet).oninput = ev => store.setMemo(s.id, ev.target.value);
  };
  $('#kr').onclick = () => { loop.toggleOne(cur()); draw(true); };
  $('#ka').onclick = () => {
    loop.pressAB(cur()); const m = loop.marked;
    toast(!m ? '已取消區間重播' : loop.b < 0 ? `從第 ${m[0] + 1} 句開始，到最後一句時再按一次` : `重播第 ${m[0] + 1} 到 ${m[1] + 1} 句`);
    draw(true);
  };
  $('#pv').onclick = () => goLine(loop.step(cur(), -1, L.length)); $('#nx').onclick = () => goLine(loop.step(cur(), 1, L.length));
  $('#pp').onclick = () => { if (!yt) return; playing ? yt.pauseVideo() : yt.playVideo(); };
  const END = { stop: ['EndStop', '播完停止'], one: ['EndLoop', '單曲循環'], next: ['EndNext', '播下一首'] };
  const drawEnd = () => { const [ic, label] = END[store.endMode]; $('#em').innerHTML = icon(ic, 24); $('#em').setAttribute('aria-label', `播完後：${label}`); };
  $('#em').onclick = () => { store.endMode = END_MODES[(END_MODES.indexOf(store.endMode) + 1) % END_MODES.length]; drawEnd(); toast(`播完後：${END[store.endMode][1]}`); };
  drawEnd();
  function ended() {
    if (store.endMode === 'one') { loop.clear(); seek(0); yt?.playVideo(); return; }
    const nxt = store.endMode === 'next' ? nextIn(queue.includes(s.id) ? queue : D.songs.map(x => x.id), s.id) : null;
    if (nxt) { autoplayNext = true; go(`#/play/${nxt}`); toast(`下一首：${songById[nxt].title}`); }
  }
  // 播放時螢幕不關；暫停、離開就放開。瀏覽器不支援就照常。
  let lock = null;
  async function awake(on) {
    try {
      if (on && !lock && 'wakeLock' in navigator && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); }
      else if (!on && lock) { const l = lock; lock = null; await l.release(); }
    } catch { lock = null; }
  }
  const onVisible = () => awake(playing && !dead); document.addEventListener('visibilitychange', onVisible);
  const at = e => { const r = tr.getBoundingClientRect(); return Math.round(Math.min(1, Math.max(0, (e.clientX - r.left - 22) / (r.width - 44))) * (L.length - 1)); };
  tr.onpointerdown = e => { tr.setPointerCapture(e.pointerId); dragTo = at(e); draw(); };
  tr.onpointermove = e => { if (dragTo !== null) { dragTo = at(e); draw(); } };
  tr.onpointerup = () => { if (dragTo !== null) { const i = dragTo; dragTo = null; goLine(i); } };
  tr.onpointercancel = () => { dragTo = null; draw(); };
  tr.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); goLine(loop.step(cur(), d, L.length)); } };
  const onResize = () => track(cur()); addEventListener('resize', onResize);

  const fail = t => { const el = $('#err'); if (el) { el.textContent = t; el.hidden = false; } };
  loadYT().then(YT => {
    if (dead) return;
    const p = new YT.Player('yt', {
      videoId: s.youtube, width: '100%', height: '100%',
      playerVars: { playsinline: 1, rel: 0, hl: 'ko', cc_load_policy: 1, cc_lang_pref: 'ko', start: Math.floor(time), origin: location.origin },
      events: {
        onReady: () => {
          if (dead) return; yt = p; if (startAt !== null) seek(seekTarget(L, startAt));
          if (autoplayNext) { autoplayNext = false; p.playVideo(); }
          tick = setInterval(step, 100);
        },
        onStateChange: e => {
          if (dead) return;
          playing = e.data === 1 || e.data === 3;
          awake(playing);
          if (e.data === 0) ended();
          if (e.data === 1) { $('#err').hidden = true; yt?.setPlaybackRate(SPEEDS[speed]); captions(); store.setSong(s.id, { at: Date.now() }); store.markDay(); }
          $('#pp').innerHTML = icon(playing ? 'Pause' : 'Play', 22); $('#pp').setAttribute('aria-label', playing ? '暫停' : '播放');
        },
        onError: e => fail(e.data === 101 || e.data === 150 ? '這支影片不開放在其他網站播放。' : `影片播放出錯（${e.data}），請檢查網路後再試一次。`),
      },
    });
  }).catch(() => { if (!dead) fail('YouTube 載入失敗，請檢查網路，或關掉擋廣告的外掛再重新整理。'); });
  // 影片小，字幕放大兩級。官方文件沒列這個選項，失效時只是維持原本大小。
  let capsDone = false;
  function captions() {
    if (capsDone) return; capsDone = true;
    setTimeout(() => { try { yt?.setOption('captions', 'fontSize', 2); } catch { /* 不支援就算了 */ } }, 800);
  }
  let n = 0;
  function step() {
    if (dead || !yt) return;
    if (playing && ++n % 3 === 0) { frame = (frame + 1) % 4; slime.src = `img/walk-${frame + 1}.webp`; }
    if (performance.now() - lastSeek < 600) return;
    const t = yt.getCurrentTime(); if (!Number.isFinite(t)) return;
    if (t === 0 && time > 0 && !playing) return; // 還沒開始播，保留要從哪句開始
    time = t;
    const r = loop.range, j = r && playing ? repeatJump(L, r[0], r[1], t) : null;
    if (j !== null) seek(j);
    draw();
  }
  draw(true);
  leave = () => { dead = true; clearInterval(tick); removeEventListener('resize', onResize); document.removeEventListener('visibilitychange', onVisible); awake(false); try { yt?.destroy(); } catch { /* 已經移除 */ } };
}

/** 查歌詞：網站不存歌詞，只開 Naver（韓文歌詞）和 Google（中文翻譯）的搜尋結果，一律開新分頁。 */
function lyricLinks(s) {
  const ko = x => x.split(' (')[0];
  const naver = 'https://search.naver.com/search.naver?query=' + encodeURIComponent(`${ko(s.artist)} ${ko(s.title)} 가사`);
  const google = 'https://www.google.com/search?q=' + encodeURIComponent(`${s.title} ${s.artist} 中字 歌詞`);
  return `<div class="two2"><a class="pill" href="${naver}" target="_blank" rel="noopener">韓文歌詞（Naver）</a><a class="pill" href="${google}" target="_blank" rel="noopener">中文翻譯（Google）</a></div>`;
}
/** 畫圖卡並顯示預覽，按「存圖／分享」才真的分享（手機要求在點擊當下觸發）。 */
async function cardSheet(make, name, title) {
  openSheet(`<div class="row"><h1 class="grow">單字卡</h1><button class="x" aria-label="關閉">${icon('Close', 18)}</button></div><p class="muted">畫圖中…</p>`);
  const c = await make();
  openSheet(`<div class="row"><h1 class="grow">單字卡</h1><button class="x" aria-label="關閉">${icon('Close', 18)}</button></div><img class="card-preview" alt="單字卡預覽" src="${c.toDataURL('image/png')}"><button class="pill on" id="sv1" style="justify-self:center">存圖／分享</button>`);
  $('#sv1').onclick = async () => { const r = await shareImage(c, name, title); if (r === 'saved') toast('已存成圖片'); };
}
/** 歌曲單字卡的 10 個字：不重複副歌重點；敘述提到的字優先，再補「不太基本」的字（太常見的跳過），難易各半。 */
function pickTen(s) {
  const n = D.songs.length, freq = w => D.songs.filter(x => x.lines.some(l => l.w.includes(w))).length;
  const keyText = s.keys.map(k => k.title).join(' ');
  const ws = songWords(s).filter(w => !keyText.includes(w));
  const first = ws.filter(w => meta(w, s).zh.split(/[、；（]/).some(g => g.length >= 2 && s.note.includes(g)));
  const rest = ws.filter(w => !first.includes(w) && freq(w) <= n * 0.06).sort((a, b) => freq(a) - freq(b));
  const hard = rest.slice(0, Math.ceil(rest.length / 2)), mid = rest.slice(Math.ceil(rest.length / 2));
  const mix = []; for (let k = 0; k < Math.max(hard.length, mid.length); k++) mix.push(hard[k], mid[k]);
  const fill = ws.filter(w => !w.startsWith('-')).sort((a, b) => freq(a) - freq(b)); // 字不夠時，從比較少見的補
  return [...new Set([...first, ...mix.filter(Boolean), ...fill])].slice(0, 10).map(w => ({ w, zh: meta(w, s).zh }));
}
/** 分享歌曲或系列歌單：用 s/、p/ 的分享頁網址，貼到 Threads、LINE 會出現對應的預覽圖。 */
async function shareLink(path, title) {
  const url = new URL(path, location.href.split('#')[0]).href;
  if (navigator.share) { try { await navigator.share({ title, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  copy(url, '已複製連結');
}
async function shareList(l) {
  if (!l.songs.length) return toast('歌單是空的，先加幾首歌');
  const url = location.href.split('#')[0] + shareHash(l);
  if (navigator.share) { try { await navigator.share({ title: `Slime Booth 歌單：${l.name}`, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  copy(url, '已複製歌單連結');
}
function sharePage(name, ids) {
  drawNav('songs');
  const l = parseShare(name, ids, id => !!songById[id]), list = l.songs.map(id => songById[id]);
  setQueue(list);
  app.innerHTML = `<div class="page"><p class="muted">朋友分享的歌單</p><h1>${esc(l.name)}</h1>
  ${list.length ? `<button class="pill on" id="keep" style="align-self:flex-start">加入我的歌單</button>${list.map(songCard).join('')}` : empty('這個連結裡沒有找到歌曲。')}</div>`;
  if (!list.length) return;
  $('#keep').onclick = () => { const m = store.addSharedList(l.name, l.songs); find.list = 'my:' + m.id; find.q = ''; find.tag = ''; toast('已加入我的歌單'); go('#/songs'); };
}

// ---- 匿名統計 ----
// Cloudflare 只看網址路徑，看不到 # 後面，所以每換一個畫面就用隱藏框載入對應的 t/ 小頁（只有正式網址才記）。
// 從分享連結（s/、p/）進來的第一個畫面，改記那個分享頁，後台就看得出是分享來的。
const TRACK = location.hostname === 'kkkkk13143005.github.io' || !!storage.getItem('cfTest');
let lastTrack = '';
function track(p) {
  if (!TRACK || !p || p === lastTrack) return;
  lastTrack = p;
  const f = document.createElement('iframe');
  f.hidden = true; f.tabIndex = -1; f.setAttribute('aria-hidden', 'true');
  // 先放空白框再用 replace 載入：不會在「上一頁」的紀錄裡多一筆
  document.body.append(f); f.contentWindow.location.replace(new URL(p, location.href).href); setTimeout(() => f.remove(), 15000);
}
function listPath(l) {
  if (!l) return 't/songs.html';
  if (l === 'new') return 't/list/new.html';
  if (l.startsWith('my:')) return 't/list/mine.html';
  return D.lists?.[l] ? `t/list/${D.lists[l]}.html` : 't/songs.html';
}
function trackRoute(p, a, b) {
  let from = null; try { from = sessionStorage.getItem('slimeFrom'); sessionStorage.removeItem('slimeFrom'); } catch {}
  if (from) return track(from);
  const known = { '': 'home', words: 'words', me: 'me', review: 'review', guide: 'guide', history: 'history', share: 'share' };
  if (p === 'song' || p === 'play') return track(songById[a] ? `t/song/${a}.html` : 't/home.html');
  if (p === 'theme') return track(D.themes.some(t => t.id === a) ? `t/theme/${a}.html` : 't/home.html');
  if (p === 'songs') return track(listPath(find.list));
  track(`t/${known[p] || 'home'}.html`);
}

// ---- 一起變強的人次 ----
// 計數器在 Cloudflare Worker（worker/），只記「今天幾支手機來過」，不收個人資料。
// 同一個瀏覽器一天只算一次；只有正式網址會算進去，本機只讀數字。
// 個人中心只顯示累積人次，破 100 才出現，避免一開始數字太小。
const COUNTER = 'https://slime-booth-counter.slimebooth.workers.dev/visit', CROWD_MIN = 100;
let crowd = null;
function crowdCard() {
  if (!crowd || crowd.total < CROWD_MIN) return '';
  return `<div class="card crowd"><p>累積 <b>${crowd.total.toLocaleString('en-US')}</b> 人次一起變強了唷！</p></div>`;
}
function countVisit() {
  const day = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  let isNew = false;
  if (location.hostname === 'kkkkk13143005.github.io') {
    try { isNew = storage.getItem('visitDay') !== day; if (isNew) storage.setItem('visitDay', day); } catch {}
  }
  fetch(COUNTER + (isNew ? '?new=1' : ''), { cache: 'no-store' }).then(r => r.json()).then(d => {
    crowd = d; const el = document.getElementById('crowd'); if (el) el.innerHTML = crowdCard();
  }).catch(() => {});
}

// ---- 路由 ----
function go(h) { if (location.hash === h) route(); else location.hash = h; }
function route() {
  leave?.(); leave = null; sheetClose = null; closeSheet();
  const [p, a, b] = location.hash.replace(/^#\/?/, '').split('/');
  ({ '': home, songs: () => { if (a === 'new' || (a === 'list' && b)) { find.list = a === 'new' ? 'new' : decodeURIComponent(b); find.q = ''; find.tag = ''; } songs(); }, words, me, review: reviewPage, guide, song: () => songPage(a), history, share: () => sharePage(a, b), theme: () => themePage(a), play: () => play(a, b === undefined ? null : Number(b)) }[p] || home)();
  trackRoute(p, a, b);
  scrollTo(0, 0);
}
try {
  const res = await fetch('data/songs.json', { cache: 'no-cache' }); if (!res.ok) throw new Error(res.status);
  D = await res.json(); songById = Object.assign(Object.create(null), Object.fromEntries(D.songs.map(s => [s.id, s])));
  addEventListener('hashchange', route); route(); countVisit();
} catch { app.innerHTML = '<div class="page">載入失敗，請檢查網路後重新整理。</div>'; nav.hidden = true; }
