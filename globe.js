// Globe drawing and trip timeline. No DOM state here: draw(ctx, W, H, trip, t) paints one frame.
const Globe = (() => {
const D = Math.PI / 180, EARTH = 6371;
const lerp = (a, b, u) => a + (b - a) * u, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const smoother = u => { u = clamp(u, 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); };
const vec = (lon, lat) => { lon *= D; lat *= D; const c = Math.cos(lat); return [c * Math.cos(lon), c * Math.sin(lon), Math.sin(lat)]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
const ll = v => [Math.atan2(v[1], v[0]) / D, Math.asin(clamp(v[2], -1, 1)) / D];
const angle = (a, b) => Math.atan2(Math.hypot(a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]), dot(a, b));
const slerp = (a, b, u) => { const w = angle(a, b); if (w < 1e-7) return a; const s = Math.sin(w); if (s < 1e-6) return a; const p = Math.sin((1 - u) * w) / s, q = Math.sin(u * w) / s; return norm([a[0]*p+b[0]*q, a[1]*p+b[1]*q, a[2]*p+b[2]*q]); };

const THEMES = {
  atlas: { name: 'Atlas', sky: ['#cfeaf0', '#7fbccb'], sea: '#a5d5df', land: '#fbf5e2', coast: '#6da5b1', border: '#cdbf9b', ink: '#12282e', halo: '#fffdf6', shade: .3, sw: 'linear-gradient(120deg,#a5d5df 50%,#fbf5e2 50%)' },
  satellite: { name: 'Satellite', tex: 'day.jpg', sky: ['#0a1826', '#02060c'], stars: 1, coast: '#ffffff30', border: '#ffffff66', ink: '#fff', halo: '#06131f', glow: '#7cc4ff', shade: .5, sw: 'linear-gradient(120deg,#123a63 50%,#4d6b3c 50%)' },
  night: { name: 'City lights', tex: 'night.jpg', sky: ['#0c1020', '#020308'], stars: 1, coast: '#8fb0d855', border: '#8fb0d84d', ink: '#fff', halo: '#05070f', glow: '#5a86d8', shade: .35, sw: 'radial-gradient(circle at 30% 40%,#ffd98a 0 6%,#0000 9%),radial-gradient(circle at 70% 60%,#ffd98a 0 7%,#0000 10%),#0b1230' },
  slate: { name: 'Slate', sky: ['#2b4148', '#16262b'], sea: '#1c3238', land: '#48646a', coast: '#7d9a9e', border: '#29434a', ink: '#fff', halo: '#13242a', shade: .4, sw: 'linear-gradient(120deg,#1c3238 50%,#48646a 50%)' },
  sherbet: { name: 'Sherbet', sky: ['#ffe3d3', '#f7a6a0'], sea: '#ffcfc4', land: '#fff7ec', coast: '#e98f86', border: '#f2c0a8', ink: '#4a1626', halo: '#fff7ec', shade: .2, sw: 'linear-gradient(120deg,#ffcfc4 50%,#fff7ec 50%)' },
};
const MODES = { plane: 'Plane', train: 'Train', bus: 'Bus', car: 'Car', ship: 'Ship', bike: 'Bike', walk: 'Walk' };

/* ---------- map data ---------- */
let land = [], lines = [], towns = [];
const cap = coords => { let s = [0, 0, 0]; const vs = coords.map(c => vec(c[0], c[1])); for (const v of vs) { s[0] += v[0]; s[1] += v[1]; s[2] += v[2]; } const c = norm(s); let m = 1; for (const v of vs) m = Math.min(m, dot(c, v)); return { c, r: Math.acos(clamp(m, -1, 1)) }; };
function setWorld(w, cities) {
  const f = topojson.feature(w, w.objects.land), polys = f.features.flatMap(x => x.geometry.type === 'Polygon' ? [x.geometry.coordinates] : x.geometry.coordinates);
  land = polys.map(p => ({ g: { type: 'Polygon', coordinates: p }, ...cap(p[0]) }));
  const m = topojson.mesh(w, w.objects.countries, (a, b) => a !== b);
  lines = m.coordinates.map(c => ({ g: { type: 'LineString', coordinates: c }, ...cap(c) }));
  towns = cities;
}

/* ---------- textured globe (WebGL) ---------- */
const gl = { cv: null, g: null, tex: {}, u: {}, want: new Set(), back: false };
// true from the moment the device drops the graphics until the map pictures and vehicles can be drawn again
const lost = () => !!gl.g && (gl.g.isContextLost() || gl.back) || Models.lost();
function glInit() {
  if (gl.cv) return gl.g;
  gl.cv = document.createElement('canvas');
  const g = gl.g = gl.cv.getContext('webgl', { preserveDrawingBuffer: true, antialias: false, premultipliedAlpha: true });
  if (!g) return null;
  gl.cv.addEventListener('webglcontextlost', e => { e.preventDefault(); gl.back = true; gl.tex = {}; });
  gl.cv.addEventListener('webglcontextrestored', async () => { setup(g); await Promise.all([...gl.want].map(u => loadTexture(u).catch(() => {}))); if (g.isContextLost()) return; gl.back = false; dispatchEvent(new Event('mapback')); });
  return setup(g);
}
function setup(g) {
  const sh = (t, s) => { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); g.attachShader(p, o); }, p = g.createProgram();
  sh(g.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}');
  sh(g.FRAGMENT_SHADER, `precision highp float;uniform sampler2D t;uniform vec2 c;uniform float R,H;uniform vec2 s;uniform vec3 r,u,f;
  vec3 soft(vec2 uv){vec2 p=uv*s-.5,i=floor(p),f=p-i,g=1.-f;vec2 a=g*g*g/6.,b=(4.-6.*f*f+3.*f*f*f)/6.,c=(4.-6.*g*g+3.*g*g*g)/6.,d=f*f*f/6.,x=a+b,y=c+d;vec2 m=(i-.5+b/x)/s,n=(i+1.5+d/y)/s;return (texture2D(t,m).rgb*x.x+texture2D(t,vec2(n.x,m.y)).rgb*y.x)*x.y+(texture2D(t,vec2(m.x,n.y)).rgb*x.x+texture2D(t,n).rgb*y.x)*y.y;}
  void main(){vec2 p=vec2(gl_FragCoord.x-c.x,(gl_FragCoord.y-(H-c.y)))/R;float q=dot(p,p);if(q>1.){gl_FragColor=vec4(0.);return;}
  float z=sqrt(1.-q);vec3 v=r*p.x+u*p.y+f*z;float lon=atan(v.y,v.x),lat=asin(clamp(v.z,-1.,1.));
  vec2 w=vec2(lon/6.2831853+.5,.5-lat/3.14159265);vec3 k=R*6.28>s.x*1.2?soft(w):texture2D(t,w).rgb;k=pow(k,vec3(.8));float e=clamp((1.-sqrt(q))*R,0.,1.);gl_FragColor=vec4(k*e,e);}`);
  g.linkProgram(p); g.useProgram(p);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  const a = g.getAttribLocation(p, 'a'); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
  for (const n of ['c', 'R', 'H', 's', 'r', 'u', 'f']) gl.u[n] = g.getUniformLocation(p, n);
  return g;
}
async function loadTexture(url) {
  if (gl.tex[url]) return gl.tex[url];
  const g = glInit(); if (!g) return null; gl.want.add(url);
  const im = new Image(); im.src = url; await im.decode(); if (g.isContextLost()) return null;
  let src = im; const max = g.getParameter(g.MAX_TEXTURE_SIZE);
  if (im.width > max) { src = document.createElement('canvas'); src.width = max; src.height = max / 2; src.getContext('2d').drawImage(im, 0, 0, max, max / 2); }
  const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, src);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.REPEAT); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
  t.w = src.width; t.h = src.height; return gl.tex[url] = t;
}
function drawTexture(ctx, W, H, cam, url) {
  const g = gl.g, t = gl.tex[url]; if (!g || !t || g.isContextLost()) return false;
  if (gl.cv.width !== W || gl.cv.height !== H) { gl.cv.width = W; gl.cv.height = H; }
  g.viewport(0, 0, W, H); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); g.bindTexture(g.TEXTURE_2D, t);
  g.uniform2f(gl.u.c, cam.cx, cam.cy); g.uniform1f(gl.u.R, cam.R); g.uniform1f(gl.u.H, H); g.uniform2f(gl.u.s, t.w, t.h);
  g.uniform3fv(gl.u.r, cam.right); g.uniform3fv(gl.u.u, cam.up); g.uniform3fv(gl.u.f, cam.fwd);
  g.drawArrays(g.TRIANGLES, 0, 3); ctx.drawImage(gl.cv, 0, 0); return true;
}

/* ---------- trip: stops -> path and timeline ---------- */
// trip.stops: [{name, sub, lon, lat, mode (of the leg that arrives here), via, track, photo}]
function build(trip, W, H) {
  const S = trip.stops, m = Math.min(W, H), base = m * .43, pace = trip.pace || 1;
  const T = { W, H, legs: [], segs: [], stops: [], total: 0, dur: 0, base };
  if (!S.length) { T.dur = 1; return T; }
  T.stops.push({ ...S[0], v: vec(S[0].lon, S[0].lat) });
  let raw = [T.stops[0].v], modes = [], track = false;
  for (let i = 1; i < S.length; i++) {
    const s = S[i], v = vec(s.lon, s.lat);
    if (s.track) { track = true; for (const p of s.track) raw.push(vec(p[0], p[1])); }
    raw.push(v); modes.push(s.mode);
    if (s.via && i < S.length - 1) continue;
    let pts = raw;
    if (pts.length > 2 && !track) for (let k = 0; k < 3; k++) { // round the corners at pass-through points
      const q = [pts[0]]; for (let j = 0; j < pts.length - 1; j++) q.push(slerp(pts[j], pts[j + 1], .25), slerp(pts[j], pts[j + 1], .75)); q.push(pts[pts.length - 1]); pts = q; }
    const fine = [pts[0]], cum = [0];
    for (let j = 1; j < pts.length; j++) { const w = angle(pts[j - 1], pts[j]); if (w < 1e-9) continue; const n = Math.max(1, Math.ceil(w / (track ? .01 : .006))); for (let k = 1; k <= n; k++) { fine.push(slerp(pts[j - 1], pts[j], k / n)); cum.push(cum[cum.length - 1] + w / n); } }
    const len = cum[cum.length - 1], mode = modes[0] || 'plane';
    let c = [0, 0, 0]; for (const p of fine) c = [c[0] + p[0], c[1] + p[1], c[2] + p[2]]; c = norm(c);
    let ext = 0; for (const p of fine) ext = Math.max(ext, angle(c, p));
    const a = clamp(ext, 1e-5, 1.45);
    T.legs.push({ pts: fine, cum, len, mode, mid: c, lift: mode === 'plane' ? Math.min(.17, len * .2) : 0, from: T.stops.length - 1, to: T.stops.length, R: Math.max(base, m * .36 / Math.sin(a)) });
    T.stops.push({ ...s, v }); T.total += len; raw = [v]; modes = []; track = false;
  }
  const maxR = m * 6.5;
  T.stops.forEach((s, i) => { const r = [T.legs[i - 1], T.legs[i]].filter(Boolean).map(l => l.R);
    const g = r.length ? Math.exp(r.reduce((a, b) => a + Math.log(b), 0) / r.length) : base * 3; s.R = r.length ? Math.max(Math.min(g * 2, maxR), Math.min(...r)) : base * 3; });
  T.legs.forEach(l => { const [x0, y0] = ll(T.stops[l.from].v), [x1, y1] = ll(T.stops[l.to].v), dx = (((x1 - x0) + 540) % 360 - 180) * Math.cos((y0 + y1) / 2 * D); l.lean = .2 * dx / (Math.hypot(dx, y1 - y0) || 1); });
  const add = (kind, d, o = {}) => { T.segs.push({ kind, t0: T.dur, d, ...o }); T.dur += d; };
  // opening and closing scenes: full-screen photos and clips before and after the map
  const scene = (kind, L) => { const items = [], ok = (L || []).filter(m => m.ready); let e = 0; ok.forEach((m, n) => { const lead = kind === 'opening' && !n ? 0 : .25, d = Media.secs(m) + lead + .25; items.push({ m, t0: e, d, lead }); e += d - .4; }); if (items.length) add(kind, e + .4, { items }); };
  scene('opening', trip.open?.media);
  add('intro', 3);
  T.stops.forEach((s, i) => { const items = []; let e = i ? .45 : .75; for (const m of s.media || []) if (m.ready) { const d = Media.secs(m) + .5; items.push({ m, t0: e, d }); e += d - .4; } add('stop', items.length ? e + .55 : i === 0 ? 1.1 : i === T.stops.length - 1 ? 1.7 : 1.5, { i, items });
    const l = T.legs[i]; if (l) add('leg', clamp(2.2 + Math.sqrt(l.len * EARTH) / 20, 2.8, 7.5) / pace, { i }); });
  if (T.legs.length) {
    let c = [0, 0, 0]; const all = T.legs.flatMap(l => l.pts); for (const s of T.stops) c = [c[0] + s.v[0], c[1] + s.v[1], c[2] + s.v[2]]; c = Math.hypot(...c) < .1 ? T.stops[0].v : norm(c);
    let e = 0; for (const p of all) e = Math.max(e, angle(c, p));
    T.fit = { v: c, R: Math.max(base, m * .37 / Math.sin(clamp(e, 1e-5, Math.PI / 2))) };
    add('outro', 1.9); add('end', trip.card ? 3.4 : 1.8);
  }
  scene('closing', trip.close?.media);
  return T;
}
const at = (l, u) => { const d = u * l.len, c = l.cum; let a = 0, b = c.length - 1; while (b - a > 1) { const k = (a + b) >> 1; c[k] <= d ? a = k : b = k; } const f = c[b] > c[a] ? (d - c[a]) / (c[b] - c[a]) : 0; return { v: slerp(l.pts[a], l.pts[b], clamp(f, 0, 1)), i: a }; };
// easing: out = quick then settle, back = slight overshoot, spring = settles with a wobble
const out = u => 1 - (1 - clamp(u, 0, 1)) ** 4, inn = u => clamp(u, 0, 1) ** 3, back = u => { u = clamp(u, 0, 1) - 1; return 1 + 2.4 * u * u * u + 1.4 * u * u; };
const spring = (t, w = 15, z = .5) => { if (t <= 0) return 0; const d = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * t) * (Math.cos(d * t) + z * w / d * Math.sin(d * t)); };
// ground speed along a leg: pulls away gently, cruises, brakes into the stop
const travel = p => { const a = .3, b = .34, v = 1 / (1 - a / 2 - b / 2), g = u => u - Math.sin(Math.PI * u) / Math.PI; if (p < a) return v * a * g(p / a) / 2; if (p < 1 - b) return v * (a / 2 + p - a); return 1 - v * b * g((1 - p) / b) / 2; };
const DROP = .16; // the pin starts to fall just before the vehicle stops

function state(T, t) {
  t = clamp(t, 0, T.dur - 1e-4); const g = T.segs.find(s => t < s.t0 + s.d) || T.segs[T.segs.length - 1];
  if (!g) return { v: vec(15, 25), lr: Math.log(T.base), lean: 0, leg: 0, u: 0, kind: 'empty', p: 0, t };
  if (g.kind === 'opening' || g.kind === 'closing') return { ...state(T, g.kind === 'opening' ? g.t0 + g.d : g.t0 - 2e-4), t, scene: g };
  const p = (t - g.t0) / g.d, o = { kind: g.kind, p, sec: t - g.t0, left: g.t0 + g.d - t, i: g.i, items: g.items, lean: 0, t }, L = Math.log, IN = -.06, OUT = .06;
  if (g.kind === 'intro') { const s = T.stops[0], [lo, la] = ll(s.v), e = smoother((p - .34) / .66); o.v = vec(lo - 115 * (1 - out(p * .92 + .08 * p)), la * lerp(.45, 1, e)); o.lr = lerp(L(T.base * lerp(.8, 1, out(p * 2))), L(s.R) + IN, e); o.leg = 0; o.u = 0; o.lean = .25 * (1 - smooth(p)); }
  else if (g.kind === 'stop') { const s = T.stops[g.i], a = T.legs[g.i - 1], b = T.legs[g.i]; o.v = s.v; o.lr = L(s.R) + lerp(IN, OUT, p); o.leg = g.i; o.u = 0; o.lean = lerp(a ? a.lean * .4 : 0, b ? b.lean * .4 : 0, smooth(p)); }
  else if (g.kind === 'leg') { const l = T.legs[g.i], u = travel(p), w = Math.sin(Math.PI * smooth(p)) ** 2, a = L(T.stops[l.from].R) + OUT, b = L(T.stops[l.to].R) + IN;
    o.u = u; o.leg = g.i; o.v = slerp(at(l, Math.min(1, u + .05 * w)).v, l.mid, w * .34); o.lr = lerp(lerp(a, b, smooth(p)), L(l.R), w); o.lean = l.lean * (.4 + .6 * w); }
  else { const s = T.stops[T.stops.length - 1], e = g.kind === 'outro' ? smoother(p) : 1, z = g.kind === 'end' ? out(p) * .05 : 0; o.v = slerp(s.v, T.fit.v, e); o.lr = lerp(L(s.R) + OUT, L(T.fit.R), e) + z; o.leg = T.legs.length; o.u = 0; const [lo, la] = ll(o.v); o.v = vec(lo + (g.kind === 'end' ? o.sec * .9 * (T.base / T.fit.R) : 0), la); }
  return o;
}
// The camera is a smoothed follower of the raw path, so it lags, glides through stops and never snaps.
const KERN = [-.42, -.33, -.24, -.16, -.08, 0, .07, .14, .21].map(d => [d, d < 0 ? 1 - (d / .5) ** 2 : 1 - (d / .28) ** 2]);
function follow(T, t) { let v = [0, 0, 0], lr = 0, lean = 0, W = 0; for (const [d, w] of KERN) { const s = state(T, t + d); v = [v[0] + s.v[0] * w, v[1] + s.v[1] * w, v[2] + s.v[2] * w]; lr += s.lr * w; lean += s.lean * w; W += w; } return { v: norm(v), R: Math.exp(lr / W), lean: lean / W }; }
function camera(q, W, H, base, t) {
  const tilt = .72 * smooth(Math.log(q.R / base) / Math.log(4.5)), T = q.v, [lon] = ll(T), lo = lon * D, k = Math.min(W, H), R = q.R;
  const e = [-Math.sin(lo), Math.cos(lo), 0], n = [T[1]*e[2]-T[2]*e[1], T[2]*e[0]-T[0]*e[2], T[0]*e[1]-T[1]*e[0]], cb = Math.cos(q.lean), sb = Math.sin(q.lean), mix = (a, x, b, y) => [a[0]*x+b[0]*y, a[1]*x+b[1]*y, a[2]*x+b[2]*y];
  const up0 = mix(n, cb, e, sb), right = mix(e, cb, n, -sb), fwd = mix(T, Math.cos(tilt), up0, -Math.sin(tilt)), up = mix(up0, Math.cos(tilt), T, Math.sin(tilt)), [fl, fa] = ll(fwd), l2 = fl * D, a2 = fa * D;
  const e2 = [-Math.sin(l2), Math.cos(l2), 0], n2 = [-Math.sin(a2) * Math.cos(l2), -Math.sin(a2) * Math.sin(l2), Math.cos(a2)], gamma = Math.atan2(dot(up, e2), dot(up, n2));
  // slight drift, like a camera on a boom
  return { R, lon: fl, lat0: fa, gamma, cx: W / 2 + Math.sin(t * .9) * k * .005, cy: H / 2 + R * Math.sin(tilt) + Math.sin(t * .67 + 1) * k * .006, W, H, tilt, v: T, fwd, right, up };
}
const proj = (c, v, h = 0) => { const k = c.R * (1 + h), x = dot(v, c.right), y = dot(v, c.up), z = dot(v, c.fwd); return { x: c.cx + k * x, y: c.cy - k * y, ok: z > 0 || (x * x + y * y) * (1 + h) * (1 + h) > 1 }; };

const HALF = { plane: 100, train: 104, bus: 98, car: 80, ship: 112, bike: 80, walk: 74 }; // half length on screen, in 1/1080 of the frame
let PUFF; const puff = () => { if (PUFF) return PUFF; PUFF = document.createElement('canvas'); PUFF.width = 256; PUFF.height = 160; const x = PUFF.getContext('2d'); for (const [px, py, r, a] of [[70, 95, 48, .8], [118, 74, 60, .9], [172, 92, 52, .8], [128, 106, 50, .7], [208, 108, 30, .6], [40, 110, 28, .5]]) { const g = x.createRadialGradient(px - r * .2, py - r * .25, 0, px, py, r); g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(.5, `rgba(250,253,255,${a * .55})`); g.addColorStop(1, 'rgba(240,248,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 160); } return PUFF; };
let SHADE; const shade = () => { if (SHADE) return SHADE; SHADE = document.createElement('canvas'); SHADE.width = SHADE.height = 128; const x = SHADE.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, '#001520'); g.addColorStop(.35, 'rgba(0,21,32,.7)'); g.addColorStop(1, 'rgba(0,21,32,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return SHADE; };
const rnd = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const rgba = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;

/* ---------- drawing ---------- */
const STARS = Array.from({ length: 220 }, (_, i) => { const r = n => { const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x); }; return [r(1), r(2), .5 + r(3) ** 3 * 2, .25 + r(4) * .7]; });
const font = (w, s) => `${w} ${s}px Overpass, "Segoe UI", Roboto, sans-serif`;
function text(ctx, s, x, y, th, w, size, al = 'center') { ctx.font = font(w, size); ctx.textAlign = al; ctx.lineJoin = 'round'; ctx.strokeStyle = th.halo; ctx.lineWidth = size * .26; ctx.strokeText(s, x, y); ctx.fillStyle = th.ink; ctx.fillText(s, x, y); }
function fitText(ctx, s, w, size, max) { ctx.font = font(w, size); const k = ctx.measureText(s).width; return k > max ? size * max / k : size; }
const box = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };

function draw(ctx, W, H, trip, T, t) {
  const th = THEMES[trip.theme] || THEMES.atlas, st = state(T, t), c = camera(T.stops.length ? follow(T, t) : { v: st.v, R: T.base, lean: 0 }, W, H, T.base, t), k = Math.min(W, H) / 1080, R = c.R, col = trip.color;
  ctx.globalAlpha = 1;
  const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, th.sky[0]); sky.addColorStop(1, th.sky[1]); ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  if (th.stars) { ctx.fillStyle = '#fff'; for (const s of STARS) { ctx.globalAlpha = s[3]; ctx.beginPath(); ctx.arc(((s[0] - c.lon / 900 + 2) % 1) * W, s[1] * H, s[2] * 1.4 * k, 0, 7); ctx.fill(); } ctx.globalAlpha = 1; }
  const seen = R < Math.hypot(W, H) * 2.5;
  if (seen) { const g = ctx.createRadialGradient(c.cx, c.cy, R * .98, c.cx, c.cy, R * 1.12); g.addColorStop(0, (th.glow || '#ffffff') + '88'); g.addColorStop(1, (th.glow || '#ffffff') + '00'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.cx, c.cy, R * 1.12, 0, 7); ctx.fill(); }
  // land and borders
  const p = d3.geoOrthographic().scale(R).translate([c.cx, c.cy]).rotate([-c.lon, -c.lat0, c.gamma / D]).clipAngle(90).clipExtent([[-20, -20], [W + 20, H + 20]]).precision(0), path = d3.geoPath(p, ctx);
  const half = Math.hypot(W, H) / 2 / R, view = half > .4 ? null : half * 2.2, near = o => view === null ? dot(o.c, c.fwd) > Math.cos(Math.min(Math.PI, Math.PI / 2 + o.r)) - 1e-6 : angle(o.c, c.v) < o.r + view;
  const textured = th.tex && drawTexture(ctx, W, H, c, th.tex);
  if (!textured) { ctx.fillStyle = th.sea || '#16324a'; ctx.beginPath(); ctx.arc(c.cx, c.cy, R, 0, Math.PI * 2); ctx.fill(); }
  ctx.beginPath(); for (const o of land) if (near(o)) path(o.g);
  if (!textured) { ctx.fillStyle = th.land || '#3d5a48'; ctx.fill(); }
  ctx.lineJoin = 'round'; ctx.strokeStyle = th.coast; ctx.lineWidth = 1.6 * k; ctx.stroke();
  ctx.beginPath(); for (const o of lines) if (near(o)) path(o.g);
  ctx.strokeStyle = th.border; ctx.lineWidth = 1.8 * k; ctx.stroke();
  if (seen) { const g = ctx.createRadialGradient(c.cx - R * .35, c.cy - R * .4, R * .2, c.cx, c.cy, R); g.addColorStop(0, '#0000'); g.addColorStop(.7, `rgba(0,20,40,${th.shade * .25})`); g.addColorStop(1, `rgba(0,20,40,${th.shade})`); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.cx, c.cy, R, 0, 7); ctx.fill(); }
  // nearby cities: each appears once the zoom leaves room for it
  if (trip.towns && R > T.base * 2.2) { const mine = T.stops; let n = 0;
    for (const o of towns) { const q = o.sep * R / k, a = smooth((q - 125) / 60); if (a <= 0) continue; if (dot(o.v, c.v) < Math.cos(Math.min(1.5, half * 1.8))) continue; const s = proj(c, o.v); if (!s.ok || s.x < 0 || s.x > W || s.y < 0 || s.y > H || (trip.hud && Math.abs(s.y - H * (H > W * 1.2 ? .12 : .1)) < 75 * k && Math.abs(s.x - W / 2) < 290 * k)) continue;
      if (mine.some(m => dot(m.v, o.v) > Math.cos(70 * k / R))) continue; if (++n > 60) break;
      ctx.globalAlpha = a * .75; ctx.fillStyle = th.ink; ctx.beginPath(); ctx.arc(s.x, s.y, 4 * k, 0, 7); ctx.fill(); text(ctx, o.name, s.x, s.y - 12 * k, th, 400, 21 * k); } ctx.globalAlpha = 1; }
  if (th.tex || th.shade > .25) { const m = Math.hypot(W, H) / 2, g = ctx.createRadialGradient(W / 2, H / 2, m * .55, W / 2, H / 2, m); g.addColorStop(0, '#0000'); g.addColorStop(1, th.tex ? 'rgba(0,6,14,.42)' : 'rgba(0,30,40,.16)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  route(ctx, W, H, trip, T, st, th, c, k, col, t);
}
function route(ctx, W, H, trip, T, st, th, c, k, col, t) {
  const line = (l, h, u0, u1, step = 0) => { ctx.beginPath(); let pen = false; const put = (v, hh) => { const s = proj(c, v, hh); if (!s.ok) { pen = false; return; } pen ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); pen = true; }; const a = at(l, u0), b = at(l, u1); put(a.v, h(u0)); for (let i = a.i + 1; i <= b.i; i++) put(l.pts[i], h(l.cum[i] / l.len)); put(b.v, h(u1)); };
  ctx.lineCap = ctx.lineJoin = 'round'; let head = null, dist = 0; const ending = st.kind === 'end' || st.kind === 'outro';
  T.legs.forEach((l, i) => {
    const h = u => l.lift * Math.sin(Math.PI * clamp(u, 0, 1)) ** .8, u = i < st.leg ? 1 : i === st.leg ? st.u : 0, zero = () => 0; dist += l.len * u;
    // the road ahead draws itself while waiting at a stop
    if (i === st.leg && u < 1) { const r = st.kind === 'stop' ? smoother((st.sec - (st.i ? st.sec + st.left - .95 : .35)) / .8) : st.kind === 'leg' ? 1 : 0; if (r > u + .001) { ctx.setLineDash([3 * k, 19 * k]); ctx.lineDashOffset = -t * 26 * k; line(l, h, u, r); ctx.strokeStyle = th.halo; ctx.globalAlpha = .5; ctx.lineWidth = 11 * k; ctx.stroke(); ctx.strokeStyle = th.ink; ctx.globalAlpha = .8; ctx.lineWidth = 6 * k; ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; } }
    if (u > 0) {
      if (l.lift) { line(l, zero, 0, u); ctx.strokeStyle = 'rgba(0,20,35,.2)'; ctx.lineWidth = 8 * k; ctx.stroke(); }
      line(l, h, 0, u); ctx.strokeStyle = th.halo; ctx.globalAlpha = .85; ctx.lineWidth = 16 * k; ctx.stroke(); ctx.globalAlpha = 1; ctx.strokeStyle = col; ctx.lineWidth = 9.5 * k; ctx.stroke();
      if (i === st.leg) for (let j = 0; j < 7; j++) { const w = 260 * k / c.R / l.len, a = u - w * (1 - j / 7), b = u - w * (1 - (j + 1) / 7); if (b <= 0) continue; line(l, h, Math.max(0, a), b); ctx.strokeStyle = `rgba(255,255,255,${.13 * (j + 1)})`; ctx.lineWidth = 4.5 * k; ctx.stroke(); } }
    if (i === st.leg && st.kind === 'leg') head = { l, h, u };
  });
  // at the end a light runs over the whole route
  if (ending && T.total) { const q = st.kind === 'outro' ? (st.sec - 1.1) / 2.2 : (st.sec + .8) / 2.2; if (q > 0 && q < 1) { let d = smoother(q) * T.total; for (const l of T.legs) { if (d <= l.len) { const h = u => l.lift * Math.sin(Math.PI * clamp(u, 0, 1)) ** .8, u = d / l.len, s = proj(c, at(l, u).v, h(u)); if (s.ok) { const r = 70 * k, g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r); g.addColorStop(0, '#fff'); g.addColorStop(.2, rgba(col, .8)); g.addColorStop(1, rgba(col, 0)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 7); ctx.fill(); } break; } d -= l.len; } } }
  // stops: dot, then a pin that drops, squashes and settles
  const labels = [];
  T.stops.forEach((s, i) => {
    const here = st.kind === 'stop' && st.i === i, soon = st.kind === 'leg' && st.i + 1 === i, next = soon || (st.kind === 'stop' && st.i + 1 === i), past = i <= st.leg && !here; if ((!here && !next && !past) || st.kind === 'intro') return;
    const q = proj(c, s.v); if (!q.ok || q.x < -300 || q.x > W + 300 || q.y < -99 || q.y > H + 300) return;
    const sec = here ? st.sec + (i ? DROP : -.12) : soon && st.left < DROP ? DROP - st.left : -1, leave = st.kind === 'leg' && st.i === i ? st.sec : 9, appear = next && !soon ? spring(st.sec - (st.sec + st.left - .35), 16, .55) : 1;
    if (appear <= 0) return; const r = (past || sec > .3 ? 13 : 10) * k * appear;
    if (sec > .3) for (const d of [0, .16]) { const w = (sec - .3 - d) / .9; if (w > 0 && w < 1) { ctx.beginPath(); ctx.ellipse(q.x, q.y, (14 + 105 * out(w)) * k, (14 + 105 * out(w)) * k * Math.cos(c.tilt), 0, 0, 7); ctx.globalAlpha = (1 - w) * .85; ctx.strokeStyle = d ? '#fff' : col; ctx.lineWidth = 7 * k * (1 - w) + k; ctx.stroke(); ctx.globalAlpha = 1; } }
    ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 7); ctx.fillStyle = past || sec > .3 ? col : th.halo; ctx.fill(); ctx.lineWidth = 5 * k; ctx.strokeStyle = past || sec > .3 ? '#fff' : th.ink; ctx.stroke();
    const away = leave < 9 ? 1 - inn(leave / .28) : 1; let top = 0;
    if ((sec > 0 || leave < .28) && !(here && st.items.length && sec > .55 && st.left > .45)) { const fall = leave < 9 ? 1 : inn(sec / .3), land = sec - .3, sq = leave < 9 || land < 0 ? 0 : Math.exp(-7 * land) * Math.cos(land * 24) * .3, z = 1.15 * k * away, y = q.y - (1 - fall) * 420 * k; top = 88 * z;
      ctx.fillStyle = `rgba(0,15,25,${.32 * fall * away})`; ctx.beginPath(); ctx.ellipse(q.x + 9 * k, q.y + 3 * k, 24 * k * (1.7 - .7 * fall), 9 * k * (1.7 - .7 * fall), 0, 0, 7); ctx.fill();
      ctx.save(); ctx.globalAlpha = Math.min(1, fall * 5) * Math.min(1, away * 2); ctx.translate(q.x, y); ctx.scale(z * (1 + sq), z * (1 - sq)); const g = ctx.createLinearGradient(-30, -80, 30, 0); g.addColorStop(0, '#fff'); g.addColorStop(.22, col); g.addColorStop(1, col); ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-8, -20, -32, -32, -32, -56); ctx.arc(0, -56, 32, Math.PI, 0); ctx.bezierCurveTo(32, -32, 8, -20, 0, 0); ctx.fillStyle = col; ctx.fill(); ctx.globalAlpha *= .55; ctx.fillStyle = g; ctx.fill(); ctx.globalAlpha = Math.min(1, fall * 5) * Math.min(1, away * 2); ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, -56, 13, 0, 7); ctx.fill(); ctx.restore(); }
    if (here && st.i === 0 && st.sec < .2) return; const grow = here || leave < .4 ? (here ? spring(sec - .34, 13, .6) : 1 - smooth(leave / .4)) : 0, near = here ? 1 : soon ? smooth(1.6 - st.left / 1.2) : 0;
    labels.push({ s, q, i, big: 1 + .55 * grow, a: next && !soon ? 0 : here || past ? (here && !i ? clamp(sec * 4 - 1, 0, 1) : 1) : out(st.sec / .5), pri: here ? 2 : soon ? 1 : 0, sec }); });
  if (trip.clouds) clouds(ctx, W, H, T, st, c, k, t, false);
  // the vehicle passes over pins and under labels
  if (head) vehicle(ctx, W, H, trip, T, st, th, c, k, col, t, head);
  const placed = []; labels.sort((a, b) => b.pri - a.pri);
  for (const { s, q, big, a, sec, pri } of labels) { if (a <= 0) continue; const z = fitText(ctx, s.name, 800, 40 * k * big, W * .8), w = ctx.measureText(s.name).width / 2 + 8 * k, x = pri ? clamp(q.x, Math.min(W / 2, w + 20 * k), Math.max(W / 2, W - w - 20 * k)) : q.x, rise = pri === 2 ? (1 - out((sec - .3) / .35)) * 16 * k : 0, y = q.y + 26 * k + z * .82 + rise, r = [x - w, y - z, x + w, y + z * .3]; if (placed.some(p => r[0] < p[2] && r[2] > p[0] && r[1] < p[3] && r[3] > p[1])) continue; placed.push(r); ctx.globalAlpha = a; text(ctx, s.name, x, y, th, 800, z);
    if (pri === 2 && s.sub && s.sub !== s.name) { ctx.globalAlpha = smooth((sec - .55) / .3) * smooth(st.left / .25); text(ctx, s.sub, x, y + 40 * k + (1 - out((sec - .55) / .4)) * 14 * k, th, 600, 29 * k); } ctx.globalAlpha = 1; }
  if (trip.clouds) clouds(ctx, W, H, T, st, c, k, t, true);
  photo(ctx, W, H, T, st, c, k);
  overlay(ctx, W, H, trip, T, st, th, k, dist, t);
}
function vehicle(ctx, W, H, trip, T, st, th, c, k, col, t, { l, h, u }) {
  const mode = l.mode, night = trip.theme === 'night' || trip.theme === 'slate' ? 1 : 0, viewA = clamp(c.tilt + .3, .72, 1.02), px = d => d * k / c.R / l.len;
  const pose = (u, w) => { const z = Math.max(0, u - w), b = Math.min(1, u + w), A = proj(c, at(l, z).v), B = proj(c, at(l, b).v); return Math.atan2(B.x - A.x, (A.y - B.y) / Math.max(.3, Math.cos(c.tilt))); };
  const w = Math.max(px(34), .002), show = back(st.sec / .4) * (1 - inn((.24 - st.left) / .24)), s = HALF[mode] * k * show; if (s <= 1) return;
  const g = proj(c, at(l, u).v), p = proj(c, at(l, u).v, h(u)); if (!p.ok) return;
  if (mode === 'plane') { const up = h(u) / (l.lift || 1), rot = pose(u, w), turn = pose(Math.min(1, u + .05), w) - pose(Math.max(0, u - .05), w), climb = Math.cos(Math.PI * u) * .22 * (up > 0 ? 1 : 0), size = s * (1 + .38 * up), o = { heading: rot, view: viewA, bank: clamp(Math.atan2(Math.sin(turn), Math.cos(turn)) * 1.6, -.5, .5) + Math.sin(t * 1.7) * .05, pitch: climb, t, night };
    // contrails widen and fade behind the wings
    if (up > .1) for (const side of [-1, 1]) for (let j = 0; j < 9; j++) { const a = u - px(70 + j * 26), b = u - px(70 + (j + 1) * 26); if (b <= 0) break; const A = proj(c, at(l, a).v, h(a)), B = proj(c, at(l, b).v, h(b)), nx = Math.cos(rot) * side * 30 * k, ny = Math.sin(rot) * side * 30 * k * .7; ctx.beginPath(); ctx.moveTo(A.x + nx, A.y + ny); ctx.lineTo(B.x + nx, B.y + ny); ctx.strokeStyle = `rgba(255,255,255,${.5 * up * (1 - j / 9) ** 1.5})`; ctx.lineWidth = (4 + j * 1.3) * k; ctx.stroke(); }
    Models.draw(ctx, 'plane', col, g.x + 14 * k * up, g.y + 16 * k * up, s * (1 - .12 * up), { ...o, shadow: true, alpha: .32 - .12 * up }); Models.draw(ctx, 'plane', col, p.x, p.y, size, o); return; }
  const moving = clamp(Math.min(st.p / .15, (1 - st.p) / .15), 0, 1);
  if (mode === 'train') { // each coach follows the path the engine took
    const parts = []; for (let i = 3; i >= 0; i--) { const d = u - px(i ? 121 + 108 * (i - 1) : 0) * show; if (d <= 0 && i) continue; parts.push([i, Math.max(0, d)]); }
    parts.sort((a, b) => proj(c, at(l, a[1]).v).y - proj(c, at(l, b[1]).v).y); for (const sh of [true, false]) for (const [i, d] of parts) { const q = proj(c, at(l, d).v), o = { heading: pose(d, Math.max(px(20), .001)), view: viewA, t, night, bank: Math.sin(t * 9 + i) * .012 * moving }; Models.draw(ctx, i ? 'coach' : 'train', col, q.x, q.y, s, { ...o, shadow: sh, alpha: sh ? .32 : 1 }); } return; }
  const rot = pose(u, w), dx = Math.sin(rot), dy = -Math.cos(rot) * Math.cos(viewA);
  if (mode === 'ship') { for (const side of [-1, 1]) for (let j = 0; j < 8; j++) { const a = u - px(20 + j * 22), b = u - px(20 + (j + 1) * 22); if (b <= 0) break; const A = proj(c, at(l, a).v), B = proj(c, at(l, b).v), n = j => (16 + j * 6) * k * side; ctx.beginPath(); ctx.moveTo(A.x + Math.cos(rot) * n(j), A.y + Math.sin(rot) * n(j) * .7); ctx.lineTo(B.x + Math.cos(rot) * n(j + 1), B.y + Math.sin(rot) * n(j + 1) * .7); ctx.strokeStyle = `rgba(255,255,255,${.65 * moving * (1 - j / 8)})`; ctx.lineWidth = (6 - j * .5) * k; ctx.stroke(); } }
  else if (mode !== 'walk') for (let j = 0; j < 7; j++) { const life = (t * 1.6 + j / 7) % 1, back = HALF[mode] * k * (.8 + life * 1.1), x = p.x - dx * back + (rnd(j) - .5) * 24 * k, y = p.y - dy * back - life * 16 * k; ctx.fillStyle = `rgba(255,255,255,${.3 * moving * (1 - life) * (mode === 'bike' ? .5 : 1)})`; ctx.beginPath(); ctx.arc(x, y, (5 + 13 * life) * k, 0, 7); ctx.fill(); }
  if (night && (mode === 'car' || mode === 'bus')) { const x0 = p.x + dx * s * .85, y0 = p.y + dy * s * .85, L = 170 * k, g = ctx.createRadialGradient(x0, y0, 0, x0, y0, L); g.addColorStop(0, 'rgba(255,240,190,.55)'); g.addColorStop(1, 'rgba(255,240,190,0)'); const a = Math.atan2(dy, dx); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.arc(x0, y0, L, a - .32, a + .32); ctx.fill(); }
  const o = { heading: rot + (mode === 'bike' ? Math.sin(t * 4.5) * .05 : mode === 'ship' ? Math.sin(t * 1.3) * .04 : 0), view: viewA, t: t * (mode === 'walk' || mode === 'bike' ? 1 : 0) + .1, night, bank: mode === 'ship' ? Math.sin(t * 2.1) * .07 : mode === 'bike' ? Math.sin(t * 9) * .06 : Math.sin(t * 6) * .012, pitch: mode === 'ship' ? Math.sin(t * 1.6) * .035 : (st.p < .3 ? .05 : st.p > .7 ? -.05 : 0) * moving * (mode === 'walk' ? 0 : 1) }, bob = mode === 'bus' || mode === 'car' ? Math.abs(Math.sin(t * 7)) * 2 * k * moving : 0;
  Models.draw(ctx, mode, col, p.x, p.y, s, { ...o, shadow: true, alpha: .32 }); Models.draw(ctx, mode, col, p.x, p.y - bob, s, o);
}
// clouds hang above the ground, so they slide past faster than the map
function clouds(ctx, W, H, T, st, c, k, t, high) { const l = T.legs[st.leg]; if (!l || !l.lift || (st.kind !== 'leg' && st.kind !== 'stop')) return; const vis = st.kind === 'leg' ? smooth(st.sec / .9) * smooth(st.left / .7) : 0; if (vis <= 0) return; const im = puff();
  for (let j = 0; j < 11; j++) { if ((j % 5 === 2) !== high) continue; const a = at(l, (j + .3 + rnd(j) * .5) / 11), b = at(l, Math.min(1, (j + 1) / 11)).v, side = (rnd(j + 40) - .5) * 1.1 * Math.min(.5, l.len), n = norm([a.v[1]*b[2]-a.v[2]*b[1], a.v[2]*b[0]-a.v[0]*b[2], a.v[0]*b[1]-a.v[1]*b[0]]), v = norm([0, 1, 2].map(i => a.v[i] + n[i] * side + (b[i] - a.v[i]) * t * .01)), hh = l.lift * (.5 + rnd(j + 9) * .9), s = proj(c, v, hh), g = proj(c, v); if (!s.ok) continue; const w = (170 + rnd(j + 20) * 190) * k * (1 + hh * 2), hgt = w * .6; if (s.x < -w || s.x > W + w || s.y < -w || s.y > H + w) continue;
    ctx.globalAlpha = .16 * vis; ctx.drawImage(shade(), g.x + 20 * k - w * .45, g.y + 20 * k - w * .22, w * .9, w * .44); ctx.globalAlpha = vis * (high ? .3 : .5 + .3 * rnd(j + 3)); ctx.drawImage(im, s.x - w / 2, s.y - hgt / 2, w, hgt); } ctx.globalAlpha = 1; }
// which photos and clips are on screen at time t; the first and last quarter second are the entrance and exit
const showing = (T, t) => { const g = T.segs.find(s => t < s.t0 + s.d); if (!g?.items) return []; const sec = t - g.t0; return g.items.filter(a => sec >= a.t0 && sec < a.t0 + a.d).map(a => ({ m: a.m, d: Media.secs(a.m), local: Math.max(0, sec - a.t0 - (a.lead ?? .25)), sec: sec - a.t0, left: a.t0 + a.d - sec, n: g.items.indexOf(a), })); };
const clips = T => T.segs.flatMap(g => (g.items || []).map(a => ({ m: a.m, t: g.t0 + a.t0 + (a.lead ?? .25), d: Media.secs(a.m) })));
let fullness = 0;
function photo(ctx, W, H, T, st, c, k) { fullness = 0; const sc = st.scene, opening = sc?.kind === 'opening', items = sc ? sc.items : st.kind === 'stop' ? st.items : []; if (!items.length) return; const s = sc ? { name: '' } : T.stops[st.i], q = opening ? { x: c.cx, y: c.cy } : sc ? { x: W / 2, y: H / 2 } : proj(c, s.v), th = { ink: '#fff', halo: 'rgba(6,19,31,.75)' }, tall = H > W * 1.2;
  for (const it of showing(T, st.t)) { const { m, n } = it, e = m.edit, p = it.sec / (it.sec + it.left), kb = m.type === 'photo' && e.drift ? 1.02 + .09 * p : 1;
    if (sc || e.show === 'full') { // opens out of the pin, then closes back into it; later ones slide over the one before
      const a = n || opening ? 1 : smoother(it.sec / .6), last = n === items.length - 1, x = !last || (sc && !opening) ? 0 : opening ? smoother((.8 - it.left) / .8) : inn((.42 - it.left) / .42), z0 = opening ? 2 * c.R : 60 * k, o = a * (1 - x), slide = n ? 1 - out(it.sec / .55) : 0, w = lerp(z0, W, o), h = lerp(z0, H, o), cx = lerp(q.x, W / 2, o), cy = lerp(q.y, H / 2, o) + slide * H; fullness = Math.max(fullness, n ? 1 : o); if (o <= .01) continue;
      ctx.save(); if (opening) ctx.globalAlpha = smooth(o / .45); box(ctx, cx - w / 2, cy - h / 2, w, h, opening ? Math.min(w, h) / 2 * smooth((1 - o) * 1.6) : 60 * k * (1 - o)); ctx.clip(); const f = Math.max(w / W, h / H); Media.paint(ctx, m, cx - W * f / 2, cy - H * f / 2, W * f, H * f, kb * (1 + .12 * (1 - o)));
      const g = ctx.createLinearGradient(0, cy - H / 2, 0, cy + H / 2); g.addColorStop(0, 'rgba(0,10,20,.45)'); g.addColorStop(.28, 'rgba(0,10,20,0)'); g.addColorStop(.62, 'rgba(0,10,20,0)'); g.addColorStop(1, e.caption ? 'rgba(0,10,20,.55)' : 'rgba(0,10,20,.15)'); ctx.fillStyle = g; ctx.fillRect(cx - W / 2, cy - H / 2, W, H); ctx.restore();
      const ta = out((it.sec - .4) / .5) * (sc && !opening && last ? 1 : 1 - smooth(((opening && last ? .95 : .6) - it.left) / .3)); if (ta > 0) { ctx.globalAlpha = ta; if (s.name) { const z = fitText(ctx, s.name, 800, 76 * k, W * .84); text(ctx, s.name, W / 2, H * .13 + z * .3 + slide * H, th, 800, z); } if (e.caption) { const z = fitText(ctx, e.caption, 800, 56 * k, W * .84); text(ctx, e.caption, W / 2, H * (tall ? .78 : .88) + (1 - ta) * 30 * k + slide * H, th, 800, z); } ctx.globalAlpha = 1; } continue; }
    const a = spring(it.sec, 11, .55), x = inn((.32 - it.left) / .32); if (a <= 0) continue; const A = Media.aspect(m), M = Math.min(W, H) * .68, w = Math.min(A >= 1 ? M : M * 1.12 * Math.sqrt(A), H * .5 * A), h = w / A, b = 17 * k, cap = e.caption ? 62 * k : 0, z = (.35 + .65 * a) * (1 - x * .5), way = (st.i + n) % 2 ? -1 : 1, bottom = Math.max(q.y - 30 * k, H * (tall ? .19 : .04) + h + 2 * b + cap);
    ctx.save(); ctx.globalAlpha = clamp(it.sec * 6, 0, 1) * (1 - x); ctx.translate(clamp(q.x, w / 2 + 44 * k, W - w / 2 - 44 * k), bottom); ctx.rotate(way * (.03 + .16 * (1 - a))); ctx.scale(z, z); const top = -h - 2 * b - cap;
    for (let i = 5; i > 0; i--) { ctx.fillStyle = 'rgba(0,15,25,.07)'; box(ctx, -w / 2 - b + 12 * k - i * 4 * k, top + 18 * k - i * 4 * k, w + 2 * b + i * 8 * k, h + 2 * b + cap + i * 8 * k, 14 * k + i * 4 * k); ctx.fill(); }
    ctx.fillStyle = '#fffdf8'; box(ctx, -w / 2 - b, top, w + 2 * b, h + 2 * b + cap, 10 * k); ctx.fill(); Media.paint(ctx, m, -w / 2, top + b, w, h, kb); if (cap) { const z = fitText(ctx, e.caption, 600, 38 * k, w); ctx.textAlign = 'center'; ctx.fillStyle = '#12282e'; ctx.fillText(e.caption, 0, top + b + h + 28 * k + z * .5); } ctx.restore(); } }
const num = (rad, mi) => Math.round(rad * EARTH * (mi ? .621371 : 1)).toLocaleString('en-US') + (mi ? ' mi' : ' km');
function overlay(ctx, W, H, trip, T, st, th, k, dist, t) {
  const tall = H > W * 1.2;
  if (trip.title && st.kind === 'intro') { const z = fitText(ctx, trip.title, 800, 100 * k, W * .84), y = H * (tall ? .17 : .14) + z * .3, words = trip.title.split(/(\s+)/), full = ctx.measureText(trip.title).width; let x = W / 2 - full / 2, n = 0; ctx.textAlign = 'left';
    const wide = words.map(w => ctx.measureText(w).width); words.forEach((w, i) => { if (w.trim()) { const a = out((st.sec - .25 - n * .11) / .6), b = inn((.55 - st.left - .12 + n * .03) / .4); ctx.globalAlpha = clamp(a * 1.4, 0, 1) * (1 - b); if (a > 0) text(ctx, w, x, y + (1 - a) * 70 * k - b * 60 * k, th, 800, z, 'left'); n++; } x += wide[i]; }); ctx.globalAlpha = 1; }
  if (trip.hud && T.legs.length && (st.kind === 'leg' || st.kind === 'stop')) { const first = st.kind === 'stop' && st.i === 0, lastS = st.kind === 'stop' && st.i === T.stops.length - 1, a = first ? out((st.sec - .4) / .5) : 1, x = lastS ? inn((.35 - st.left) / .35) : 0, pop = st.kind === 'stop' && st.i ? Math.exp(-6 * st.sec) * Math.sin(st.sec * 16) * .16 : 0, y = H * (tall ? .13 : .11) - (1 - a) * 70 * k - x * 80 * k;
    ctx.save(); ctx.globalAlpha = a * (1 - x) * (1 - fullness); ctx.translate(W / 2, y); ctx.scale(1 + pop, 1 + pop); text(ctx, num(dist, trip.miles), 0, 26 * k, th, 800, 80 * k); ctx.restore(); ctx.globalAlpha = 1; }
  if (trip.card && fullness < .5 && T.legs.length && (st.kind === 'end' || st.kind === 'outro')) { const seen = 1 - fullness * 2; const sec = st.kind === 'end' ? st.sec + .55 : .55 - st.left; if (sec <= 0) return; const a = spring(sec, 10, .72);
    const w = Math.min(W * .84, 900 * k), cnt = new Set(T.stops.map(s => s.sub).filter(Boolean)).size || 1, up = i => out((sec - .3 - i * .12) / 1.1), rows = [[num(T.total * up(0), trip.miles), 'travelled'], [String(Math.round(T.stops.length * up(1))), T.stops.length === 1 ? 'stop' : 'stops'], [String(Math.round(cnt * up(2))), cnt === 1 ? 'country' : 'countries']], z = trip.title ? fitText(ctx, trip.title, 800, 58 * k, w - 80 * k) : 0, h = (trip.title ? 110 : 40) * k + 130 * k, x = (W - w) / 2, y = H * (tall ? .8 : .95) - h + (1 - a) * (h + H * .22);
    for (let i = 5; i > 0; i--) { ctx.fillStyle = 'rgba(0,15,25,.06)'; ctx.globalAlpha = seen; box(ctx, x + 8 * k - i * 4 * k, y + 14 * k - i * 4 * k, w + i * 8 * k, h + i * 8 * k, 28 * k + i * 4 * k); ctx.fill(); } ctx.fillStyle = '#fffdf6'; box(ctx, x, y, w, h, 28 * k); ctx.fill(); ctx.textAlign = 'left'; let yy = y + 44 * k;
    if (trip.title) { const q = out((sec - .15) / .5); ctx.globalAlpha = q * seen; ctx.fillStyle = '#12282e'; ctx.font = font(800, z); ctx.fillText(trip.title, x + 40 * k, y + 78 * k + (1 - q) * 20 * k); yy += 70 * k; }
    const xs = [40, w / k * .52, w / k * .74]; rows.forEach(([n, l], i) => { const q = out((sec - .28 - i * .12) / .5), d = (1 - q) * 26 * k; ctx.globalAlpha = q * seen; ctx.fillStyle = i ? '#12282e' : '#c8321f'; ctx.font = font(800, 54 * k); ctx.fillText(n, x + xs[i] * k, yy + 40 * k + d); ctx.fillStyle = '#4e666c'; ctx.font = font(400, 28 * k); ctx.fillText(l, x + xs[i] * k, yy + 82 * k + d); }); ctx.globalAlpha = 1; }
}
return { lost, THEMES, MODES, vec, angle, EARTH, setWorld, loadTexture, build, state, draw, num, showing, clips };
})();
