// Photos and videos at stops: loading, keeping them on this device, and painting them with their edits.
const Media = (() => {
const DB = 'roamline-media', clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const LOOKS = { none: ['Original', '', 0], vivid: ['Vivid', 'contrast(1.12) saturate(1.45)', 0], warm: ['Golden', 'saturate(1.15) brightness(1.04)', .45], cool: ['Cool', 'saturate(.95) contrast(1.05)', -.45], film: ['Film', 'contrast(.9) saturate(.8) sepia(.22) brightness(1.06)', .12], fade: ['Faded', 'contrast(.78) brightness(1.12) saturate(.75)', 0], mono: ['Black and white', 'grayscale(1) contrast(1.15)', 0] };
const SHAPES = { original: ['Original', 0], square: ['1:1', 1], tall: ['4:5', .8], reel: ['9:16', 9 / 16], wide: ['16:9', 16 / 9] };
const fresh = (type, dur = 0) => ({ show: 'card', shape: 'original', zoom: 1, x: 0, y: 0, rot: 0, flip: false, look: 'none', bright: 0, contrast: 0, color: 0, warm: 0, caption: '', drift: true, secs: 2.8, start: 0, end: Math.min(dur, 5), speed: 1, vol: 1 });
/* on-device storage */
const idb = () => new Promise((y, n) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => y(r.result); r.onerror = () => n(r.error); });
const tx = async (mode, fn) => { const d = await idb(); try { return await new Promise((y, n) => { const t = d.transaction('f', mode), q = fn(t.objectStore('f')); t.oncomplete = () => y(q && q.result); t.onerror = t.onabort = () => n(t.error); }); } finally { d.close(); } };
const once = (el, ev, ms = 15000) => new Promise((y, n) => { const done = f => () => { clearTimeout(k); el.removeEventListener(ev, a); el.removeEventListener('error', b); f(); }, a = done(y), b = done(() => n(new Error('unreadable'))), k = setTimeout(b, ms); el.addEventListener(ev, a); el.addEventListener('error', b); });
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const shrink = (im, w, h, max) => { const k = Math.min(1, max / Math.max(w, h)), c = canvas(w * k, h * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c; };
async function open(m, blob) { m.blob = blob;
  if (m.type === 'photo') { const b = await createImageBitmap(blob); m.src = shrink(b, b.width, b.height, 2560); b.close(); m.w = m.src.width; m.h = m.src.height; m.thumb = shrink(m.src, m.w, m.h, 200); }
  else { const v = m.el = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = m.url = URL.createObjectURL(blob); await once(v, 'loadeddata'); if (!v.videoWidth) throw new Error('no picture'); if (!isFinite(v.duration)) { v.currentTime = 1e7; await once(v, 'seeked').catch(() => {}); } m.dur = isFinite(v.duration) ? v.duration : 5; m.w = v.videoWidth; m.h = v.videoHeight; await seek(v, m.edit ? m.edit.start : Math.min(.1, m.dur / 2)); m.src = shrink(v, m.w, m.h, 1280); m.thumb = shrink(v, m.w, m.h, 200); }
  m.edit = { ...fresh(m.type, m.dur), ...m.edit }; if (m.type === 'video') { m.edit.end = clamp(m.edit.end, .3, m.dur); m.edit.start = clamp(m.edit.start, 0, m.edit.end - .3); } m.ready = true; return m; }
async function add(file) { const type = file.type.startsWith('video/') || (!file.type && /\.(mp4|mov|webm|m4v|3gp|mkv)$/i.test(file.name)) ? 'video' : 'photo', m = await open({ id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), type, name: file.name }, file); let kept = true; try { await tx('readwrite', s => s.put(file, m.id)); } catch { kept = false; } return { m, kept }; }
// an item that is stored but will not open is kept and marked failed, so the next start can try it again
async function restore(stops) { let lost = 0, failed = 0; const ids = new Set(); for (const s of stops) for (const m of [...s.media || []]) { ids.add(m.id); try { const b = await tx('readonly', o => o.get(m.id)); if (b) await open(m, b); else { lost++; s.media.splice(s.media.indexOf(m), 1); } } catch { m.failed = true; failed++; } }
  // files no trip uses are cleared after a day (ids hold the time added): a newer one may belong to another tab that has not saved yet
  try { const all = await tx('readonly', o => o.getAllKeys()); for (const k of all) if (!ids.has(k) && Date.now() - parseInt(k.slice(1, 9), 36) > 864e5) await tx('readwrite', o => o.delete(k)); } catch {} return { lost, failed }; }
const plain = ({ id, type, name, edit }) => ({ id, type, name, edit });
const secs = m => m.type === 'video' ? Math.max(.3, (m.edit.end - m.edit.start) / m.edit.speed) : m.edit.secs;
/* video frames */
async function seek(v, t) { t = clamp(t, 0, Math.max(0, (isFinite(v.duration) ? v.duration : 1e9) - .02)); if (Math.abs(v.currentTime - t) < .004 && v.readyState >= 2 && !v.seeking) return; const p = once(v, 'seeked', 4000); v.currentTime = t; await p.catch(() => {}); }
const when = a => a.m.edit.start + clamp(a.local, 0, a.d) * a.m.edit.speed;
const exact = async list => { for (const a of list) if (a.m.type === 'video') await seek(a.m.el, when(a)); };
let running = new Set();
function live(list, playing, repaint) { const now = new Set(); for (const a of list) if (a.m.type === 'video') { const v = a.m.el, t = when(a); now.add(v); if (playing) { v.playbackRate = clamp(a.m.edit.speed, .25, 4); if (Math.abs(v.currentTime - t) > .3) v.currentTime = t; if (v.paused && a.local < a.d) v.play().catch(() => {}); } else { v.pause(); if (Math.abs(v.currentTime - t) > .03) { v.onseeked = () => { v.onseeked = null; repaint(); }; v.currentTime = t; } } } for (const v of running) if (!now.has(v)) v.pause(); running = now; }
/* painting */
const filter = e => [LOOKS[e.look]?.[1], e.bright && `brightness(${1 + e.bright * .6})`, e.contrast && `contrast(${1 + e.contrast * .6})`, e.color && `saturate(${1 + e.color})`].filter(Boolean).join(' ');
// Safari has no canvas filter, so there the same colour steps are worked out pixel by pixel
const NATIVE = 'filter' in CanvasRenderingContext2D.prototype;
const sat = s => [.213 + .787 * s, .715 - .715 * s, .072 - .072 * s, 0, .213 - .213 * s, .715 + .285 * s, .072 - .072 * s, 0, .213 - .213 * s, .715 - .715 * s, .072 + .928 * s, 0], gain = (k, o = 0) => [k, 0, 0, o, 0, k, 0, o, 0, 0, k, o];
const STEPS = { brightness: b => gain(b), contrast: c => gain(c, 127.5 * (1 - c)), saturate: sat, grayscale: g => sat(1 - g), sepia: a => { const t = 1 - a; return [.393 + .607 * t, .769 - .769 * t, .189 - .189 * t, 0, .349 - .349 * t, .686 + .314 * t, .168 - .168 * t, 0, .272 - .272 * t, .534 - .534 * t, .131 + .869 * t, 0]; } };
function recolour(c, w, h, f) { const im = c.getImageData(0, 0, w, h), d = im.data, steps = [...f.matchAll(/(\w+)\(([^)]+)\)/g)].map(q => STEPS[q[1]](+q[2])), lim = v => v < 0 ? 0 : v > 255 ? 255 : v;
  for (let i = 0; i < d.length; i += 4) { let r = d[i], g = d[i + 1], b = d[i + 2]; for (const k of steps) { const x = lim(k[0] * r + k[1] * g + k[2] * b + k[3]), y = lim(k[4] * r + k[5] * g + k[6] * b + k[7]); b = lim(k[8] * r + k[9] * g + k[10] * b + k[11]); r = x; g = y; } d[i] = r; d[i + 1] = g; d[i + 2] = b; } c.putImageData(im, 0, 0); }
let still; function recoloured(src, w, h, f) { still ||= canvas(1, 1); still.width = Math.max(1, Math.round(w)); still.height = Math.max(1, Math.round(h)); const c = still.getContext('2d', { willReadFrequently: true }); c.drawImage(src, 0, 0, still.width, still.height); recolour(c, still.width, still.height, f); return still; }
const aspect = m => { const r = m.edit.rot % 2 ? m.h / m.w : m.w / m.h; return SHAPES[m.edit.shape]?.[1] || clamp(r, .5, 2.2); };
const slack = (m, w, h, more = 1) => { const e = m.edit, rw = e.rot % 2 ? m.h : m.w, rh = e.rot % 2 ? m.w : m.h, s = Math.max(w / rw, h / rh) * e.zoom * more; return { s, x: (rw * s - w) / 2, y: (rh * s - h) / 2 }; };
function paint(ctx, m, x, y, w, h, more = 1) { const e = m.edit, f = filter(e), z = slack(m, w, h, more); let src = m.type === 'video' ? (m.el.readyState >= 2 ? m.el : m.src) : m.src, live = f;
  // without the native filter only the size in use is recoloured, with a little to spare for the slow zoom, so the sliders keep up
  if (m.type === 'photo' && f) { if (m.bakedFor !== f || m.bakedAt < Math.min(1, z.s)) { const k = NATIVE ? 1 : Math.min(1, z.s * 1.25), b = m.baked ||= canvas(1, 1), W = Math.max(1, Math.round(m.w * k)), H = Math.max(1, Math.round(m.h * k)); if (b.width !== W || b.height !== H) { b.width = W; b.height = H; } const c = b.getContext('2d'); c.clearRect(0, 0, W, H); if (NATIVE) c.filter = f; c.drawImage(m.src, 0, 0, W, H); if (NATIVE) c.filter = 'none'; else recolour(c, W, H, f); m.bakedFor = f; m.bakedAt = k; } src = m.baked; live = ''; }
  if (live && !NATIVE) { const k = Math.min(1, z.s); src = recoloured(src, m.w * k, m.h * k, f); live = ''; }
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.save(); ctx.translate(x + w / 2 + clamp(e.x, -1, 1) * z.x, y + h / 2 + clamp(e.y, -1, 1) * z.y); if (e.flip) ctx.scale(-1, 1); ctx.rotate((e.flip ? -1 : 1) * e.rot * Math.PI / 2); if (live) ctx.filter = live; ctx.drawImage(src, -m.w * z.s / 2, -m.h * z.s / 2, m.w * z.s, m.h * z.s); ctx.restore();
  const warm = clamp(e.warm + (LOOKS[e.look]?.[2] || 0), -1, 1); if (warm) { ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = warm > 0 ? `rgba(255,140,20,${warm * .6})` : `rgba(20,110,255,${-warm * .6})`; ctx.fillRect(x, y, w, h); } ctx.restore(); }
/* sound of a clip, decoded once */
async function audio(m, X) { if (m.pcm !== undefined) return m.pcm; if (m.blob.size > 400e6) return m.pcm = null; try { m.pcm = await X.decodeAudioData(await m.blob.arrayBuffer()); } catch { m.pcm = null; } return m.pcm; }
return { LOOKS, SHAPES, fresh, add, restore, plain, secs, seek, exact, live, paint, aspect, slack, audio };
})();
