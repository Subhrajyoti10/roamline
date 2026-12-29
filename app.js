{
const $ = id => document.getElementById(id), KEY = 'roamline-1';
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const country = (() => { let d; try { d = new Intl.DisplayNames(['en'], { type: 'region' }); } catch {} return c => { try { return d.of(c); } catch { return c; } }; })();
const COLORS = ['#e5432d', '#f28c18', '#0f8f86', '#2166d1', '#8a3fb3', '#d6317c'];
const SHAPES = { tall: ['Vertical 9:16', 9, 16], square: ['Square 1:1', 1, 1], wide: ['Wide 16:9', 16, 9] };
const sample = () => ({ title: 'Our summer trip', theme: 'satellite', color: '#e5432d', hud: true, towns: true, clouds: true, sfx: true, card: true, miles: false, shape: 'tall', pace: 1, res: 1080, isSample: true, open: { media: [] }, close: { media: [] },
  stops: [['Paris', 'FR', 2.349, 48.853], ['Zurich', 'CH', 8.55, 47.367, 'train'], ['Venice', 'IT', 12.327, 45.439, 'bus'], ['Athens', 'GR', 23.728, 37.984, 'plane'], ['Dubai', 'AE', 55.304, 25.258, 'plane']].map(a => ({ name: a[0], sub: country(a[1]), lon: a[2], lat: a[3], mode: a[4] || 'plane' })) });
let S, T, t = 0, playing = false, last = 0, cities = [], open = -1, music = null, ready = false, lastState, making = false;
const cv = $('cv'), ctx = cv.getContext('2d');

/* ---------- state ---------- */
const packed = o => ({ media: (o?.media || []).map(Media.plain) });
const plain = () => ({ ...S, open: packed(S.open), close: packed(S.close), stops: S.stops.map(({ photo, media, ...s }) => media?.length ? { ...s, media: media.map(Media.plain) } : s) });
// `mine` is the saved trip as this tab last read or wrote it; if it differs, another tab has saved since, and this tab reloads instead of overwriting it
let mine; const stale = () => { try { return mine !== undefined && localStorage.getItem(KEY) !== mine; } catch { return false; } };
function refresh() { if (stale() && !$('dlg').open) location.reload(); }
addEventListener('focus', refresh); document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); }); $('dlg').addEventListener('close', refresh);
function save() { if (stale()) return refresh(); try { const s = JSON.stringify(plain()); localStorage.setItem(KEY, s); mine = s; } catch {} try { window.claude?.hot?.snapshot(plain); } catch {} }
function changed(list = true) { save(); size(); sizeNote(); if (list) renderStops(); if (!playing) paint(); else if (soundKey() !== playedKey) sound(); const n = S.stops.length; $('go').disabled = !ready || n < 2; $('need').hidden = !ready || n > 1; $('need').textContent = n ? 'Add one more city to create a video' : 'Add two cities to create a video'; }
function size() { const [, a, b] = SHAPES[S.shape], box = $('stage'), aw = box.clientWidth - 20, ah = box.clientHeight - 20, f = Math.min(aw / a, ah / b); if (f <= 0) return;
  cv.style.width = a * f + 'px'; cv.style.height = b * f + 'px'; const d = Math.min(2, devicePixelRatio || 1), k = Math.min(1, 720 / (Math.min(a, b) * f * d)); cv.width = Math.round(a * f * d * k); cv.height = Math.round(b * f * d * k); T = Globe.build(S, cv.width, cv.height); t = Math.min(t, T.dur - .01); }
function paint() { if (!ready || !T) return; if (!making) Media.live(Globe.showing(T, t), playing, () => { if (!playing) Globe.draw(ctx, cv.width, cv.height, S, T, t); }); Globe.draw(ctx, cv.width, cv.height, S, T, t); $('seek').value = t / T.dur; $('time').textContent = `${Math.floor(t)} / ${Math.round(T.dur)} s`; }
const ICON = { play: '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M5 2l14 9-14 9z" fill="currentColor"/></svg>', pause: '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M4 2h5v18H4zM13 2h5v18h-5z" fill="currentColor"/></svg>' };
const noisy = T => Globe.clips(T).some(c => c.m.type === 'video' && c.m.edit.vol > 0);
let ac = null, src = null, mixKey = '', mixBuf = null, wantSound = false, playedKey = '', soundRun = 0;
const BAD_MUSIC = 'That music file could not be read, so it was left out. Try an MP3.', soundKey = () => JSON.stringify([S.sfx, T.segs.map(s => [s.kind, s.d]), T.legs.map(l => l.mode), music && music.name + music.size, Globe.clips(T).map(c => [c.m.id, c.t, c.d, c.m.edit.start, c.m.edit.speed, c.m.edit.vol])]);
function hush() { try { src?.stop(); } catch {} src = null; }
async function sound() { hush(); const run = ++soundRun, key = playedKey = soundKey(); if (!wantSound || !(S.sfx || music || noisy(T))) return; try { ac ||= new AudioContext(); await ac.resume(); if (key !== mixKey) { const b = await Sound.mix(T, S.sfx, music, Globe.clips(T)); if (run !== soundRun) return; mixBuf = b; mixKey = key; if (b.badMusic) toast(BAD_MUSIC); } if (run !== soundRun || !playing || !mixBuf) return; hush(); src = ac.createBufferSource(); src.buffer = mixBuf; src.connect(ac.destination); src.start(0, Math.min(t, mixBuf.duration)); } catch {} }
function setPlay(p) { playing = p; $('pp').innerHTML = p ? ICON.pause : ICON.play; $('pp').setAttribute('aria-label', p ? 'Pause' : 'Play'); if (p) { if (t >= T.dur - .1) t = 0; last = performance.now(); sound(); requestAnimationFrame(tick); } else { hush(); if (T) Media.live(Globe.showing(T, t), false, paint); } }
function tick(n) { if (!playing || making) return; t += Math.min(.5, (n - last) / 1000); last = n; if (t >= T.dur) { t = T.dur - .01; paint(); setPlay(false); return; } paint(); requestAnimationFrame(tick); }
$('pp').onclick = () => { wantSound = true; setPlay(!playing); };
$('seek').oninput = e => { setPlay(false); t = +e.target.value * T.dur; paint(); };

/* ---------- route editor ---------- */
let tt; function toast(msg, back) { $('toast').hidden = false; $('toast').firstChild.textContent = msg; $('undo').hidden = !back; $('undo').onclick = () => { $('toast').hidden = true; back(); }; clearTimeout(tt); tt = setTimeout(() => $('toast').hidden = true, 6000); }
// a first or last stop is always a real stop, even if it was a pass-through before its neighbour went
const passes = i => !!S.stops[i].via && i > 0 && i < S.stops.length - 1;
function legLen(i) { const a = S.stops[i - 1], b = S.stops[i], p = [[a.lon, a.lat], ...(b.track || []), [b.lon, b.lat]].map(q => Globe.vec(...q)); let d = 0; for (let j = 1; j < p.length; j++) d += Globe.angle(p[j - 1], p[j]); return d; }
const count = (L, type) => { const n = (L || []).filter(m => m.type === type).length; return n && `${n} ${type}${n > 1 ? 's' : ''}`; };
function renderScene(key, title, hint) { const s = S[key]; s.name = title.toLowerCase(); $('s-' + key).replaceChildren(el('div', { className: 'stop' }, el('div', { className: 'scene' }, title, el('small', { textContent: [count(s.media, 'photo'), count(s.media, 'video')].filter(Boolean).join(', ') || hint })), adder(s, key)), ...(s.media.length ? [thumbs(s)] : [])); }
function renderStops() {
  renderScene('open', 'Opening scene', 'Plays before the map'); renderScene('close', 'Closing scene', 'Plays after the map');
  $('sample').hidden = !S.isSample; let n = 0;
  $('stops').replaceChildren(...!S.stops.length ? [el('li', { className: 'empty' }, el('b', { textContent: 'No stops yet' }), 'Search for a city above, or import a GPX track below.')] : S.stops.map((s, i) => {
    const via = passes(i), li = el('li', { className: via ? 'via' : '' });
    if (i) { const sel = el('select', { id: 'mode' + i, ariaLabel: `Travel to ${s.name} by` }, ...Object.entries(Globe.MODES).map(([k, v]) => el('option', { value: k, textContent: v, selected: k === s.mode }))); sel.onchange = () => { s.mode = sel.value; S.isSample = false; changed(); };
      li.append(el('div', { className: 'leg' }, passes(i - 1) ? el('small', { textContent: 'continues' }) : sel, el('small', { textContent: Globe.num(legLen(i), S.miles) }))); }
    const nm = el('button', { className: 'nm', ariaExpanded: String(open === i) }, s.name, el('small', { textContent: [s.sub, via && 'pass through', count(s.media, 'photo'), count(s.media, 'video')].filter(Boolean).join(', ') || ' ' })); nm.onclick = () => { open = open === i ? -1 : i; renderStops(); };
    li.append(el('div', { className: 'stop' }, el('span', { className: 'pin', textContent: via ? '·' : ++n }), nm, ...(via ? [] : [adder(s, i)]), ...(S.stops.some((_, j) => j !== i && fits(i, j)) ? [grip(i)] : [])));
    if (!via && s.media?.length) li.append(thumbs(s, i));
    if (open === i) li.append(editor(s, i)); return li; }));
}
// a GPX track stays together: neither end moves, and no stop goes between them
const fits = (i, j) => !!S.stops[j] && !S.stops[i + 1]?.track && !(j > i && S.stops[j + 1]?.track) && !S.stops.slice(Math.min(i, j), Math.max(i, j) + 1).some(s => s.track);
function move(i, j) { const shown = S.stops[open]; S.stops.splice(j, 0, ...S.stops.splice(i, 1)); open = S.stops.indexOf(shown); S.isSample = false; changed(); }
const DOTS = '<svg width="14" height="22" viewBox="0 0 14 22" fill="currentColor"><circle cx="3" cy="4" r="2"/><circle cx="11" cy="4" r="2"/><circle cx="3" cy="11" r="2"/><circle cx="11" cy="11" r="2"/><circle cx="3" cy="18" r="2"/><circle cx="11" cy="18" r="2"/></svg>';
// drag handle; keyboards use Move up and Move down instead
function grip(i) { const g = el('span', { className: 'grip', title: 'Drag to change the order', ariaHidden: 'true', innerHTML: DOTS });
  g.onpointerdown = e => { if (e.button || !e.isPrimary) return; e.preventDefault(); g.setPointerCapture(e.pointerId); const panel = $('panel'), rows = [...$('stops').children].map(li => li.querySelector('.stop')), y0 = e.clientY, top0 = panel.scrollTop, max = panel.scrollHeight - panel.clientHeight; let y = y0, to = i, on = true; rows[i].classList.add('lift');
    const end = drop => { if (!on) return; on = false; rows.forEach(r => r.classList.remove('lift', 'before', 'after')); rows[i].style.transform = ''; if (drop && g.isConnected && to !== i) move(i, to); };
    const step = () => { if (!on) return; if (!g.isConnected) return end(false); const b = panel.getBoundingClientRect(), list = $('stops').getBoundingClientRect(), pull = y < b.top + 90 && list.top < b.top + 70 ? -8 : y > b.bottom - 50 && list.bottom > b.bottom - 70 ? 8 : 0; if (pull && y !== y0) panel.scrollTop = Math.min(max, panel.scrollTop + pull);
      rows[i].style.transform = `translateY(${y - y0 + panel.scrollTop - top0}px)`; to = rows.filter((r, k) => { const q = r.getBoundingClientRect(); return k !== i && q.top + q.height / 2 < y; }).length; while (to !== i && !fits(i, to)) to += to < i ? 1 : -1;
      rows.forEach((r, k) => { r.classList.toggle('before', k === to && to < i); r.classList.toggle('after', k === to && to > i); }); requestAnimationFrame(step); };
    g.onpointermove = e => y = e.clientY; g.onpointerup = () => end(true); g.onpointercancel = () => end(false); step(); };
  return g; }
function editor(s, i) {
  const name = el('input', { id: 'nm' + i, value: s.name, maxLength: 40, ariaLabel: 'Name shown in the video' }); name.oninput = () => { s.name = name.value; S.isSample = false; changed(false); }; name.onchange = () => renderStops();
  const mv = d => { const b = el('button', { textContent: d < 0 ? 'Move up' : 'Move down', disabled: !fits(i, i + d) }); b.onclick = () => move(i, i + d); return b; };
  const del = el('button', { className: 'bad', textContent: 'Delete' }); del.onclick = () => { S.stops.splice(i, 1); open = -1; S.isSample = false; changed(); toast(`${s.name} deleted`, () => { S.stops.splice(i, 0, s); open = -1; changed(); }); };
  const row = el('div', { className: 'row' }, mv(-1), mv(1), del), e = el('div', { className: 'edit' }, name);
  if (i && i < S.stops.length - 1) { const c = el('input', { type: 'checkbox', role: 'switch', checked: !!s.via, id: 'via' + i }); c.onchange = () => { s.via = c.checked; changed(); }; e.append(el('label', { className: 'chk' }, c, 'Pass through without stopping')); }
  e.append(row); return e;
}
function adder(s, i) { const f = el('input', { type: 'file', accept: 'image/*,video/*', multiple: true, id: 'add' + i, ariaLabel: `+ Photo or video for ${s.name}` }), l = el('label', { className: 'file add' }, '+ Photo or video', f);
  f.onchange = async () => { const files = [...f.files]; f.value = ''; if (!files.length) return; l.firstChild.textContent = 'Adding'; let bad = [], loose = false, first = null; for (const x of files) { try { const { m, kept } = await Media.add(x); if (s === S.open || s === S.close) m.edit.secs = 3.5; (s.media ||= []).push(m); first ||= m; loose ||= !kept; } catch { bad.push(x.name); } } S.isSample = false; changed(); if (first) lookAt(first); if (first && files.length === 1) edit(s, first); if (bad.length) toast(`Could not open ${bad.length === 1 ? bad[0] : bad.length + ' files'}. Try a JPG, PNG or MP4.`); else if (loose) toast('Added, but there is no room to keep it after you close the page.'); }; return l; }
function lookAt(m) { setPlay(false); const c = Globe.clips(T).find(c => c.m === m); if (c) { t = c.t + .6; paint(); } }
function drop(s, m) { const i = s.media.indexOf(m); s.media.splice(i, 1); changed(); toast(m.type === 'video' ? 'Video removed' : 'Photo removed', () => { s.media.splice(i, 0, m); changed(); }); }
function edit(s, m) { setPlay(false); const at = s.media.indexOf(m); const [, a, b] = SHAPES[S.shape]; Editor.open(m, { aspect: a / b, scene: s === S.open || s === S.close, can: d => !!s.media[s.media.indexOf(m) + d], move: d => { const i = s.media.indexOf(m); s.media.splice(i, 1); s.media.splice(i + d, 0, m); }, remove: () => drop(s, m), done: keep => { if (!keep) { s.media.splice(s.media.indexOf(m), 1); s.media.splice(at, 0, m); } changed(); lookAt(m); } }); }
function thumbs(s) { return el('div', { className: 'thumbs' }, ...s.media.filter(m => m.ready || m.failed).map(m => { if (m.failed) { const b = el('button', { type: 'button', ariaLabel: `Remove ${m.name}, which did not open` }, 'Did not open. Remove'); b.onclick = () => drop(s, m); return b; } const c = el('canvas', { width: 128, height: 128 }), v = m.type === 'video'; Media.paint(c.getContext('2d'), { type: 'photo', src: m.thumb, w: m.thumb.width, h: m.thumb.height, edit: m.edit }, 0, 0, 128, 128); const b = el('button', { type: 'button', ariaLabel: v ? `Video ${Media.secs(m).toFixed(1)} s, edit ${m.name}` : `Edit photo ${m.name}` }, c, el('span', { textContent: v ? `Video ${Media.secs(m).toFixed(1)} s` : 'Edit' })); b.onclick = () => edit(s, m); return b; })); }
const PLAIN = { ł: 'l', ø: 'o', đ: 'd', ð: 'd', ı: 'i', ß: 'ss', æ: 'ae', œ: 'oe', þ: 'th', ħ: 'h', ə: 'e' };
// the form names are compared in: no accents, dots or apostrophes, and "St" the same as "Saint"
const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f.'’‘`]/g, '').toLowerCase().replace(/[łøđðıßæœþħə]/g, c => PLAIN[c]).replace(/[\s-]+/g, ' ').trim().replace(/\bst /g, 'saint ');
const ALIAS = [['munchen', 'munich'], ['koln', 'cologne'], ['wien', 'vienna'], ['nurnberg', 'nuremberg'], ['hannover', 'hanover'], ['rom', 'rome'], ['mailand', 'milan', 'milano'], ['venedig', 'venice', 'venezia'], ['florenz', 'florence', 'firenze'], ['prag', 'prague', 'praha'], ['warschau', 'warsaw'], ['kopenhagen', 'copenhagen', 'kobenhavn'], ['aarhus', 'arhus'], ['kiev', 'kyiv'], ['athen', 'athens'], ['neapel', 'naples', 'napoli'], ['geneve', 'geneva', 'genf'], ['brussel', 'brussels'], ['lissabon', 'lisbon'], ['moskau', 'moscow'], ['bangalore', 'bengaluru'], ['bombay', 'mumbai'], ['calcutta', 'kolkata'], ['madras', 'chennai'], ['banaras', 'varanasi'], ['gurgaon', 'gurugram'], ['new york', 'new york city']];
function find(q) { q = fold(q); if (q.length < 2) return []; const a = [], b = [], alts = [q, ...(q.length > 2 ? ALIAS.filter(g => g.some(x => x.startsWith(q))).flat() : [])];
  for (const c of cities) { if (c.f.startsWith(q) || alts.includes(c.f)) a.push(c); else if (b.length < 6 && c.f.includes(' ' + q)) b.push(c); }
  return [...new Set([...a.filter(c => alts.includes(c.f)), ...a, ...b])].slice(0, 6); }
function hits() { const q = $('q').value, m = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*°?\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*°?\s*$/); let L = [];
  if (m && Math.abs(m[1]) <= 90 && Math.abs(m[2]) <= 180) L = [{ name: 'Pinned place', label: 'Add this point', lon: +m[2], lat: +m[1], sub: '' }]; else L = find(q).map(c => ({ name: c.name, lon: c.lon, lat: c.lat, sub: country(c.cc) }));
  $('hits').hidden = q.trim().length < 2; $('hits').replaceChildren(...(L.length ? L.map(c => { const b = el('button', { type: 'button' }, c.label || c.name, el('span', { textContent: c.sub || `${c.lat}, ${c.lon}` })); b.onclick = () => add(c); return b; }) : [el('p', { className: 'hint', style: 'padding:0 14px', textContent: 'Not in the city list. Paste its coordinates from a maps app instead.' })])); }
function add(c) { const p = S.stops[S.stops.length - 1], v = p && Globe.angle(Globe.vec(p.lon, p.lat), Globe.vec(c.lon, c.lat)) * Globe.EARTH; S.stops.push({ name: c.name, sub: c.sub, lon: c.lon, lat: c.lat, mode: v > 600 ? 'plane' : 'car' }); S.isSample = false; open = c.label ? S.stops.length - 1 : -1; $('q').value = ''; $('hits').hidden = true; if (matchMedia('(pointer:coarse)').matches) $('q').blur(); changed(); $('stops').lastChild?.scrollIntoView({ block: 'nearest' }); }
$('q').oninput = $('q').onfocus = hits; $('hits').onmousedown = e => e.preventDefault(); // keep the field focused, so the layout holds still under the tap
$('find').addEventListener('focusout', e => { if (!$('find').contains(e.relatedTarget)) $('hits').hidden = true; });
 $('q').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('hits').querySelector('button')?.click(); } if (e.key === 'Escape') $('hits').hidden = true; };
$('clear').onclick = () => { const { title, open, close, stops, isSample } = S; S = { ...S, title: '', open: { media: [] }, close: { media: [] }, stops: [], isSample: false }; t = 0; setPlay(false); syncUI(); changed(); toast('Sample trip cleared', () => { S = { ...S, title, open, close, stops, isSample }; syncUI(); changed(); }); $('q').focus(); };
$('gpx').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const d = new DOMParser().parseFromString(await f.text(), 'text/xml'); let p = [...d.getElementsByTagNameNS('*', 'trkpt')]; if (!p.length) p = [...d.getElementsByTagNameNS('*', 'rtept')];
  p = p.map(n => [+n.getAttribute('lon'), +n.getAttribute('lat')]).filter(a => isFinite(a[0]) && isFinite(a[1])); if (p.length < 2) throw 0; const step = Math.max(1, Math.ceil(p.length / 1200)), end = p[p.length - 1], tr = p.filter((_, i) => i % step === 0).map(a => a.map(x => +x.toFixed(5)));
  const nm = (d.querySelector('trk > name')?.textContent || f.name.replace(/\.gpx$/i, '')).slice(0, 30), typed = S.title && S.title !== sample().title, was = S.isSample && { stops: S.stops, isSample: true, ...(typed ? {} : { title: S.title }) }; if (was) { S.stops = []; if (!typed) S.title = nm; S.isSample = false; }
  const added = [{ name: 'Start', sub: '', lon: p[0][0], lat: p[0][1], mode: 'car' }, { name: 'Finish', sub: '', lon: end[0], lat: end[1], mode: 'bike', track: tr }]; S.stops.push(...added); syncUI(); changed(); toast(`${nm} added`, () => { S = { ...S, stops: S.stops.filter(s => !added.includes(s)), ...was }; open = -1; syncUI(); changed(); }); } catch { toast('No track found in that file. Choose a .gpx file.'); } };

/* ---------- look and video settings ---------- */
function picks(id, items, key, after) { const box = $(id); box.replaceChildren(...items.map(([v, label, sw]) => { const b = el('button', { type: 'button', ariaPressed: String(S[key] === v), ariaLabel: label }); if (id === 'cols') b.style.background = v; else { if (sw) { const i = el('i'); i.style.background = sw; b.append(i); } b.append(label); } b.onclick = async () => { S[key] = v; picks(id, items, key, after); if (after) await after(v); changed(false); }; return b; })); }
const tex = async v => { const u = Globe.THEMES[v].tex; if (u) try { await Globe.loadTexture(u); } catch { toast('That map picture did not load. Check your connection.'); } };
function syncUI() { $('title').value = S.title; for (const k of ['hud', 'towns', 'clouds', 'card', 'miles', 'sfx']) $(k).checked = !!S[k];
  picks('themes', Object.entries(Globe.THEMES).map(([k, v]) => [k, v.name, v.sw]), 'theme', tex); picks('cols', COLORS.map((c, i) => [c, ['Red', 'Orange', 'Teal', 'Blue', 'Purple', 'Pink'][i]]), 'color');
  picks('shape', Object.entries(SHAPES).map(([k, v]) => [k, v[0]]), 'shape', showRes); picks('pace', [[.65, 'Slow'], [1, 'Normal'], [1.6, 'Fast']], 'pace'); if (!RES[S.res]) S.res = 1080; showRes(); }
$('title').oninput = e => { S.title = e.target.value; changed(false); };
for (const k of ['hud', 'towns', 'clouds', 'card', 'miles', 'sfx']) $(k).onchange = e => { S[k] = e.target.checked; changed(); };
document.querySelectorAll('#panel nav button').forEach(b => b.onclick = () => { document.querySelectorAll('#panel nav button').forEach(x => { x.setAttribute('aria-selected', x === b); x.tabIndex = x === b ? 0 : -1; }); for (const p of ['route', 'look', 'video']) $('p-' + p).hidden = p !== b.dataset.t; $('panel').scrollTop = 0; });
// arrow keys move between tabs
for (const list of document.querySelectorAll('[role=tablist]')) list.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key], all = [...list.children]; if (!d) return; e.preventDefault(); const b = all[(all.indexOf(document.activeElement) + d + all.length) % all.length]; b.click(); b.focus(); };
$('music').onchange = e => { const f = e.target.files[0]; if (!f) return; music = f; setPlay(false); $('mname').textContent = f.name; $('nomusic').hidden = false; };
$('nomusic').onclick = () => { music = null; setPlay(false); $('music').value = ''; $('nomusic').hidden = true; $('mname').textContent = 'No music'; };

/* ---------- video export: every frame is drawn and encoded in turn, so a slow phone still gives a smooth video ---------- */
let run = {}, busy = null, blob = null, url = null;
const RES = { 480: ['480p', 'smallest file', 3e6], 720: ['720p', 'HD, quick', 6e6], 1080: ['1080p', 'Full HD', 12e6], 1440: ['1440p', '2K', 20e6], 2160: ['2160p', '4K', 36e6] };
const outSize = res => { const [, a, b] = SHAPES[S.shape], u = res / Math.min(a, b), even = x => Math.round(x / 2) * 2; return [even(a * u), even(b * u)]; };
async function videoCodec(w, h, bitrate) { if (!self.VideoEncoder) return null; const px = w * h, lv = px > 5.6e6 ? ['33', '51', '153'] : px > 2.2e6 ? ['32', '50', '150'] : ['28', '40', '120'];
  for (const [codec, mux] of [['avc1.6400' + lv[0], 'avc'], ['avc1.4d00' + lv[0], 'avc'], ['avc1.4200' + lv[0], 'avc'], [`hvc1.1.6.L${lv[2]}.B0`, 'hevc'], [`vp09.00.${lv[1]}.08`, 'vp9']]) { const c = { codec, width: w, height: h, bitrate, framerate: 30 }; try { if ((await VideoEncoder.isConfigSupported(c)).supported) return [c, mux]; } catch {} } return null; }
// offer only the sizes this device can encode in the chosen shape
let resRun = 0; async function showRes() { const run = ++resRun, ok = {}; for (const r of Object.keys(RES)) ok[r] = !self.VideoEncoder || !!await videoCodec(...outSize(+r), RES[r][2]); if (run !== resRun) return; if (!ok[S.res]) { const best = Object.keys(RES).map(Number).filter(r => ok[r] && r < S.res).pop(); if (best) { S.res = best; save(); } }
  $('res').replaceChildren(...Object.entries(RES).map(([r, [n, d]]) => { const b = el('button', { type: 'button', id: 'res' + r, disabled: !ok[r], ariaPressed: String(S.res === +r) }, n, el('small', { textContent: ok[r] ? d : 'not on this device' })); b.onclick = () => { S.res = +r; save(); showRes(); }; return b; })); sizeNote(); }
function sizeNote() { if (!T) return; const [w, h] = outSize(S.res), mb = T.dur * RES[S.res][2] / 8e6; $('rnote').textContent = `${w} x ${h}, about ${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB for this ${Math.round(T.dur)} s video.${S.res > 1080 ? ' Large sizes take much longer to make and sharpen the text, routes and vehicles more than the satellite map.' : ''}`; }
async function audioTrack(tl) { if (!(music || S.sfx || noisy(tl)) || !self.AudioEncoder) return null; const pcm = await Sound.mix(tl, S.sfx, music, Globe.clips(tl)), rate = pcm.sampleRate;
  for (const [codec, mux] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) { const cfg = { codec, sampleRate: rate, numberOfChannels: 2, bitrate: 160000 }; try { if ((await AudioEncoder.isConfigSupported(cfg)).supported) return { cfg, mux, pcm, rate }; } catch {} } return null; }
const idle = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
// after a graphics reset, wait for the map to come back rather than film without it
async function mapBack(me) { for (let i = 0; Globe.lost() && !me.stop; i++) { if (i > 100) throw new Error('The phone stopped the map graphics. Reload the page and try again.'); await new Promise(r => setTimeout(r, 100)); } }
async function render(progress, me = {}) {
  const [W, H] = outSize(S.res), fps = 30, vc = await videoCodec(W, H, RES[S.res][2]);
  if (!vc) throw new Error('This browser cannot make videos. Update Chrome, then open this page there.');
  const c = el('canvas', { width: W, height: H }), g = c.getContext('2d', { alpha: false }), tl = Globe.build(S, W, H), n = Math.ceil(tl.dur * fps);
  let au = null, note = ''; if (music || S.sfx || noisy(tl)) { try { au = await audioTrack(tl); } catch {} note = !au ? 'Sound is not available in this browser, so this video is silent.' : au.pcm.badMusic ? BAD_MUSIC : ''; }
  const target = new Mp4Muxer.ArrayBufferTarget(), mux = new Mp4Muxer.Muxer({ target, fastStart: 'in-memory', video: { codec: vc[1], width: W, height: H, frameRate: fps }, ...(au ? { audio: { codec: au.mux, sampleRate: au.rate, numberOfChannels: 2 } } : {}) });
  let err = null; const enc = new VideoEncoder({ output: (k, m) => mux.addVideoChunk(k, m), error: e => err = e }); enc.configure(vc[0]); const t0 = performance.now();
  try {
    for (let i = 0; i < n; i++) { if (me.stop) return null; if (err) throw err; const on = Globe.showing(tl, i / fps); if (on.length) await Media.exact(on); do { await mapBack(me); Globe.draw(g, W, H, S, tl, i / fps); } while (Globe.lost() && !me.stop); const f = new VideoFrame(c, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) }); enc.encode(f, { keyFrame: i % 60 === 0 }); f.close(); while (enc.encodeQueueSize > 3 && !err) await new Promise(r => setTimeout(r, 2)); if (i % 3 === 0) { progress((i + 1) / n, (performance.now() - t0) / 1000); await idle(); } }
    await enc.flush(); if (err) throw err;
    if (au) { let ae = null; const e = new AudioEncoder({ output: (k, m) => mux.addAudioChunk(k, m), error: x => ae = x }); e.configure(au.cfg); const L = au.pcm.getChannelData(0), R = au.pcm.getChannelData(1), step = 4800; for (let i = 0; i < L.length; i += step) { const m = Math.min(step, L.length - i), d = new Float32Array(m * 2); d.set(L.subarray(i, i + m)); d.set(R.subarray(i, i + m), m); const ad = new AudioData({ format: 'f32-planar', sampleRate: au.rate, numberOfFrames: m, numberOfChannels: 2, timestamp: Math.round(i / au.rate * 1e6), data: d }); e.encode(ad); ad.close(); } await e.flush(); e.close(); if (ae) throw ae; }
  } finally { if (enc.state !== 'closed') enc.close(); }
  mux.finalize(); return { blob: new Blob([target.buffer], { type: 'video/mp4' }), note };
}
$('go').onclick = async () => {
  const me = run = {}, before = busy; let done; busy = new Promise(r => done = r); setPlay(false); making = true; blob = null; const bar = $('bar').firstChild; bar.style.width = 0; $('bar').hidden = false; $('out').hidden = $('save').hidden = true; $('dt').textContent = 'Making your video'; $('dm').textContent = 'Keep this screen open.'; $('close').textContent = 'Cancel'; $('dlg').showModal(); let lock; try { lock = await navigator.wakeLock?.request('screen'); } catch {}
  try { await before; await document.fonts.ready; const r = me.stop ? null : await render((p, s) => { bar.style.width = p * 100 + '%'; $('bar').ariaValueNow = Math.round(p * 100); const left = Math.ceil(s / p - s); if (s > 1.5) $('dm').textContent = `${Math.round(p * 100)}%, about ${left > 90 ? Math.round(left / 60) + ' min' : left + ' s'} left. Keep this screen open.`; }, me);
    if (r && !me.stop) { blob = r.blob; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob); $('out').src = url; $('out').hidden = false; $('bar').hidden = true; $('dt').textContent = 'Your video is ready'; $('dm').textContent = [`${(blob.size / 1e6).toFixed(1)} MB MP4.`, r.note].filter(Boolean).join(' '); $('save').hidden = false; $('close').textContent = 'Back to editing'; $('out').play().catch(() => {}); }
  } catch (e) { if (me.stop) return; $('dt').textContent = 'The video was not finished'; $('dm').textContent = (e && e.message || 'Something went wrong.') + ' You can also try a lower resolution under Video.'; $('bar').hidden = true; $('close').textContent = 'Back to editing'; }
  finally { done(); if (run === me) making = false; try { lock?.release(); } catch {} }
};
const shut = () => { run.stop = true; $('out').pause(); if ($('dlg').open) $('dlg').close(); };
$('close').onclick = shut; $('dlg').addEventListener('cancel', () => { run.stop = true; $('out').pause(); });
const saver = window.claude?.use ? window.claude.use('downloads').catch(() => null) : Promise.resolve(null);
$('save').onclick = async () => { const filename = (fold(S.title || 'trip').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'trip') + '.mp4', d = await saver, away = 'Saving is blocked here. Open this page in Chrome on your phone and create the video there.';
  if (!d) { if (window.claude) { $('dm').textContent = away; return; } el('a', { href: url, download: filename }).click(); return; }
  try { await d.save({ filename, data: blob }); $('dm').textContent = 'Saved. Look in your Downloads folder.'; } catch (e) { $('dm').textContent = e.code === 'declined' ? 'Not saved. Tap Save video to try again.' : e.code === 'rate_limited' ? 'Wait a moment, then tap Save video again.' : away; } };

/* ---------- start ---------- */
async function start(d) {
  let old = d && d.stops ? d : null; try { mine = localStorage.getItem(KEY); } catch {} if (!old) try { old = JSON.parse(localStorage.getItem(KEY)); } catch {} S = { ...sample(), ...(old && Array.isArray(old.stops) ? { isSample: false, ...old } : {}) }; if (!Globe.THEMES[S.theme]) S.theme = 'atlas'; for (const k of ['open', 'close']) if (!Array.isArray(S[k]?.media)) S[k] = { media: [] }; setPlay(false); syncUI(); renderStops(); size();
  try { const get = async u => { const r = await fetch(u); if (!r.ok) throw 0; return r; }, [w, c] = await Promise.all([get('world.json').then(r => r.json()), get('cities.txt').then(r => r.text())]);
    cities = c.split('\n').map(l => { const [name, cc, lon, lat, sep] = l.split('|'); return { name, f: fold(name), cc, lon: +lon, lat: +lat, sep: +sep, v: Globe.vec(+lon, +lat) }; });
    const { lost, failed } = await Media.restore([...S.stops, S.open, S.close]), some = n => `${n} photo${n > 1 ? 's or videos' : ' or video'}`; if (lost || failed) toast([lost && `${some(lost)} could not be reopened. Add ${lost > 1 ? 'them' : 'it'} again.`, failed && `${some(failed)} did not open this time. Reload to try again.`].filter(Boolean).join(' '));
    Globe.setWorld(w, cities); renderStops(); await Promise.all([tex(S.theme), document.fonts.load('800 40px Overpass').catch(() => {}), document.fonts.load('400 20px Overpass').catch(() => {})]); ready = true; $('wait').hidden = true; changed(false); if (S.stops.length > 1 && !matchMedia('(prefers-reduced-motion:reduce)').matches) setPlay(true);
  } catch (e) { console.error(e); $('wait').textContent = 'The map did not load. Check your connection and reload.'; }
}
addEventListener('mapback', () => { if (!playing) paint(); });
const ro = new ResizeObserver(() => { if (S) { size(); if (!playing) paint(); } }); ro.observe($('stage'));
self.__roam = { get S() { return S; }, get T() { return T; }, seek(x) { setPlay(false); t = x; paint(); }, render };
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data);
}
