// Engines: indicators, SuperTrend, SMC structure, Elliott Wave count, strategy backtests.
// All logic uses closed bars only. d = {t,o,h,l,c} typed arrays, tf = seconds per bar.
'use strict';
const E = {};

E.sma = (x, n) => {
  const o = new Float64Array(x.length).fill(NaN); let s = 0;
  for (let i = 0; i < x.length; i++) { s += x[i]; if (i >= n) s -= x[i - n]; if (i >= n - 1) o[i] = s / n; }
  return o;
};
E.ema = (x, n) => {
  const o = new Float64Array(x.length).fill(NaN); const k = 2 / (n + 1); let v = NaN;
  for (let i = 0; i < x.length; i++) {
    if (i === n - 1) { let s = 0; for (let j = 0; j < n; j++) s += x[j]; v = s / n; }
    else if (i >= n) v = x[i] * k + v * (1 - k);
    if (i >= n - 1) o[i] = v;
  }
  return o;
};
E.atr = (d, n = 14) => {
  const len = d.c.length, o = new Float64Array(len).fill(NaN); let v = NaN, s = 0;
  for (let i = 0; i < len; i++) {
    const tr = i === 0 ? d.h[i] - d.l[i] : Math.max(d.h[i] - d.l[i], Math.abs(d.h[i] - d.c[i - 1]), Math.abs(d.l[i] - d.c[i - 1]));
    if (i < n) { s += tr; if (i === n - 1) v = s / n; } else v = (v * (n - 1) + tr) / n;
    if (i >= n - 1) o[i] = v;
  }
  return o;
};
// SuperTrend as in Pine ta.supertrend. dir: 1 up, -1 down
E.supertrend = (d, n, f) => {
  const len = d.c.length, a = E.atr(d, n), st = new Float64Array(len).fill(NaN), dir = new Int8Array(len);
  let up = NaN, dn = NaN, tr = 1;
  for (let i = 0; i < len; i++) {
    if (isNaN(a[i])) { dir[i] = 0; continue; }
    const m = (d.h[i] + d.l[i]) / 2; let u = m - f * a[i], w = m + f * a[i];
    if (!isNaN(up) && d.c[i - 1] > up) u = Math.max(u, up);
    if (!isNaN(dn) && d.c[i - 1] < dn) w = Math.min(w, dn);
    if (!isNaN(up)) { if (tr === -1 && d.c[i] > dn) tr = 1; else if (tr === 1 && d.c[i] < up) tr = -1; }
    up = u; dn = w; dir[i] = tr; st[i] = tr === 1 ? up : dn;
  }
  return { st, dir };
};
// Aggregate to a higher timeframe and map back: value of the last COMPLETED higher bar
E.htfDir = (d, tf, mult, n, f) => {
  const H = tf * mult, b = { t: [], o: [], h: [], l: [], c: [] };
  for (let i = 0; i < d.c.length; i++) {
    const k = Math.floor(d.t[i] / H) * H, j = b.t.length - 1;
    if (j < 0 || b.t[j] !== k) { b.t.push(k); b.o.push(d.o[i]); b.h.push(d.h[i]); b.l.push(d.l[i]); b.c.push(d.c[i]); }
    else { b.h[j] = Math.max(b.h[j], d.h[i]); b.l[j] = Math.min(b.l[j], d.l[i]); b.c[j] = d.c[i]; }
  }
  const s = E.supertrend(b, n, f), out = new Int8Array(d.c.length); let j = -1;
  for (let i = 0; i < d.c.length; i++) {
    const endT = d.t[i] + tf;
    while (j + 1 < b.t.length && b.t[j + 1] + H <= endT) j++;
    out[i] = j >= 0 ? s.dir[j] : 0;
  }
  return out;
};

// ───────── SMC: swings, BOS/CHoCH, order blocks, FVG, equal highs/lows ─────────
E.smc = (d, pv, atr, obLook = 20) => {
  const n = d.c.length, { o, h, l, c } = d;
  const swings = [], breaks = [], obs = [], fvgs = [], eqs = [], sdir = new Int8Array(n);
  let ph = null, pl = null, dirState = 0, lastH = null, lastL = null;
  for (let i = 2; i < n; i++) {
    const A = atr[i];
    const j = i - pv;
    if (j >= pv) {
      let isH = true, isL = true;
      for (let k = j - pv; k <= j + pv; k++) {
        if (k === j) continue;
        if (k < j ? h[k] >= h[j] : h[k] > h[j]) isH = false;
        if (k < j ? l[k] <= l[j] : l[k] < l[j]) isL = false;
      }
      if (isH) {
        const s = { i: j, p: h[j], type: 'H', conf: i };
        if (lastH && !isNaN(A) && Math.abs(lastH.p - s.p) < 0.1 * A) eqs.push({ i1: lastH.i, i2: j, p: Math.max(lastH.p, s.p), type: 'EQH', conf: i });
        s.lab = lastH ? (s.p > lastH.p ? 'HH' : 'LH') : 'H';
        swings.push(s); lastH = s; ph = { ...s, broken: false };
      }
      if (isL) {
        const s = { i: j, p: l[j], type: 'L', conf: i };
        if (lastL && !isNaN(A) && Math.abs(lastL.p - s.p) < 0.1 * A) eqs.push({ i1: lastL.i, i2: j, p: Math.min(lastL.p, s.p), type: 'EQL', conf: i });
        s.lab = lastL ? (s.p > lastL.p ? 'HL' : 'LL') : 'L';
        swings.push(s); lastL = s; pl = { ...s, broken: false };
      }
    }
    if (ph && !ph.broken && c[i] > ph.p) {
      ph.broken = true;
      breaks.push({ i0: ph.i, i, p: ph.p, dir: 1, tag: dirState === -1 ? 'CHoCH' : 'BOS' }); dirState = 1;
      for (let k = 1; k <= obLook && i - k >= 0; k++) if (c[i - k] < o[i - k]) { obs.push({ i0: i - k, top: h[i - k], bot: l[i - k], dir: 1, born: i, end: null }); break; }
    }
    if (pl && !pl.broken && c[i] < pl.p) {
      pl.broken = true;
      breaks.push({ i0: pl.i, i, p: pl.p, dir: -1, tag: dirState === 1 ? 'CHoCH' : 'BOS' }); dirState = -1;
      for (let k = 1; k <= obLook && i - k >= 0; k++) if (c[i - k] > o[i - k]) { obs.push({ i0: i - k, top: h[i - k], bot: l[i - k], dir: -1, born: i, end: null }); break; }
    }
    if (!isNaN(A)) {
      if (l[i] > h[i - 2] && l[i] - h[i - 2] >= 0.15 * A) fvgs.push({ i0: i - 2, top: l[i], bot: h[i - 2], dir: 1, born: i, end: null });
      if (h[i] < l[i - 2] && l[i - 2] - h[i] >= 0.15 * A) fvgs.push({ i0: i - 2, top: l[i - 2], bot: h[i], dir: -1, born: i, end: null });
    }
    for (const z of obs) if (z.end === null && z.born < i && (z.dir === 1 ? c[i] < z.bot : c[i] > z.top)) z.end = i;
    for (const z of fvgs) if (z.end === null && z.born < i && (z.dir === 1 ? l[i] <= z.bot : h[i] >= z.top)) z.end = i;
    sdir[i] = dirState;
  }
  for (const q of eqs) { // liquidity taken when price trades through it
    q.end = null;
    for (let i = q.conf + 1; i < n; i++) if (q.type === 'EQH' ? h[i] > q.p : l[i] < q.p) { q.end = i; break; }
  }
  const sh = swings.filter(s => s.type === 'H').pop(), sl = swings.filter(s => s.type === 'L').pop();
  const pd = sh && sl ? { hi: sh.p, lo: sl.p, mid: (sh.p + sl.p) / 2, i0: Math.min(sh.i, sl.i) } : null;
  // nearest untaken swing high above / low below the last close = buy-side / sell-side liquidity
  const px = c[n - 1]; let bsl = null, ssl = null;
  for (let k = swings.length - 1; k >= 0 && (!bsl || !ssl); k--) {
    const s = swings[k]; let taken = false;
    for (let i = s.conf; i < n && !taken; i++) taken = s.type === 'H' ? h[i] > s.p : l[i] < s.p;
    if (taken) continue;
    if (s.type === 'H' && !bsl && s.p > px) bsl = s;
    if (s.type === 'L' && !ssl && s.p < px) ssl = s;
  }
  return { swings, breaks, obs, fvgs, eqs, sdir, pd, dir: dirState, bsl, ssl };
};

// ───────── Elliott Wave: ATR zigzag + best rule-valid 5-wave impulse + ABC ─────────
E.zigzag = (d, atr, mult) => {
  const n = d.c.length, piv = []; let dir = 1, ei = 0, ep = d.h[0];
  for (let i = 1; i < n; i++) {
    const th = (isNaN(atr[i]) ? (d.h[i] - d.l[i]) : atr[i]) * mult;
    if (dir === 1) {
      if (d.h[i] > ep) { ep = d.h[i]; ei = i; }
      else if (d.l[i] < ep - th) { piv.push({ i: ei, p: ep, t: 'H' }); dir = -1; ep = d.l[i]; ei = i; }
    } else {
      if (d.l[i] < ep) { ep = d.l[i]; ei = i; }
      else if (d.h[i] > ep + th) { piv.push({ i: ei, p: ep, t: 'L' }); dir = 1; ep = d.h[i]; ei = i; }
    }
  }
  piv.push({ i: ei, p: ep, t: dir === 1 ? 'H' : 'L', tentative: true });
  return piv;
};
E.elliott = (piv) => {
  const lg = (r, ideal) => Math.abs(Math.log(r / ideal));
  const best = (r, ideals) => Math.min(...ideals.map(x => lg(r, x)));
  let pick = null;
  for (let s = Math.max(0, piv.length - 22); s + 5 < piv.length; s++) {
    const P = piv.slice(s, s + 6).map(x => x.p), up = piv[s].t === 'L', g = up ? 1 : -1;
    const w = [1, 2, 3, 4, 5].map(k => g * (P[k] - P[k - 1]) * (k % 2 ? 1 : -1));
    if (w.some(x => x <= 0)) continue;
    if (g * (P[2] - P[0]) <= 0) continue;               // wave 2 beyond start of wave 1
    if (g * (P[4] - P[1]) <= 0) continue;               // wave 4 overlaps wave 1
    if (w[2] < w[0] && w[2] < w[4]) continue;           // wave 3 shortest
    if (g * (P[5] - P[3]) <= 0) continue;               // truncated 5th: skip
    const score = best(w[1] / w[0], [0.5, 0.618]) + best(w[2] / w[0], [1.618, 2.618, 1]) + best(w[3] / w[2], [0.382, 0.236, 0.5]) + best(w[4] / w[0], [1, 0.618, 1.618]);
    const rec = (piv.length - 1 - (s + 5)) * 0.12;
    if (!pick || score + rec < pick.total) pick = { s, up, score, total: score + rec };
  }
  if (!pick || pick.score > 3.2) return { found: false, piv };
  const pts = piv.slice(pick.s, pick.s + 6), after = piv.slice(pick.s + 6, pick.s + 9);
  const labels = pts.map((x, k) => ({ ...x, lab: String(k) })).concat(after.map((x, k) => ({ ...x, lab: 'ABC'[k] })));
  const g = pick.up ? 1 : -1, P0 = pts[0].p, P5 = pts[5].p, span = P5 - P0, targets = [];
  let phase;
  if (after.length === 0) {
    phase = pts[5].tentative ? 'คลื่น 5 กำลังวิ่ง (ยังไม่ยืนยันจุดจบ)' : 'คลื่น 5 จบแล้ว รอการปรับฐาน ABC';
    for (const r of [0.382, 0.5, 0.618]) targets.push({ p: P5 - span * r, text: `ABC ${r}` });
  } else if (after.length === 1) {
    phase = after[0].tentative ? 'กำลังลงคลื่น A' : 'คลื่น A จบ รอคลื่น B';
    const A = after[0].p - P5;
    for (const r of [0.5, 0.618]) targets.push({ p: after[0].p - A * r, text: `B ${r}` });
  } else if (after.length === 2) {
    phase = after[1].tentative ? 'กำลังเด้งคลื่น B' : 'คลื่น B จบ รอคลื่น C';
    const A = after[0].p - P5;
    for (const r of [1, 1.618]) targets.push({ p: after[1].p + A * r, text: `C = ${r}×A` });
  } else {
    phase = after[2].tentative ? 'กำลังวิ่งคลื่น C' : 'ABC ครบ อาจเริ่มรอบใหม่ทิศเดิม';
    const A = after[0].p - P5;
    if (after[2].tentative) for (const r of [1, 1.618]) targets.push({ p: after[1].p + A * r, text: `C = ${r}×A` });
  }
  return { found: true, up: pick.up, score: pick.score, labels, phase, targets, piv, dirText: g === 1 ? 'Impulse ขาขึ้น' : 'Impulse ขาลง' };
};

// ───────── Backtests ─────────
// trade: {d, i0, e, sl, i1, x, r, tag}
E.stats = (trades, t) => {
  const done = trades.filter(x => x.i1 != null);
  let sum = 0, peak = 0, dd = 0, gw = 0, gl = 0, w = 0; const eq = [], yr = {};
  for (const x of done) {
    sum += x.r; peak = Math.max(peak, sum); dd = Math.max(dd, peak - sum); eq.push(sum);
    if (x.r > 0) { w++; gw += x.r; } else gl -= x.r;
    const y = new Date(t[x.i0] * 1000).getUTCFullYear(); yr[y] = (yr[y] || 0) + x.r;
  }
  return { n: done.length, win: done.length ? w / done.length : 0, avg: done.length ? sum / done.length : 0, sum, dd, pf: gl > 0 ? gw / gl : (gw > 0 ? Infinity : 0), eq, yr, open: trades.find(x => x.i1 == null) || null };
};
const closeR = (x, px, i, cost) => { x.i1 = i; x.x = px; x.r = x.d * (px - x.e) / x.risk - cost / x.risk; };

// 1) SuperTrend flip + EMA200 + higher-TF SuperTrend, hold until opposite flip
E.btST = (d, ind, P) => {
  const { st, dir } = ind.st, n = d.c.length, T = [];
  let pos = null;
  for (let i = 1; i < n; i++) {
    if (pos && i > pos.i0) {
      if (pos.d === 1 ? d.l[i] <= pos.sl : d.h[i] >= pos.sl) { closeR(pos, pos.d === 1 ? Math.min(pos.sl, d.o[i]) : Math.max(pos.sl, d.o[i]), i, P.spread); pos = null; }
      else if (dir[i] !== pos.d) { closeR(pos, d.c[i], i, P.spread); pos = null; }
    }
    if (dir[i] !== dir[i - 1] && dir[i - 1] !== 0 && !isNaN(ind.atr[i])) {
      const g = dir[i];
      const ok = (!P.useEma || g * (d.c[i] - ind.ema200[i]) > 0) && (!P.useHtf || ind.htf[i] === g);
      if (ok && !pos) {
        const sl = st[i] - g * 0.1 * ind.atr[i], risk = g * (d.c[i] - sl);
        if (risk > 0) { pos = { d: g, i0: i, e: d.c[i], sl, risk, tag: 'ST' }; T.push(pos); }
      }
    }
  }
  return T;
};
// 2) MA Envelope reversion with SMA200 trend filter, TP at the opposite outer band
E.btENV = (d, ind, P) => {
  const n = d.c.length, m = ind.envMid, k = P.envPct / 100, T = [];
  let pos = null, exHi = NaN, exLo = NaN;
  for (let i = 1; i < n; i++) {
    if (isNaN(m[i - 1])) continue;
    const up = m[i] * (1 + k), dn = m[i] * (1 - k), up1 = m[i - 1] * (1 + k), dn1 = m[i - 1] * (1 - k);
    if (pos && i > pos.i0) {
      const tp = pos.d === 1 ? up : dn;
      if (pos.d === 1 ? d.l[i] <= pos.sl : d.h[i] >= pos.sl) { closeR(pos, pos.sl, i, P.spread); pos = null; }
      else if (pos.d === 1 ? d.h[i] >= tp : d.l[i] <= tp) { closeR(pos, tp, i, P.spread); pos = null; }
    }
    const sellX = d.c[i - 1] > up1 && d.c[i] < up, buyX = d.c[i - 1] < dn1 && d.c[i] > dn;
    const slS = Math.max(isNaN(exHi) ? d.h[i] : exHi, d.h[i]) + 0.2 * ind.atr[i];
    const slB = Math.min(isNaN(exLo) ? d.l[i] : exLo, d.l[i]) - 0.2 * ind.atr[i];
    if (sellX) exHi = NaN; if (buyX) exLo = NaN;
    if (d.c[i] > up) exHi = isNaN(exHi) ? d.h[i] : Math.max(exHi, d.h[i]);
    if (d.c[i] < dn) exLo = isNaN(exLo) ? d.l[i] : Math.min(exLo, d.l[i]);
    if (!pos && (buyX || sellX) && !isNaN(ind.atr[i])) {
      const g = buyX ? 1 : -1;
      if (P.envTrend && !(g * (d.c[i] - ind.sma200[i]) > 0)) continue;
      const sl = g === 1 ? slB : slS, risk = g * (d.c[i] - sl);
      if (risk > 0) { pos = { d: g, i0: i, e: d.c[i], sl, risk, tag: 'ENV' }; T.push(pos); }
    }
  }
  return T;
};
// 3) SMC: limit at the nearest order block in the trend direction, SL beyond the block, hold until SuperTrend flips
E.btSMC = (d, ind, smc, P) => {
  const n = d.c.length, { dir } = ind.st, T = [];
  let pos = null, pend = null;
  const active = (z, i) => z.born <= i && (z.end === null || z.end > i);
  for (let i = 1; i < n; i++) {
    if (pos && i > pos.i0) {
      if (pos.d === 1 ? d.l[i] <= pos.sl : d.h[i] >= pos.sl) { closeR(pos, pos.d === 1 ? Math.min(pos.sl, d.o[i]) : Math.max(pos.sl, d.o[i]), i, P.spread); pos = null; }
      else if (dir[i] !== pos.d) { closeR(pos, d.c[i], i, P.spread); pos = null; }
    }
    if (!pos && pend && i > pend.b0) {
      if (pend.d === 1 ? d.l[i] <= pend.L : d.h[i] >= pend.L) {
        const e = pend.d === 1 ? Math.min(pend.L, d.o[i]) : Math.max(pend.L, d.o[i]), risk = pend.d * (e - pend.sl);
        if (risk > 0) {
          pos = { d: pend.d, i0: i, e, sl: pend.sl, risk, tag: 'SMC' }; T.push(pos);
          if (pend.d === 1 ? d.l[i] <= pend.sl : d.h[i] >= pend.sl) { closeR(pos, pend.sl, i, P.spread); pos = null; }
        }
        pend = null;
      }
    }
    if (isNaN(ind.atr[i])) continue;
    const g = dir[i], trend = (!P.useEma || g * (d.c[i] - ind.ema200[i]) > 0) && (!P.useHtf || ind.htf[i] === g) ? g : 0;
    if (pend && (trend !== pend.d || i - pend.b0 >= 32 || !active(pend.z, i))) pend = null;
    if (!pos && !pend && trend !== 0) {
      let z = null;
      for (const ob of smc.obs) {
        if (ob.dir !== trend || !active(ob, i)) continue;
        const L = trend === 1 ? ob.top : ob.bot;
        if (trend === 1 ? L < d.c[i] : L > d.c[i]) if (!z || (trend === 1 ? L > z.L : L < z.L)) z = { L, ob };
      }
      if (z) {
        const sl = (trend === 1 ? z.ob.bot : z.ob.top) - trend * P.obBuf * ind.atr[i];
        if (trend * (z.L - sl) > 0) pend = { d: trend, L: z.L, sl, b0: i, z: z.ob };
      }
    }
  }
  return { trades: T, pending: pend };
};

// 4) SMC + Fibo OTE: after a BOS/CHoCH, limit at the 0.618 retracement of the impulse leg,
//    SL beyond the leg's start, TP at the -0.27 extension. One trade per leg.
E.btOTE = (d, ind, smc, P) => {
  const n = d.c.length, T = [], brk = new Map();
  for (const b of smc.breaks) brk.set(b.i, b);
  let pos = null, leg = null, pend = null;
  for (let i = 1; i < n; i++) {
    const A = ind.atr[i];
    if (pos && i > pos.i0) {
      if (pos.d === 1 ? d.l[i] <= pos.sl : d.h[i] >= pos.sl) { closeR(pos, pos.d === 1 ? Math.min(pos.sl, d.o[i]) : Math.max(pos.sl, d.o[i]), i, P.spread); pos = null; }
      else if (pos.d === 1 ? d.h[i] >= pos.tp : d.l[i] <= pos.tp) { closeR(pos, pos.tp, i, P.spread); pos = null; }
    }
    if (!pos && pend && i > pend.b0) {
      if (pend.d === 1 ? d.l[i] <= pend.L : d.h[i] >= pend.L) {
        const e = pend.d === 1 ? Math.min(pend.L, d.o[i]) : Math.max(pend.L, d.o[i]), risk = pend.d * (e - pend.sl);
        if (risk > 0) {
          pos = { d: pend.d, i0: i, e, sl: pend.sl, tp: pend.tp, risk, tag: 'OTE' }; T.push(pos); leg = null;
          if (pend.d === 1 ? d.l[i] <= pend.sl : d.h[i] >= pend.sl) { closeR(pos, pend.sl, i, P.spread); pos = null; }
        }
      }
    }
    pend = null;
    const b = brk.get(i);
    if (b) {   // new impulse leg: start = extreme between the broken swing and now, end = current extreme
      let ext = b.dir === -1 ? -Infinity : Infinity, extI = b.i0;
      for (let k = b.i0; k <= i; k++) if (b.dir === -1 ? d.h[k] > ext : d.l[k] < ext) { ext = b.dir === -1 ? d.h[k] : d.l[k]; extI = k; }
      let far = b.dir === -1 ? Infinity : -Infinity, farI = extI;
      for (let k = extI; k <= i; k++) if (b.dir === -1 ? d.l[k] < far : d.h[k] > far) { far = b.dir === -1 ? d.l[k] : d.h[k]; farI = k; }
      leg = { d: b.dir, ext, extI, far, farI, used: false };
    } else if (leg) {
      if (leg.d === -1 ? d.l[i] < leg.far : d.h[i] > leg.far) { leg.far = leg.d === -1 ? d.l[i] : d.h[i]; leg.farI = i; }
      if (leg.d === -1 ? d.h[i] > leg.ext : d.l[i] < leg.ext) leg = null;   // leg start taken out: invalid
    }
    if (!pos && leg && !isNaN(A) && Math.abs(leg.ext - leg.far) >= 1.5 * A) {
      const rng = leg.ext - leg.far, L = leg.far + 0.618 * rng;
      if (leg.d === -1 ? d.c[i] < L : d.c[i] > L)
        pend = { d: leg.d, L, sl: leg.ext - leg.d * 0.1 * A, tp: leg.far - 0.27 * rng, b0: i };
    }
  }
  return { trades: T, pending: pend, leg };
};
