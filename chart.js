// Minimal canvas candlestick chart with overlays, pan / zoom / pinch and crosshair.
'use strict';
class Chart {
  constructor(el, opt) {
    this.el = el; this.opt = opt;
    this.cv = document.createElement('canvas'); el.appendChild(this.cv);
    this.ctx = this.cv.getContext('2d');
    this.d = null; this.layers = {}; this.barW = 7; this.right = 0; this.hover = null; this.future = 14;
    this.ptrs = new Map();
    const ro = new ResizeObserver(() => this.resize()); ro.observe(el); this.ro = ro;
    this.cv.addEventListener('pointerdown', e => this.down(e));
    this.cv.addEventListener('pointermove', e => this.move(e));
    for (const ev of ['pointerup', 'pointercancel']) this.cv.addEventListener(ev, e => this.up(e));
    this.cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { this.hover = null; this.draw(); } });
    this.cv.addEventListener('wheel', e => { e.preventDefault(); this.zoom(e.deltaY > 0 ? 0.88 : 1.14, e.offsetX); }, { passive: false });
    this.cv.addEventListener('dblclick', () => this.reset());
  }
  setData(d) { this.d = d; this.reset(); }
  // live update: keep the view; follow the last bar if the user is looking at it
  update(d, newBar) { const atEnd = this.d && this.right >= this.d.c.length - 1; this.d = d; if (newBar && atEnd) this.right += 1; this.draw(); }
  pick(x, y) {
    const L = this.layers, n = this.d.c.length; this.ctx.font = '10px Inter, system-ui, sans-serif';
    for (const t of L.labels || []) { if (!t.info) continue; const tx = this.x(t.i), ty = this.y(t.p) + (t.dy || 0), w = this.ctx.measureText(t.text).width / 2 + 6; if (Math.abs(x - tx) <= w && Math.abs(y - ty) <= 10) return t.info; }
    for (const h of L.hlines || []) { if (!h.info) continue; const x0 = this.x(h.i0), x1 = this.x(h.i1 ?? (n - 1 + this.future)); if (x >= x0 - 4 && x <= x1 + 4 && Math.abs(y - this.y(h.p)) <= 6) return h.info; }
    for (let k = (L.boxes || []).length - 1; k >= 0; k--) { const b = L.boxes[k]; if (!b.info) continue; if (x >= this.x(b.i0) - this.barW / 2 && x <= this.x(b.i1) + this.barW / 2 && y >= this.y(b.top) && y <= this.y(b.bot)) return b.info; }
    return null;
  }
  setLayers(l) { this.layers = l; this.draw(); }
  reset() { if (!this.d) return; this.barW = Math.max(3, Math.min(8, (this.W || 800) / 130)); this.right = this.d.c.length - 1 + 6; this.draw(); }
  resize() { const r = this.el.getBoundingClientRect(), p = devicePixelRatio || 1; this.W = r.width; this.Hh = r.height; this.cv.width = r.width * p; this.cv.height = r.height * p; this.cv.style.width = r.width + 'px'; this.cv.style.height = r.height + 'px'; this.ctx.setTransform(p, 0, 0, p, 0, 0); this.draw(); }
  get plotW() { return this.W - 74; }
  get plotH() { return this.Hh - 24; }
  x(i) { return this.plotW - (this.right - i) * this.barW - this.barW / 2; }
  idx(x) { return this.right - (this.plotW - x - this.barW / 2) / this.barW; }
  y(p) { return 8 + (this.hi - p) / (this.hi - this.lo) * (this.plotH - 16); }
  price(y) { return this.hi - (y - 8) / (this.plotH - 16) * (this.hi - this.lo); }
  clampRight() { const n = this.d.c.length; this.right = Math.min(Math.max(this.right, 20), n - 1 + this.future + 20); }
  zoom(f, cx) {
    if (!this.d) return; const i = this.idx(cx);
    this.barW = Math.min(Math.max(this.barW * f, 1.2), 40);
    this.right = i + (this.plotW - cx - this.barW / 2) / this.barW; this.clampRight(); this.draw();
  }
  down(e) { this.cv.setPointerCapture(e.pointerId); this.ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY }); this.drag = { x: e.offsetX, right: this.right, moved: false }; if (this.ptrs.size === 2) this.pinch = this.pinchDist(); }
  pinchDist() { const [a, b] = [...this.ptrs.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, w: this.barW }; }
  move(e) {
    const pt = this.ptrs.get(e.pointerId);
    if (pt) { pt.x = e.offsetX; pt.y = e.offsetY; }
    if (this.ptrs.size === 2 && this.pinch) {
      const p = this.pinchDist(), f = p.d / this.pinch.d, i = this.idx(this.pinch.cx);
      this.barW = Math.min(Math.max(this.pinch.w * f, 1.2), 40); this.right = i + (this.plotW - this.pinch.cx - this.barW / 2) / this.barW; this.clampRight(); this.draw(); return;
    }
    if (pt && this.drag) {
      const dx = e.offsetX - this.drag.x; if (Math.abs(dx) > 3) { this.drag.moved = true; this.opt.onPick?.(null); }
      this.right = this.drag.right - dx / this.barW; this.clampRight();
    }
    this.hover = { x: e.offsetX, y: e.offsetY }; this.draw();
  }
  up(e) { if (this.drag && !this.drag.moved && this.ptrs.size === 1 && e.type === 'pointerup') this.opt.onPick?.(this.pick(e.offsetX, e.offsetY), e.offsetX, e.offsetY); this.ptrs.delete(e.pointerId); if (this.ptrs.size < 2) this.pinch = null; if (!this.ptrs.size) this.drag = null; }
  css(v) { return resolveColor(v, 1, this.el); }
  draw() {
    const d = this.d, c = this.ctx; if (!d || !this.W) return;
    const n = d.c.length, W = this.W, PW = this.plotW, PH = this.plotH;
    const i0 = Math.max(0, Math.floor(this.idx(0))), i1 = Math.min(n - 1, Math.ceil(this.idx(PW)));
    let hi = -Infinity, lo = Infinity;
    for (let i = i0; i <= i1; i++) { if (d.h[i] > hi) hi = d.h[i]; if (d.l[i] < lo) lo = d.l[i]; }
    if (!isFinite(hi)) { hi = d.h[n - 1]; lo = d.l[n - 1]; }
    const pad = (hi - lo) * 0.06 || 1; this.hi = hi + pad; this.lo = lo - pad;
    const ink = this.css('--ink'), mute = this.css('--mute'), grid = this.css('--grid'), upC = this.css('--up'), dnC = this.css('--dn'), bg = this.css('--panel');
    c.clearRect(0, 0, W, this.Hh); c.fillStyle = bg; c.fillRect(0, 0, W, this.Hh);
    c.font = '11px Inter, system-ui, sans-serif'; c.textBaseline = 'middle';
    // grid + price axis
    const step = niceStep((this.hi - this.lo) / 8), dg = this.opt.digits();
    c.strokeStyle = grid; c.lineWidth = 1; c.fillStyle = mute; c.textAlign = 'left';
    for (let p = Math.ceil(this.lo / step) * step; p < this.hi; p += step) { const y = Math.round(this.y(p)) + 0.5; c.beginPath(); c.moveTo(0, y); c.lineTo(PW, y); c.stroke(); c.fillText(p.toFixed(dg), PW + 6, y); }
    // time axis
    // grid at round clock times (Bangkok, UTC+7): pick the smallest step that leaves ~90px between labels
    c.textAlign = 'center';
    const bar = n > 1 ? Math.max(60, Math.min(...[1, 2, 3].map(k => d.t[n - k] - d.t[n - k - 1] || 1e9))) : 3600, TZ = 7 * 3600;
    const tsteps = [900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800, 1209600, 2592000, 7776000, 31536000];
    const tstep = tsteps.find(s => s / bar * this.barW >= 90) || tsteps[tsteps.length - 1];
    let prev = null, lastX = -1e9;
    for (let i = Math.max(1, i0); i <= i1; i++) {
      const k = Math.floor((d.t[i] + TZ) / tstep); if (prev === null) { prev = Math.floor((d.t[i - 1] + TZ) / tstep); }
      if (k !== prev) {
        const x = this.x(i);
        if (x - lastX >= 70) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, PH); c.stroke(); c.fillText(this.opt.fmtTime(d.t[i], tstep >= 86400 || (d.t[i] + TZ) % 86400 < bar), x, PH + 12); lastX = x; }
      }
      prev = k;
    }
    c.save(); c.beginPath(); c.rect(0, 0, PW, PH); c.clip();
    const L = this.layers, tags = [];
    // boxes behind candles
    for (const b of L.boxes || []) {
      if (b.i1 < i0 || b.i0 > i1 + this.future) continue;
      const x0 = this.x(b.i0) - this.barW / 2, x1 = this.x(b.i1) + this.barW / 2, y0 = this.y(b.top), y1 = this.y(b.bot);
      c.fillStyle = b.fill; c.fillRect(x0, y0, x1 - x0, y1 - y0);
      if (b.stroke) { c.strokeStyle = b.stroke; c.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0, y1 - y0); }
      if (b.text && x1 - x0 > 40) tags.push({ x: Math.min(x1, PW) - 4, y: (y0 + y1) / 2, text: b.text, color: b.textColor || ink, align: 'right' });
    }
    // series lines
    for (const s of L.lines || []) {
      c.lineWidth = s.width || 1.5; c.setLineDash(s.dash || []); let started = false, lastCol = null;
      for (let i = Math.max(i0 - 1, 0); i <= i1; i++) {
        const v = s.vals[i]; const col = s.colorAt ? s.colorAt(i) : s.color;
        if (isNaN(v) || col !== lastCol) { if (started) c.stroke(); started = false; }
        if (isNaN(v)) { lastCol = null; continue; }
        if (!started) { c.beginPath(); c.strokeStyle = col; c.moveTo(this.x(i), this.y(v)); started = true; lastCol = col; }
        else c.lineTo(this.x(i), this.y(v));
      }
      if (started) c.stroke(); c.setLineDash([]);
    }
    const bw = Math.max(1, this.barW * 0.7);
    // volume (bottom 14%)
    if (L.vol && d.v) {
      let vm = 0; for (let i = i0; i <= i1; i++) vm = Math.max(vm, d.v[i]);
      const vu = resolveColor('--up', 0.35), vd = 'rgba(232,37,26,0.35)';
      if (vm > 0) for (let i = i0; i <= i1; i++) { const hh = d.v[i] / vm * PH * 0.14; c.fillStyle = d.c[i] >= d.o[i] ? vu : vd; c.fillRect(this.x(i) - bw / 2, PH - hh, bw, hh); }
    }
    // candles
    for (let i = i0; i <= i1; i++) {
      const up = d.c[i] >= d.o[i], x = this.x(i); c.strokeStyle = c.fillStyle = up ? upC : dnC;
      c.beginPath(); c.moveTo(Math.round(x) + 0.5, this.y(d.h[i])); c.lineTo(Math.round(x) + 0.5, this.y(d.l[i])); c.lineWidth = 1; c.stroke();
      const yo = this.y(d.o[i]), yc = this.y(d.c[i]); c.fillRect(x - bw / 2, Math.min(yo, yc), bw, Math.max(1, Math.abs(yc - yo)));
    }
    // polylines (zigzag / waves)
    for (const pl of L.polys || []) {
      c.strokeStyle = pl.color; c.lineWidth = pl.width || 1.5; c.setLineDash(pl.dash || []); c.beginPath();
      pl.pts.forEach(([i, p], k) => k ? c.lineTo(this.x(i), this.y(p)) : c.moveTo(this.x(i), this.y(p))); c.stroke(); c.setLineDash([]);
    }
    // horizontal segments
    for (const h of L.hlines || []) {
      const x0 = this.x(h.i0), x1 = this.x(h.i1 ?? (n - 1 + this.future)), y = Math.round(this.y(h.p)) + 0.5;
      c.strokeStyle = h.color; c.lineWidth = h.width || 1.2; c.setLineDash(h.dash || []); c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke(); c.setLineDash([]);
      if (h.text) tags.push({ x: h.align === 'left' ? x0 + 3 : Math.min(x1, PW) - 3, y: y - 7, text: h.text, color: h.color, align: h.align || 'right' });
    }
    // text labels
    for (const t of L.labels || []) {
      if (t.i < i0 - 5 || t.i > i1 + this.future) continue;
      const x = this.x(t.i), y = this.y(t.p) + (t.dy || 0); c.font = (t.bold ? '600 ' : '') + (t.size || 10) + 'px Inter, system-ui, sans-serif'; c.textAlign = 'center';
      if (t.bg) { const w = c.measureText(t.text).width + 8; c.fillStyle = t.bg; roundRect(c, x - w / 2, y - 8, w, 16, 3); c.fill(); c.fillStyle = t.fg || '#fff'; }
      else c.fillStyle = t.color || ink;
      c.fillText(t.text, x, y);
    }
    // zone / level names: spread them apart vertically so they never overlap
    c.font = '10px Inter, system-ui, sans-serif';
    const groups = new Map();
    for (const t of tags) { if (t.y < -6 || t.y > PH + 6) continue; const k = t.align + Math.round(t.x / 60); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
    for (const g of groups.values()) {
      g.sort((a, b) => a.y - b.y);
      for (let k = 1; k < g.length; k++) if (g[k].y < g[k - 1].y + 12) g[k].y = g[k - 1].y + 12;
      const over = g.length ? g[g.length - 1].y - (PH - 6) : 0;
      if (over > 0) for (let k = g.length - 1; k >= 0; k--) { g[k].y -= over; if (k && g[k - 1].y > g[k].y - 12) g[k - 1].y = g[k].y - 12; }
      for (const t of g) {
        const w = c.measureText(t.text).width, x = t.align === 'right' ? t.x - w : t.x;
        c.fillStyle = resolveColor('--panel', 0.78); c.fillRect(x - 2, t.y - 6, w + 4, 12);
        c.fillStyle = t.color; c.textAlign = t.align; c.fillText(t.text, t.x, t.y);
      }
    }
    c.restore();
    // last price tag
    const last = d.c[n - 1], yl = this.y(last);
    c.setLineDash([2, 3]); c.strokeStyle = mute; c.beginPath(); c.moveTo(0, yl); c.lineTo(PW, yl); c.stroke(); c.setLineDash([]);
    c.fillStyle = d.c[n - 1] >= d.o[n - 1] ? upC : dnC; c.fillRect(PW, yl - 9, 74, 18); c.fillStyle = '#fff'; c.textAlign = 'left'; c.fillText(last.toFixed(dg), PW + 6, yl);
    // tags on the axis for key horizontal levels
    for (const h of (L.hlines || []).filter(h => h.tag)) { const y = this.y(h.p); if (y < 0 || y > PH) continue; c.fillStyle = h.color; c.fillRect(PW, y - 8, 74, 16); c.fillStyle = '#fff'; c.fillText(h.p.toFixed(dg), PW + 6, y); }
    // crosshair + legend
    if (this.hover && this.hover.x < PW && this.hover.y < PH) {
      const i = Math.round(this.idx(this.hover.x)); c.strokeStyle = mute; c.setLineDash([3, 3]);
      c.beginPath(); c.moveTo(this.hover.x, 0); c.lineTo(this.hover.x, PH); c.moveTo(0, this.hover.y); c.lineTo(PW, this.hover.y); c.stroke(); c.setLineDash([]);
      c.fillStyle = ink; c.fillRect(PW, this.hover.y - 9, 74, 18); c.fillStyle = bg; c.fillText(this.price(this.hover.y).toFixed(dg), PW + 6, this.hover.y);
      if (i >= 0 && i < n) this.opt.onHover?.(i); else this.opt.onHover?.(n - 1);
    } else this.opt.onHover?.(n - 1);
  }
}
function niceStep(r) { const p = Math.pow(10, Math.floor(Math.log10(r))), m = r / p; return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p; }
function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
// Resolve a CSS custom property (which may use light-dark()) to an rgba() string canvas understands
let _probe = null;
function resolveColor(v, alpha = 1, host = document.body) {
  if (!_probe) { _probe = document.createElement('span'); _probe.style.display = 'none'; document.body.appendChild(_probe); }
  _probe.style.color = v.startsWith('--') ? `var(${v})` : v;
  const m = getComputedStyle(_probe).color.match(/[\d.]+/g) || [0, 0, 0];
  const a = (m[3] != null ? +m[3] : 1) * alpha;
  return `rgba(${m[0]},${m[1]},${m[2]},${a})`;
}
