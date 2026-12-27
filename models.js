// 3D vehicles, built from code and lit from the top left. Model space: x right, y forward, z up; a vehicle is about 2 units long.
const Models = (() => {
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const C = { white: hex('#f7f5ee'), grey: hex('#b9c3c6'), dark: hex('#26343a'), glass: hex('#2f4d5c'), tyre: hex('#1b2327'), wood: hex('#c99b66'), skin: hex('#d99a73'), jean: hex('#33557a'), hull: hex('#22394a') };
const GL = .75; // how strongly windows and lamps shine on dark maps
class Mesh {
  constructor() { this.d = []; }
  tri(a, b, c, na, nb, nc, col, e = 0) { for (const [p, n] of [[a, na], [b, nb], [c, nc]]) this.d.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], e); }
  quad(a, b, c, d, col, e = 0) { const u = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], v = [d[0]-a[0], d[1]-a[1], d[2]-a[2]]; let n = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]; const l = Math.hypot(...n) || 1; n = n.map(x => x / l); this.tri(a, b, c, n, n, n, col, e); this.tri(a, c, d, n, n, n, col, e); }
  // eight corners: bottom 0-3 then top 4-7, each anticlockwise seen from above
  solid(p, col, e) { const q = (a, b, c, d) => this.quad(p[a], p[b], p[c], p[d], col, e); q(4, 5, 6, 7); q(3, 2, 1, 0); q(0, 1, 5, 4); q(1, 2, 6, 5); q(2, 3, 7, 6); q(3, 0, 4, 7); return this; }
  box(x0, x1, y0, y1, z0, z1, col, e) { return this.solid([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], col, e); }
  // flat plate from an outline of 4 points (anticlockwise from above) with a thickness
  plate(o, th, col) { return this.solid([...o.map(p => [p[0], p[1], p[2] - th]), ...o.map(p => [p[0], p[1], p[2] + th])], col); }
  // skin over cross-sections s = [y, halfWidth, halfHeight, centreZ, centreX]; e = roundness (2 round, 8 boxy); paint(y, side -1..1, up -1..1) -> [colour, glow]
  loft(s, e, paint, n = 28) {
    const pt = (r, j) => { const a = j / n * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), f = x => Math.sign(x) * Math.abs(x) ** (2 / e); return [(r[4] || 0) + r[1] * f(c), r[0], r[3] + r[2] * f(q)]; };
    const P = s.map(r => Array.from({ length: n }, (_, j) => pt(r, j))), N = P.map((r, i) => r.map((_, j) => { const a = P[Math.max(0, i - 1)][j], b = P[Math.min(P.length - 1, i + 1)][j], c = r[(j + n - 1) % n], d = r[(j + 1) % n], u = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], v = [d[0]-c[0], d[1]-c[1], d[2]-c[2]]; const m = [v[1]*u[2]-v[2]*u[1], v[2]*u[0]-v[0]*u[2], v[0]*u[1]-v[1]*u[0]], l = Math.hypot(...m); return l < 1e-9 ? [0, i ? 1 : -1, 0] : m.map(x => -x / l); }));
    for (let i = 0; i < s.length - 1; i++) for (let j = 0; j < n; j++) { const k = (j + 1) % n, a = (j + .5) / n * Math.PI * 2, f = x => Math.sign(x) * Math.abs(x) ** (2 / e), [col, g] = paint((s[i][0] + s[i + 1][0]) / 2, f(Math.cos(a)), f(Math.sin(a))); this.tri(P[i][j], P[i][k], P[i + 1][k], N[i][j], N[i][k], N[i + 1][k], col, g || 0); this.tri(P[i][j], P[i + 1][k], P[i + 1][j], N[i][j], N[i + 1][k], N[i + 1][j], col, g || 0); }
    return this;
  }
  tube(a, b, r, col, r2 = r, n = 10) { const w = [b[0]-a[0], b[1]-a[1], b[2]-a[2]], l = Math.hypot(...w) || 1, z = w.map(x => x / l), t = Math.abs(z[2]) < .9 ? [0, 0, 1] : [1, 0, 0]; let u = [z[1]*t[2]-z[2]*t[1], z[2]*t[0]-z[0]*t[2], z[0]*t[1]-z[1]*t[0]]; const m = Math.hypot(...u); u = u.map(x => x / m); const v = [z[1]*u[2]-z[2]*u[1], z[2]*u[0]-z[0]*u[2], z[0]*u[1]-z[1]*u[0]];
    for (let j = 0; j < n; j++) { const f = k => { const q = k / n * Math.PI * 2, c = Math.cos(q), s = Math.sin(q); return u.map((x, i) => x * c + v[i] * s); }, p = f(j), q = f(j + 1), at = (o, d, r) => o.map((x, i) => x + d[i] * r), A = at(a, p, r), B = at(a, q, r), D = at(b, p, r2), E = at(b, q, r2); this.tri(A, B, E, p, q, q, col); this.tri(A, E, D, p, q, p, col); this.tri(b, D, E, z, z, z, col); const y = z.map(x => -x); this.tri(a, B, A, y, y, y, col); } return this; }
  ball(c, r, col, sq = 1) { const s = []; for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI; s.push([c[1] - Math.cos(a) * r, Math.sin(a) * r, Math.sin(a) * r * sq, c[2], c[0]]); } return this.loft(s, 2, () => [col], 18); }
  wheels(x, ys, r, w) { for (const y of ys) for (const s of [-1, 1]) { this.tube([s * (x - w), y, r], [s * (x + w), y, r], r, C.tyre, r, 14); this.tube([s * (x + w), y, r], [s * (x + w + .012), y, r], r * .5, C.grey, r * .5, 10); } return this; }
}
const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
const make = {
  plane(col) { const m = new Mesh();
    const wid = y => y > .55 ? Math.sqrt(Math.max(0, 1 - ((y - .55) / .45) ** 2)) : y < -.45 ? 1 - ((-.45 - y) / .55) ** 1.4 * .88 : 1;
    m.loft(steps(-1, 1, 44).map(y => { const w = Math.max(.002, wid(y)) * .125; return [y, w, w * 1.05, y < -.45 ? (-.45 - y) * .12 : y > .8 ? -(y - .8) * .12 : 0]; }), 2, (y, s, u) => y > .76 && y < .87 && u > .25 ? [C.glass, GL] : Math.abs(s) > .82 && u > .08 && u < .5 && y > -.55 && y < .66 && Math.round(y * 22) % 2 ? [C.glass, GL] : u < -.35 || y < -.72 ? [col] : [C.white]);
    for (const s of [-1, 1]) { const o = a => s > 0 ? a : a.map(p => [-p[0], p[1], p[2]]).reverse();
      m.plate(o([[.08, -.18, -.04], [.98, -.42, .05], [.98, -.28, .05], [.08, .3, -.04]]), .016, C.white); m.plate(o([[.955, -.44, .05], [1.0, -.44, .05], [1.0, -.28, .05], [.955, -.28, .05]]), .05, col);
      m.plate(o([[.03, -.96, .08], [.4, -1.02, .1], [.4, -.92, .1], [.03, -.74, .08]]), .012, C.white);
      m.loft([[-.02, .035], [.0, .055], [.2, .068], [.28, .062], [.29, .045], [.285, .001]].map(r => [r[0], r[1], r[1], -.11, s * .38]), 2, y => [y > .275 ? C.dark : col], 16); }
    m.solid([[-.014, -1.0, .1], [.014, -1.0, .1], [.014, -.62, .1], [-.014, -.62, .1], [-.01, -1.08, .46], [.01, -1.08, .46], [.01, -.93, .46], [-.01, -.93, .46]], col); return m; },
  train(col, coach) { const m = new Mesh(), L = coach ? .5 : .62, W = .165, H = .17;
    const s = steps(-L, L, coach ? 30 : 40).map(y => { let k = 1; const e = y - (L - .34); if (!coach && e > 0) k = Math.sqrt(Math.max(0, 1 - (e / .345) ** 2.4)); else if (L - Math.abs(y) < .03 || (!coach && y + L < .03)) k = .94; return [y, W * (.35 + .65 * k) * (k < .02 ? .01 : 1), Math.max(.002, H * k), .05 + H - (1 - k) * H * .75]; }); s.unshift([-L - .001, .001, .001, .2]); s.push([L + .001, .001, .001, coach ? .2 : .1]);
    m.loft(s, 5, (y, x, u) => { if (!coach && y > L - .26 && y < L - .1 && u > .35) return [C.glass, GL]; if (Math.abs(x) > .9 && u > -.05 && u < .62 && y < L - (coach ? .06 : .3) && y > -L + .06 && Math.floor((y + 1) * 11) % 2) return [C.glass, GL]; if (u < -.12 && u > -.62) return [col]; return [u > .8 ? C.grey : u < -.6 ? C.dark : C.white]; }, 40);
    m.box(-.06, .06, -.25, .05, .38, .41, C.dark); if (!coach) for (const x of [-.09, .09]) m.box(x - .025, x + .025, L - .12, L - .03, .1, .14, [1, .95, .75], 1); return m; },
  bus(col) { const m = new Mesh(), L = .92, W = .25, H = .26, z = .1 + H;
    const s = steps(-L, L, 56).map(y => { const d = L - Math.abs(y), k = d < .05 ? Math.sqrt(1 - ((.05 - d) / .05) ** 2) * .12 + .88 : 1; return [y, W * k, H * k, z]; }); s.unshift([-L - .001, .001, .001, z]); s.push([L + .001, .001, .001, z]);
    m.loft(s, 7, (y, x, u) => { if (Math.abs(y) > L - .012) return u > -.12 && u < .8 ? [C.glass, GL] : [col]; if (Math.abs(x) > .93 && u > .02 && u < .72 && Math.abs(y) < L - .06) return Math.floor((y + 2) * 9) % 3 ? [C.glass, GL] : [col]; if (u > .9) return [C.white]; if (u < -.35 && u > -.55) return [C.white]; return [u < -.86 ? C.dark : col]; }, 48);
    m.box(-.13, .13, .25, .6, z + H, z + H + .045, C.grey).box(-.13, .13, -.6, -.2, z + H, z + H + .045, C.grey).box(-.06, .06, -.03, .09, z + H, z + H + .03, C.dark);
    for (const x of [-1, 1]) { m.box(x * .17 - .04, x * .17 + .04, L - .01, L + .012, .17, .22, [1, .95, .75], 1).box(x * .19 - .03, x * .19 + .03, -L - .012, -L + .01, .2, .25, [.9, .15, .1], .8); m.tube([x * .23, L - .06, .5], [x * .33, L + .03, .47], .012, C.dark); m.box(x * .33 - .02, x * .33 + .02, L + .01, L + .04, .36, .48, C.dark); } return m.wheels(.215, [.58, -.52], .1, .035); },
  car(col) { const m = new Mesh();
    const hood = y => y > .3 ? .155 - (y - .3) * .06 : y < -.55 ? .16 : .17, s = steps(-.86, .86, 36).map(y => { const d = .86 - Math.abs(y), k = d < .16 ? Math.sqrt(1 - ((.16 - d) / .16) ** 2) * .3 + .7 : 1; return [y, .345 * k, hood(y) * (.8 + .2 * k), .1 + hood(y)]; }); s.unshift([-.861, .001, .001, .25]); s.push([.861, .001, .001, .22]);
    m.loft(s, 4.5, (y, x, u) => [u < -.7 ? C.dark : col], 32);
    m.loft([[-.62, .001, .001, .4], [-.6, .25, .02, .4], [-.42, .28, .15, .42], [-.36, .285, .175, .42], [.02, .285, .185, .42], [.08, .28, .175, .42], [.34, .26, .02, .4], [.36, .001, .001, .4]], 4.5, (y, x, u) => y > -.4 && y < .06 && u > .55 ? [col] : y > -.2 && y < -.12 ? [col] : [C.glass, GL * .6], 32);
    for (const x of [-1, 1]) { m.box(x * .23 - .055, x * .23 + .055, .8, .855, .22, .28, [1, .95, .75], 1).box(x * .23 - .055, x * .23 + .055, -.855, -.8, .25, .3, [.9, .15, .1], .8).box(x * .36 - .035, x * .36 + .035, .2, .26, .34, .4, col); } return m.wheels(.31, [.52, -.52], .13, .045); },
  ship(col) { const m = new Mesh(), w = y => y > .1 ? .25 * Math.sqrt(Math.max(0, 1 - ((y - .1) / .92) ** 2.2)) : y < -.8 ? .25 - (-.8 - y) * .3 : .25;
    const hs = steps(-1, 1.01, 34); m.loft([[-1.001, .001, .001, .1], ...hs.map(y => [y, Math.max(.004, w(y)), .16 + Math.max(0, y - .4) * .08, .1])], 3.4, (y, x, u) => [u < -.3 ? col : u < .25 && u > .1 ? C.white : C.hull], 32);
    for (let i = 0; i < hs.length - 1; i++) { const a = hs[i], b = hs[i + 1], z = y => .255 + Math.max(0, y - .4) * .08; m.quad([-w(a) * .86, a, z(a)], [w(a) * .86, a, z(a)], [w(b) * .86, b, z(b)], [-w(b) * .86, b, z(b)], C.wood); }
    const deck = (x, y0, y1, z0, z1) => { m.box(-x, x, y0, y1, z0, z1, C.white); for (const s of [-1, 1]) for (let y = y0 + .05; y < y1 - .05; y += .09) m.box(s * x - .004, s * x + .004, y, y + .05, z0 + .03, z1 - .025, C.glass, GL); };
    deck(.18, -.72, .36, .25, .36); deck(.155, -.62, .26, .36, .46); deck(.12, -.3, .18, .46, .55); m.box(-.125, .125, .175, .19, .48, .535, C.glass, GL); m.tube([0, -.12, .5], [0, -.16, .76], .06, col, .055, 16); m.tube([0, -.4, .44], [0, -.44, .68], .06, col, .055, 16); m.tube([0, .1, .55], [0, .1, .78], .01, C.white);
    for (const s of [-1, 1]) for (const y of [-.5, -.3, -.1]) m.box(s * .185 - .02, s * .185 + .02, y, y + .11, .37, .41, [.95, .5, .15]); return m; },
  bike(col, t) { const m = new Mesh(), ring = (y, r) => { for (let i = 0; i < 18; i++) { const p = a => [0, y + Math.cos(a) * r, r + .02 + Math.sin(a) * r]; m.tube(p(i / 18 * 6.2832), p((i + 1) / 18 * 6.2832), .022, C.tyre, .022, 6); } for (let i = 0; i < 4; i++) { const a = -t * 9 + i * .785; m.tube([0, y + Math.cos(a) * r, r + Math.sin(a) * r], [0, y - Math.cos(a) * r, r - Math.sin(a) * r], .006, C.grey, .006, 5); } };
    ring(-.5, .29); ring(.5, .29); const hub = [0, -.08, .3], seat = [0, -.24, .74], bar = [0, .36, .78]; m.tube(hub, seat, .025, col).tube(hub, bar, .025, col).tube(seat, bar, .025, col).tube([0, -.5, .31], seat, .018, col).tube([0, -.5, .31], hub, .018, col).tube([0, .5, .31], bar, .025, col).tube([-.2, .38, .84], [.2, .38, .84], .02, C.dark);
    const hip = [0, -.24, .84], neck = [0, .16, 1.24]; m.tube(hip, neck, .115, col, .14, 14); m.ball([0, .16, 1.24], .14, col); m.ball(hip, .125, C.dark); m.ball([0, .27, 1.42], .115, C.skin); m.ball([0, .255, 1.47], .135, C.white, .75);
    for (const s of [-1, 1]) { const a = -t * 9 + (s > 0 ? 0 : Math.PI), f = [s * .09, hub[1] + Math.cos(a) * .15, hub[2] + Math.sin(a) * .15], k = [s * .11, (f[1] + hip[1]) / 2 + .24, (f[2] + hip[2]) / 2 + .09]; m.tube([s * .08, hip[1], hip[2]], k, .062, C.dark, .05).tube(k, f, .048, C.skin, .035).box(f[0] - .035, f[0] + .035, f[1] - .06, f[1] + .1, f[2] - .03, f[2] + .02, C.white); m.tube([s * .13, .14, 1.22], [s * .17, .38, .86], .045, C.skin, .032); } return m; },
  walk(col, t) { const m = new Mesh(), w = t * 7, bob = Math.abs(Math.cos(w)) * .035, hz = .78 + bob, sh = 1.32 + bob;
    m.tube([0, 0, hz - .03], [0, .03, sh], .15, col, .2, 16); m.ball([0, .03, sh], .2, col, .5); m.ball([0, .06, sh + .3], .15, C.skin, 1.1); m.ball([0, .035, sh + .37], .165, C.dark, .8); m.box(-.17, .17, -.38, -.14, .88 + bob, 1.4 + bob, C.wood); m.box(-.12, .12, -.44, -.38, .93 + bob, 1.15 + bob, C.dark);
    for (const s of [-1, 1]) { const a = Math.sin(w) * s * .55, k = [s * .1, Math.sin(a) * .38 + .03, hz - Math.cos(a) * .38], b = a - Math.max(0, Math.cos(w) * -s) * .7, f = [s * .1, k[1] + Math.sin(b) * .38, Math.max(.05, k[2] - Math.cos(b) * .38)]; m.tube([s * .09, 0, hz], k, .085, C.jean, .07).tube(k, f, .07, C.jean, .055).box(f[0] - .06, f[0] + .06, f[1] - .07, f[1] + .15, f[2] - .05, f[2] + .04, C.white); const e = [s * .25, -Math.sin(a) * .2, sh - .27], h = [s * .23, -Math.sin(a) * .34 + .1, sh - .48]; m.tube([s * .2, .03, sh], e, .06, col, .05).tube(e, h, .045, C.skin, .04); } return m; },
};
/* ---------- renderer: one small WebGL canvas used as a sprite ---------- */
let cv, g, prog, U, dyn; const buf = {};
function init() { if (cv) return g; cv = document.createElement('canvas'); g = cv.getContext('webgl', { antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: true }); if (!g) return null;
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); for (const k in buf) delete buf[k]; }); cv.addEventListener('webglcontextrestored', () => { setup(); dispatchEvent(new Event('mapback')); }); return setup(); }
function setup() { prog = g.createProgram(); const sh = (t, s) => { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); g.attachShader(prog, o); };
  sh(g.VERTEX_SHADER, `attribute vec3 p,n;attribute vec4 c;uniform mat3 M,V;uniform float Z,flat_;varying vec3 N,K;varying float E,h;
  void main(){vec3 q=M*p;h=p.z;if(flat_>.5)q=vec3(q.xy+q.z*vec2(.35,-.3),.001);vec3 v=V*q;N=V*(M*n);K=c.rgb;E=c.a;gl_Position=vec4(v.xy*Z,-v.z*.2,1.);}`);
  sh(g.FRAGMENT_SHADER, `precision highp float;uniform float flat_,night;varying vec3 N,K;varying float E,h;
  void main(){if(flat_>.5){gl_FragColor=vec4(0.,.02,.05,1.);return;}vec3 n=normalize(N),L=normalize(vec3(-.55,.6,.75)),H=normalize(L+vec3(0.,0.,1.));float d=max(0.,dot(n,L)),f=pow(1.-max(0.,n.z),3.);
  vec3 a=mix(vec3(.36,.42,.5),vec3(.62,.68,.74),n.y*.5+.5);vec3 k=K*(a+d*vec3(.82,.76,.66))+pow(max(0.,dot(n,H)),40.)*.45+f*vec3(.14,.18,.22);k=mix(k,vec3(1.,.86,.55)*1.1,E*night);gl_FragColor=vec4(min(k,1.),1.);}`);
  g.linkProgram(prog); g.useProgram(prog); U = {}; for (const n of ['M', 'V', 'Z', 'flat_', 'night']) U[n] = g.getUniformLocation(prog, n); g.enable(g.DEPTH_TEST); dyn = g.createBuffer(); return g; }
function load(kind, col, t) { const live = kind === 'bike' || kind === 'walk', key = kind + col; if (!live && buf[key]) { g.bindBuffer(g.ARRAY_BUFFER, buf[key].b); return buf[key].n; } const m = kind === 'coach' ? make.train(hex(col), true) : make[kind](hex(col), kind === 'train' ? false : t), a = new Float32Array(m.d), b = live ? dyn : g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, a, live ? g.DYNAMIC_DRAW : g.STATIC_DRAW); if (!live) buf[key] = { b, n: a.length / 10 }; return a.length / 10; }
// heading: clockwise from screen-up on the ground plane; view: how far the camera leans from straight down
function draw(ctx, kind, col, x, y, half, { heading = 0, view = .8, bank = 0, pitch = 0, t = 0, night = 0, shadow = false, alpha = 1 }) {
  if (!init() || half < 1 || g.isContextLost()) return; const S = Math.max(16, Math.ceil(half * 1.5 / 16) * 32); if (cv.width !== S) { cv.width = cv.height = S; } g.viewport(0, 0, S, S); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
  const n = load(kind, col, t); for (const [name, size, off] of [['p', 3, 0], ['n', 3, 12], ['c', 4, 24]]) { const l = g.getAttribLocation(prog, name); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, size, g.FLOAT, false, 40, off); }
  const cb = Math.cos(bank), sb = Math.sin(bank), cp = Math.cos(pitch), sp = Math.sin(pitch), ch = Math.cos(heading), sh = Math.sin(heading), mul = (a, b) => a.map((r, i) => [0, 1, 2].map(j => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]));
  const M = mul([[ch, sh, 0], [-sh, ch, 0], [0, 0, 1]], mul([[1, 0, 0], [0, cp, -sp], [0, sp, cp]], [[cb, 0, sb], [0, 1, 0], [-sb, 0, cb]])), cv_ = Math.cos(view), sv = Math.sin(view), V = [[1, 0, 0], [0, cv_, sv], [0, -sv, cv_]], col3 = m => [m[0][0], m[1][0], m[2][0], m[0][1], m[1][1], m[2][1], m[0][2], m[1][2], m[2][2]];
  g.uniformMatrix3fv(U.M, false, col3(M)); g.uniformMatrix3fv(U.V, false, col3(V)); g.uniform1f(U.Z, half * 2 / S); g.uniform1f(U.night, night); g.uniform1f(U.flat_, shadow ? 1 : 0); g.drawArrays(g.TRIANGLES, 0, n);
  const a = ctx.globalAlpha; ctx.globalAlpha = a * alpha; ctx.drawImage(cv, x - S / 2, y - S / 2); ctx.globalAlpha = a;
}
return { draw, lost: () => !!g && g.isContextLost() };
})();
