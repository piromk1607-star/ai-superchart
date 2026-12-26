// UI glue: data loading, overlays, side panels, backtests, AI panel.
{
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TFS = [['1m', 'M1', 60], ['5m', 'M5', 300], ['15m', 'M15', 900], ['1h', 'H1', 3600], ['4h', 'H4', 14400], ['1d', 'D1', 86400]];
const LIVE = { PAXG_LIVE: ['PAXGUSDT', 'ทองคำ Live (PAXGUSDT)', 0.5], BTC_LIVE: ['BTCUSDT', 'Bitcoin Live (BTCUSDT)', 5], ETH_LIVE: ['ETHUSDT', 'Ethereum Live (ETHUSDT)', 0.5] };
const SPREAD = { XAUUSD: 0.3, EURUSD: 0.00012, GBPUSD: 0.00015, USDJPY: 0.015, BTCUSD: 20, NAS100: 1.5, US500: 0.5, OIL: 0.03, CSV: 0 };
const NAMES = { XAUUSD: 'ทองคำ XAUUSD', EURUSD: 'EURUSD', GBPUSD: 'GBPUSD', USDJPY: 'USDJPY', BTCUSD: 'Bitcoin', NAS100: 'Nasdaq 100', US500: 'S&P 500', OIL: 'น้ำมันดิบ' };
const STRATS = [
  ['ST', 'SuperTrend + EMA200 + TF ใหญ่ (ถือจนกลับ)'],
  ['SMC', 'SMC: Limit ที่ Order Block ตามเทรนด์'],
  ['ENV', 'MA Envelope สวนกลับ + กรอง SMA200'],
  ['OTE', 'SMC: Fibo OTE Limit (0.618, TP −0.27)'],
];
const LAYERS = [['st', 'SuperTrend'], ['ema', 'EMA 200'], ['sma', 'SMA 20/55'], ['env', 'Envelope'], ['swing', 'HH / HL / LH / LL'], ['bos', 'BOS / CHoCH'], ['ob', 'Order Block'], ['fvg', 'FVG'], ['liq', 'Liquidity'], ['fib', 'Fibo OTE'], ['pd', 'Premium / Discount'], ['ew', 'Elliott Wave'], ['trades', 'ไม้ย้อนหลัง'], ['vol', 'Volume']];
const PRESETS = [
  ['พื้นฐาน', ['st', 'ema', 'bos', 'ob', 'trades', 'vol']],
  ['SMC', ['swing', 'bos', 'ob', 'fvg', 'liq', 'fib', 'trades', 'vol']],
  ['Elliott', ['ema', 'ew', 'trades', 'vol']],
  ['ทั้งหมด', LAYERS.map(x => x[0])],
];
const DEF = { stLen: 10, stMult: 3, useEma: true, useHtf: true, pv: 5, obBuf: 1, zz: 3, env: 0, envTrend: true };

let S = { sym: 'XAUUSD', tf: '1h', strat: 'ST', layers: { st: true, ema: true, sma: false, env: false, swing: true, fib: true, vol: true, bos: true, ob: true, fvg: true, liq: true, pd: false, ew: true, trades: true } };
let cfg = { ...DEF }, spreads = {};
try { Object.assign(cfg, JSON.parse(localStorage.getItem('sc.cfg') || '{}')); spreads = JSON.parse(localStorage.getItem('sc.spread') || '{}'); Object.assign(S, JSON.parse(localStorage.getItem('sc.view') || '{}')); } catch (e) {}
const save = () => { try { localStorage.setItem('sc.cfg', JSON.stringify(cfg)); localStorage.setItem('sc.spread', JSON.stringify(spreads)); localStorage.setItem('sc.view', JSON.stringify(S)); } catch (e) {} };

const cache = new Map(); let index = null, D = null, R = null, csvData = null;
const tz = 'Asia/Bangkok';
const fmtD = new Intl.DateTimeFormat('th-TH', { timeZone: tz, day: 'numeric', month: 'short' });
const fmtT = new Intl.DateTimeFormat('th-TH', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
const fmtFull = new Intl.DateTimeFormat('th-TH', { timeZone: tz, day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
const tfSec = () => (TFS.find(x => x[0] === S.tf) || TFS[1])[2];
// fmtTime(t): full date + time; fmtTime(t, true): date only; fmtTime(t, false): time only
const fmtTime = (t, dateLabel) => { const dt = new Date(t * 1000); return dateLabel === undefined ? fmtFull.format(dt) : dateLabel ? fmtD.format(dt) : fmtT.format(dt); };
let digits = 2;
const fx = v => (v == null || isNaN(v)) ? '–' : (+v).toFixed(digits);
const spread = () => spreads[S.sym] ?? (LIVE[S.sym] ? LIVE[S.sym][2] : SPREAD[S.sym]) ?? 0;
const isLive = () => !!LIVE[S.sym];
const symName = () => LIVE[S.sym] ? LIVE[S.sym][1] : NAMES[S.sym] || (S.sym === 'CSV' ? 'ไฟล์ของฉัน' : S.sym);

const chart = new Chart($('chart'), { digits: () => digits, fmtTime, onHover: i => legend(i), onPick: (info, x, y) => showTip(info, x, y) });
function showTip(info, x, y) {
  const t = $('tip'); if (!info) { t.hidden = true; return; }
  t.textContent = info; t.hidden = false;
  const W = $('chartWrap').clientWidth; t.style.left = Math.min(Math.max(8, x - 140), W - 300) + 'px'; t.style.top = (y > 200 ? y - t.offsetHeight - 14 : y + 16) + 'px';
}

// ───────── controls ─────────
function buildControls() {
  const syms = Object.keys(index?.symbols || {});
  $('sym').innerHTML = `<optgroup label="Live (Binance, อัปเดตทุก 5 วิ)">${Object.entries(LIVE).map(([k, v]) => `<option value="${k}">${esc(v[1])}</option>`).join('')}</optgroup><optgroup label="ข้อมูลย้อนหลัง">` + syms.map(s => `<option value="${esc(s)}">${esc(NAMES[s] || s)}</option>`).join('') + (csvData ? '<option value="CSV">ไฟล์ของฉัน</option>' : '') + '</optgroup>';
  $('sym').value = S.sym;
  if (!isLive() && S.sym !== 'CSV' && tfSec() < 900) S.tf = '15m';
  $('tfs').innerHTML = TFS.filter(x => isLive() || S.sym === 'CSV' || x[2] >= 900).map(([k, n]) => `<button type="button" data-tf="${k}" class="${k === S.tf ? 'on' : ''}">${n}</button>`).join('');
  $('presets').innerHTML = '<span class="mu">ชุดมุมมอง:</span>' + PRESETS.map(([n], k) => `<button type="button" data-p="${k}">${n}</button>`).join('');
  $('chips').innerHTML = LAYERS.map(([k, n]) => `<button type="button" data-l="${k}" class="${S.layers[k] ? 'on' : ''}" aria-pressed="${!!S.layers[k]}">${n}</button>`).join('');
  $('strat').innerHTML = STRATS.map(([k, n]) => `<option value="${k}">${n}</option>`).join(''); $('strat').value = S.strat;
}
$('sym').addEventListener('change', e => { S.sym = e.target.value; save(); buildControls(); load(); });
$('tfs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.tf = b.dataset.tf; save(); buildControls(); load(); });
$('chips').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.layers[b.dataset.l] = !S.layers[b.dataset.l]; b.classList.toggle('on'); b.setAttribute('aria-pressed', S.layers[b.dataset.l]); save(); overlays(); });
$('presets').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const on = PRESETS[+b.dataset.p][1]; for (const [k] of LAYERS) S.layers[k] = on.includes(k); save(); buildControls(); overlays(); });
$('strat').addEventListener('change', e => { S.strat = e.target.value; save(); overlays(); panels(); });

// ───────── data ─────────
async function getJSON(url) {
  if (cache.has(url)) return cache.get(url);
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  const j = await r.json(); cache.set(url, j); return j;
}
function toD(rows) {
  const n = rows.length, d = { t: new Float64Array(n), o: new Float64Array(n), h: new Float64Array(n), l: new Float64Array(n), c: new Float64Array(n) };
  rows.forEach((r, i) => { d.t[i] = r[0]; d.o[i] = r[1]; d.h[i] = r[2]; d.l[i] = r[3]; d.c[i] = r[4]; });
  if (rows[0].length > 5) { d.v = new Float64Array(n); rows.forEach((r, i) => d.v[i] = r[5]); }
  return d;
}
function resampleRows(rows, sec) {
  const out = [];
  for (const r of rows) { const k = Math.floor(r[0] / sec) * sec, b = out[out.length - 1]; if (!b || b[0] !== k) out.push([k, r[1], r[2], r[3], r[4]]); else { b[2] = Math.max(b[2], r[2]); b[3] = Math.min(b[3], r[3]); b[4] = r[4]; } }
  return out;
}
// Binance public klines (CORS-enabled). Blocked inside the claude.ai viewer; works when the page is hosted elsewhere.
const BIN = ['https://data-api.binance.vision', 'https://api.binance.com'];
async function klines(sym, tf, limit) {
  let err;
  for (const host of BIN) {
    try {
      const r = await fetch(`${host}/api/v3/klines?symbol=${sym}&interval=${tf}&limit=${limit}`, { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return (await r.json()).map(k => [k[0] / 1000, +k[1], +k[2], +k[3], +k[4], +k[5]]);
    } catch (e) { err = e; }
  }
  throw err;
}
let liveBlocked = false, liveRows = null, liveTimer = null, liveBusy = false, loadSeq = 0;
const clock = new Intl.DateTimeFormat('th-TH', { timeZone: tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
function setDigits(rows) { const last = rows[rows.length - 1][4]; digits = last > 50 ? 2 : last > 5 ? 3 : 5; }
async function load() {
  const seq = ++loadSeq; clearInterval(liveTimer); liveTimer = null;
  $('upd').textContent = 'กำลังโหลด…'; $('live').hidden = true;
  try {
    let rows;
    if (isLive()) {
      try { rows = await klines(LIVE[S.sym][0], S.tf, 1000); }
      catch (e) {
        liveBlocked = true;
        S.sym = S.sym === 'BTC_LIVE' ? 'BTCUSD' : 'XAUUSD'; buildControls(); return load();
      }
      liveRows = rows;
    } else if (S.sym === 'CSV' && csvData) rows = resampleRows(csvData, tfSec());
    else rows = await getJSON(`data/${S.sym}_${S.tf}.json`);
    if (seq !== loadSeq) return;
    if (rows.length < 60) throw new Error('ข้อมูลน้อยเกินไป');
    setDigits(rows); D = toD(rows); compute(); chart.setData(D); overlays(); panels();
    if (isLive()) { stamp(); liveTimer = setInterval(() => poll(seq), 5000); }
    else $('upd').textContent = 'ข้อมูลถึง ' + fmtFull.format(new Date(D.t[D.t.length - 1] * 1000)) + ' น.' + (liveBlocked ? ' · Live ใช้ไม่ได้ในหน้า Claude (ถูกบล็อกการดึงข้อมูลจากเว็บอื่น) จึงแสดงข้อมูลย้อนหลังแทน' : '');
  } catch (e) { $('upd').textContent = 'โหลดไม่สำเร็จ: ' + e.message; }
}
function stamp() { $('live').hidden = false; $('upd').textContent = 'อัปเดตล่าสุด ' + clock.format(new Date()) + ' น.'; }
async function poll(seq) {
  if (liveBusy || document.hidden) return; liveBusy = true;
  try {
    const nw = await klines(LIVE[S.sym][0], S.tf, 3); if (seq !== loadSeq) return;
    const lastT = liveRows[liveRows.length - 1][0]; let newBar = false;
    for (const r of nw) {
      if (r[0] === lastT) liveRows[liveRows.length - 1] = r;
      else if (r[0] > liveRows[liveRows.length - 1][0]) { liveRows.push(r); newBar = true; }
    }
    if (liveRows.length > 1500) liveRows.splice(0, liveRows.length - 1500);
    D = toD(liveRows); compute(); chart.update(D, newBar); overlays(); panels(); stamp();
  } catch (e) { $('upd').textContent = 'Live ขาดการเชื่อมต่อ กำลังลองใหม่…'; }
  finally { liveBusy = false; }
}

// ───────── compute everything ─────────
function compute() {
  const d = D, tf = tfSec();
  const atr = E.atr(d, 14), st = E.supertrend(d, cfg.stLen, cfg.stMult);
  const htf = E.htfDir(d, tf, 4, cfg.stLen, cfg.stMult);
  const ema200 = E.ema(d.c, 200), sma200 = E.sma(d.c, 200), sma20 = E.sma(d.c, 20), sma55 = E.sma(d.c, 55);
  let atrPct = []; for (let i = Math.max(0, d.c.length - 500); i < d.c.length; i++) if (!isNaN(atr[i])) atrPct.push(atr[i] / d.c[i] * 100);
  atrPct.sort((a, b) => a - b); const med = atrPct[atrPct.length >> 1] || 0.2;
  const k = { 900: 3.5, 3600: 3, 14400: 2.5, 86400: 1.4 }[tf] || 2;
  const envPct = cfg.env > 0 ? cfg.env : +(med * k).toFixed(2);
  const ind = { atr, st, htf, ema200, sma200, envMid: sma20 };
  const smc = E.smc(d, cfg.pv, atr);
  const ew = E.elliott(E.zigzag(d, atr, cfg.zz));
  const P = { spread: spread(), useEma: cfg.useEma, useHtf: cfg.useHtf, envPct, envTrend: cfg.envTrend, obBuf: cfg.obBuf };
  const smcBt = E.btSMC(d, ind, smc, P);
  const ote = E.btOTE(d, ind, smc, P);
  const bt = { ST: E.btST(d, ind, P), SMC: smcBt.trades, ENV: E.btENV(d, ind, P), OTE: ote.trades };
  const stats = Object.fromEntries(Object.entries(bt).map(([k, v]) => [k, E.stats(v, d.t)]));
  R = { ind, sma20, sma55, smc, ew, bt, stats, pending: smcBt.pending, ote, envPct, P };
}

// ───────── overlays ─────────
const INFO = {
  bullOB: 'Bull Order Block: แท่งแดงสุดท้ายก่อนราคาทะลุโครงสร้างขึ้น มองว่าเป็นจุดที่รายใหญ่เข้าซื้อ ราคาย่อกลับมาแตะมักมีแรงซื้อ ถ้าแท่งปิดหลุดขอบล่าง โซนนี้ถือว่าใช้ไม่ได้แล้ว',
  bearOB: 'Bear Order Block: แท่งเขียวสุดท้ายก่อนราคาทะลุโครงสร้างลง มองว่าเป็นจุดที่รายใหญ่เข้าขาย ราคาเด้งขึ้นมาแตะมักมีแรงขาย ถ้าแท่งปิดเหนือขอบบน โซนนี้ใช้ไม่ได้แล้ว',
  fvgU: 'FVG ขาขึ้น (Fair Value Gap): ช่องว่างราคาจากแท่งที่วิ่งขึ้นแรง ราคามักย้อนกลับมาเติมช่องนี้ก่อนไปต่อ ใช้เป็นจุดรอซื้อ โซนจะหายเมื่อราคาเติมเต็ม',
  fvgD: 'FVG ขาลง (Fair Value Gap): ช่องว่างราคาจากแท่งที่ร่วงแรง ราคามักเด้งกลับมาเติมก่อนลงต่อ ใช้เป็นจุดรอขาย โซนจะหายเมื่อราคาเติมเต็ม',
  eqh: 'EQH (Equal Highs): จุดสูงเท่ากันสองครั้ง มีคำสั่ง Stop ของฝั่ง Sell วางอยู่เหนือจุดนี้ ราคามักวิ่งไปกวาดก่อนแล้วค่อยเลือกทาง',
  eql: 'EQL (Equal Lows): จุดต่ำเท่ากันสองครั้ง มีคำสั่ง Stop ของฝั่ง Buy อยู่ใต้จุดนี้ ราคามักลงไปกวาดก่อน',
  bsl: 'BSL (Buy-side Liquidity): จุดสูงล่าสุดที่ราคายังไม่ทะลุ มี Stop ของคนที่ Sell อยู่เหนือจุดนี้ เป็นเป้าแรกของฝั่งขึ้น',
  ssl: 'SSL (Sell-side Liquidity): จุดต่ำล่าสุดที่ราคายังไม่หลุด มี Stop ของคนที่ Buy อยู่ใต้จุดนี้ เป็นเป้าแรกของฝั่งลง',
  ote: 'Fibo OTE (Optimal Trade Entry): ช่วง 0.618–0.786 ของขาที่เพิ่งทะลุโครงสร้าง ตามแนวคิด SMC ราคามักย้อนมาที่นี่ก่อนไปต่อ ระบบในแอปตั้ง Limit ที่ 0.618, SL เลยจุดเริ่มขา (1), TP ที่ −0.27',
  fib: 'เส้น Fibo ของขาล่าสุด: 0 = ปลายขา, 1 = จุดเริ่มขา ใช้วัดว่าราคาย่อ/เด้งไปลึกแค่ไหน',
  bos: 'BOS (Break of Structure): ราคาปิดทะลุ swing เดิมในทิศเดียวกับเทรนด์ = เทรนด์ยังไปต่อ',
  choch: 'CHoCH (Change of Character): ราคาปิดทะลุ swing ฝั่งตรงข้ามเป็นครั้งแรก = สัญญาณแรกว่าเทรนด์อาจเปลี่ยน',
  sw: { HH: 'HH (Higher High): จุดสูงใหม่ที่สูงกว่าจุดสูงก่อนหน้า = ขาขึ้น', HL: 'HL (Higher Low): จุดต่ำที่ยกตัวสูงขึ้น = ขาขึ้นยังแข็งแรง', LH: 'LH (Lower High): จุดสูงที่ต่ำลง = แรงซื้ออ่อน/ขาลง', LL: 'LL (Lower Low): จุดต่ำใหม่ที่ต่ำกว่าเดิม = ขาลง' },
  prem: 'Premium: ครึ่งบนของช่วง swing ล่าสุด ราคาค่อนข้างแพง ตามแนวคิด SMC เหมาะหาจังหวะ Sell มากกว่า Buy',
  disc: 'Discount: ครึ่งล่างของช่วง swing ล่าสุด ราคาค่อนข้างถูก เหมาะหาจังหวะ Buy มากกว่า Sell',
  ew: 'Elliott Wave: ตัวนับเลือกชุด 5 คลื่นที่ผ่านกฎ (คลื่น 2 ไม่หลุดจุดเริ่ม, คลื่น 4 ไม่ซ้อนคลื่น 1, คลื่น 3 ไม่สั้นสุด) และใกล้สัดส่วน Fibo ที่สุด ตามด้วย A-B-C เป็นการตีความ ใช้ประกอบเท่านั้น',
  ewT: 'เป้าคลื่นถัดไปตามสัดส่วน Fibo ของการนับปัจจุบัน',
  entry: 'จุดเข้าของระบบที่เลือก (ดูการ์ด Setup ด้านขวา)', sl: 'Stop Loss: ถ้าราคาถึงตรงนี้ แผนนี้ผิด ควรออก', tp: 'Take Profit: เป้าทำกำไร',
};

function overlays() {
  if (!R) return;
  const d = D, n = d.c.length, L = S.layers;
  const UP = resolveColor('--up'), DN = resolveColor('--dn'), MU = resolveColor('--mute');
  const a = (col, al) => resolveColor(col, al);
  const lines = [], boxes = [], hlines = [], labels = [], polys = [];
  const endI = n - 1 + 6, from = Math.max(0, n - 1500);
  if (L.st) lines.push({ vals: R.ind.st.st, width: 2, colorAt: i => R.ind.st.dir[i] === 1 ? UP : DN });
  if (L.ema) lines.push({ vals: R.ind.ema200, color: '#e08a00', width: 1.3 });
  if (L.sma) { lines.push({ vals: R.sma20, color: '#2f6fdf', width: 1.2 }); lines.push({ vals: R.sma55, color: '#8a4fd1', width: 1.2 }); }
  if (L.env) {
    const k = R.envPct / 100, m = R.sma20;
    lines.push({ vals: m.map(v => v * (1 + k)), color: '#7a2b2b', width: 1.5 }, { vals: m.map(v => v * (1 - k)), color: '#7a2b2b', width: 1.5 }, { vals: m, color: MU, width: 1, dash: [2, 3] });
  }
  if (L.bos) for (const b of R.smc.breaks) { if (b.i < from) continue; const c = b.dir === 1 ? UP : DN; hlines.push({ i0: b.i0, i1: b.i, p: b.p, color: c, dash: [4, 3], width: 1 }); labels.push({ i: (b.i0 + b.i) / 2, p: b.p, dy: b.dir === 1 ? -8 : 8, text: b.tag, color: c, size: 10, bold: b.tag === 'CHoCH', info: b.tag === 'CHoCH' ? INFO.choch : INFO.bos }); }
  if (L.swing) for (const w of R.smc.swings) { if (w.i < from || w.lab.length < 2) continue; labels.push({ i: w.i, p: w.p, dy: w.type === 'H' ? -10 : 10, text: w.lab, color: /HH|HL/.test(w.lab) ? UP : DN, size: 10, info: INFO.sw[w.lab] }); }
  const zone = (arr, max, fill, stroke, txt, inf) => {
    for (const dir of [1, -1]) {
      const act = arr.filter(z => z.dir === dir && z.end === null).slice(-max);
      for (const z of act) boxes.push({ i0: z.i0, i1: endI, top: z.top, bot: z.bot, fill: dir === 1 ? a(UP, fill) : a(DN, fill), stroke: stroke ? (dir === 1 ? a(UP, 0.55) : a(DN, 0.55)) : null, text: txt(dir), textColor: dir === 1 ? UP : DN, info: inf(dir) });
    }
  };
  if (L.ob) zone(R.smc.obs, 3, 0.2, true, dir => dir === 1 ? 'Bull OB' : 'Bear OB', dir => dir === 1 ? INFO.bullOB : INFO.bearOB);
  if (L.fvg) zone(R.smc.fvgs, 4, 0.1, false, dir => dir === 1 ? 'FVG ↑' : 'FVG ↓', dir => dir === 1 ? INFO.fvgU : INFO.fvgD);
  if (L.liq) for (const q of R.smc.eqs.filter(q => q.end === null).slice(-6)) { const c = q.type === 'EQH' ? DN : UP; hlines.push({ i0: q.i1, i1: endI, p: q.p, color: c, dash: [1, 3], width: 1.5, text: q.type === 'EQH' ? 'EQH (liquidity)' : 'EQL (liquidity)', info: q.type === 'EQH' ? INFO.eqh : INFO.eql }); }
  if (L.liq) { const { bsl, ssl } = R.smc; if (bsl) hlines.push({ i0: bsl.i, i1: endI, p: bsl.p, color: '#2f8fd8', dash: [6, 4], width: 1.4, text: 'BSL ' + fx(bsl.p), info: INFO.bsl }); if (ssl) hlines.push({ i0: ssl.i, i1: endI, p: ssl.p, color: '#2f8fd8', dash: [6, 4], width: 1.4, text: 'SSL ' + fx(ssl.p), info: INFO.ssl }); }
  if (L.fib && R.ote.leg) {
    const g = R.ote.leg, rng = g.ext - g.far, x0 = Math.min(g.extI, g.farI), lv = r => g.far + r * rng;
    boxes.push({ i0: x0, i1: endI, top: Math.max(lv(0.618), lv(0.786)), bot: Math.min(lv(0.618), lv(0.786)), fill: a('#2f8fd8', 0.13), stroke: a('#2f8fd8', 0.6), text: 'Fibo OTE', textColor: '#2f8fd8', info: INFO.ote });
    for (const r of [0, 0.382, 0.5, 0.618, 0.786, 1, -0.27]) hlines.push({ i0: x0, i1: endI, p: lv(r), color: a('#2f8fd8', r === 0 || r === 1 ? 0.9 : 0.55), width: 1, dash: r === -0.27 ? [4, 3] : [], text: String(r), align: 'left', info: INFO.fib });
    polys.push({ pts: [[g.extI, g.ext], [g.farI, g.far]], color: a('#2f8fd8', 0.8), width: 1.2, dash: [3, 3] });
  }
  if (L.pd && R.smc.pd) {
    const p = R.smc.pd, i0 = p.i0;
    boxes.push({ i0, i1: endI, top: p.hi, bot: p.mid + (p.hi - p.mid) * 0.0, fill: a(DN, 0.05), text: 'Premium', textColor: DN, info: INFO.prem });
    boxes.push({ i0, i1: endI, top: p.mid, bot: p.lo, fill: a(UP, 0.05), text: 'Discount', textColor: UP, info: INFO.disc });
    hlines.push({ i0, i1: endI, p: p.mid, color: MU, dash: [6, 4], text: 'Equilibrium 50%' });
  }
  if (L.ew) {
    const z = R.ew.piv.filter(x => x.i >= from);
    polys.push({ pts: z.map(x => [x.i, x.p]), color: a(MU, 0.6), width: 1, dash: [3, 3] });
    if (R.ew.found) {
      const lb = R.ew.labels;
      polys.push({ pts: lb.slice(0, 6).map(x => [x.i, x.p]), color: '#2f6fdf', width: 2 });
      if (lb.length > 6) polys.push({ pts: lb.slice(5).map(x => [x.i, x.p]), color: '#d1477a', width: 2 });
      for (const x of lb) labels.push({ i: x.i, p: x.p, dy: x.t === 'H' ? -14 : 14, text: x.lab === '0' ? '0' : x.lab, bg: /\d/.test(x.lab) ? '#2f6fdf' : '#d1477a', fg: '#fff', size: 11, bold: true, info: INFO.ew });
      for (const t of R.ew.targets) hlines.push({ i0: n - 1, i1: n - 1 + 14, p: t.p, color: '#d1477a', dash: [5, 3], text: t.text, align: 'left', info: INFO.ewT });
    }
  }
  // trades of the selected strategy + current setup
  const T = R.bt[S.strat];
  if (L.trades) for (const x of T) {
    if (x.i0 < from) continue;
    labels.push({ i: x.i0, p: x.d === 1 ? d.l[x.i0] : d.h[x.i0], dy: x.d === 1 ? 14 : -14, text: x.d === 1 ? 'BUY' : 'SELL', bg: x.d === 1 ? UP : DN, size: 10, bold: true });
    if (x.i1 != null) { labels.push({ i: x.i1, p: x.d === 1 ? d.h[x.i1] : d.l[x.i1], dy: x.d === 1 ? -12 : 12, text: (x.r >= 0 ? '+' : '') + x.r.toFixed(1) + 'R', color: x.r >= 0 ? UP : DN, size: 10 }); polys.push({ pts: [[x.i0, x.e], [x.i1, x.x]], color: a(x.r >= 0 ? UP : DN, 0.7), width: 1, dash: [2, 2] }); }
  }
  const su = setup();
  if (su) {
    const i0 = su.i0 ?? n - 1;
    hlines.push({ i0, i1: n - 1 + 14, p: su.e, color: MU, width: 1.5, text: su.label + ' ' + fx(su.e), tag: true, info: INFO.entry });
    hlines.push({ i0, i1: n - 1 + 14, p: su.sl, color: DN, width: 1.5, text: 'SL ' + fx(su.sl), tag: true, info: INFO.sl });
    su.tps.forEach((t, k) => hlines.push({ i0, i1: n - 1 + 14, p: t, color: UP, width: 1.2, text: `TP${k + 1} ` + fx(t), tag: k === 0, info: INFO.tp }));
  }
  chart.setLayers({ lines, boxes, hlines, labels, polys, vol: L.vol });
}

// current actionable setup for the selected strategy
function setup() {
  const st = R.stats[S.strat], n = D.c.length;
  if (S.strat === 'SMC' && !st.open && R.pending) {
    const p = R.pending, risk = p.d * (p.L - p.sl);
    return { kind: 'pending', label: p.d === 1 ? 'BUY LIMIT' : 'SELL LIMIT', d: p.d, e: p.L, sl: p.sl, i0: p.b0, tps: [1, 2, 3].map(k => p.L + p.d * k * risk) };
  }
  if (S.strat === 'OTE' && !st.open && R.ote.pending) {
    const p = R.ote.pending, g = R.ote.leg, rng = g ? g.ext - g.far : 0;
    return { kind: 'pending', label: p.d === 1 ? 'BUY LIMIT' : 'SELL LIMIT', d: p.d, e: p.L, sl: p.sl, i0: p.b0, tps: g ? [g.far, p.tp, g.far - 0.618 * rng] : [p.tp], fib: true };
  }
  const o = st.open; if (!o) return null;
  if (S.strat === 'OTE') return { kind: 'open', label: o.d === 1 ? 'BUY' : 'SELL', d: o.d, e: o.e, sl: o.sl, i0: o.i0, tps: [o.tp], fib: true, cur: o.d * (D.c[n - 1] - o.e) / o.risk };
  let tps = [1, 2, 3].map(k => o.e + o.d * k * o.risk);
  if (S.strat === 'ENV') { const m = R.sma20[n - 1], k = R.envPct / 100; tps = [m, o.d === 1 ? m * (1 + k) : m * (1 - k)]; }
  return { kind: 'open', label: o.d === 1 ? 'BUY' : 'SELL', d: o.d, e: o.e, sl: o.sl, i0: o.i0, tps, cur: o.d * (D.c[n - 1] - o.e) / o.risk };
}

// ───────── side panels ─────────
function legend(i) {
  if (!D) return; const ch = D.c[i] - D.o[i];
  $('legend').innerHTML = `${esc(symName())} · ${esc((TFS.find(x => x[0] === S.tf) || [])[1] || '')} · ${esc(fmtTime(D.t[i]))} &nbsp; O <b>${fx(D.o[i])}</b> H <b>${fx(D.h[i])}</b> L <b>${fx(D.l[i])}</b> C <b class="${ch >= 0 ? 'up' : 'dn'}">${fx(D.c[i])}</b>`;
}
function ewDir() {
  if (!R.ew.found) return 0;
  const lb = R.ew.labels, k = lb.length - 6, tent = !!lb[lb.length - 1].tentative;
  return (R.ew.up ? 1 : -1) * (k % 2 === 0 ? 1 : -1) * (tent ? 1 : -1);
}
function bias() {
  const n = D.c.length - 1, I = R.ind, px = D.c[n];
  const items = [
    ['SuperTrend', I.st.dir[n]],
    ['ราคา vs EMA 200', isNaN(I.ema200[n]) ? 0 : Math.sign(px - I.ema200[n])],
    ['SuperTrend TF ใหญ่ (×4)', I.htf[n]],
    ['โครงสร้าง SMC', R.smc.dir],
    ['Elliott (ทิศที่คาด)', ewDir()],
  ];
  const sc = items.reduce((s, x) => s + x[1], 0);
  return { items, sc, text: sc >= 3 ? 'ขาขึ้น' : sc <= -3 ? 'ขาลง' : sc > 0 ? 'เอียงขึ้น' : sc < 0 ? 'เอียงลง' : 'ไม่ชัด' };
}
function panels() {
  if (!R) return;
  const b = bias(), arrow = v => v > 0 ? '<span class="up">▲ ขึ้น</span>' : v < 0 ? '<span class="dn">▼ ลง</span>' : '<span class="mu">–</span>';
  $('bias').innerHTML = `<span class="${b.sc > 0 ? 'up' : b.sc < 0 ? 'dn' : 'mu'}">${b.text}</span> <span class="mu" style="font-size:16px">${b.sc > 0 ? '+' : ''}${b.sc}/5</span>`;
  $('biasList').innerHTML = b.items.map(([k, v]) => `<li><span>${k}</span>${arrow(v)}</li>`).join('') + (R.smc.pd ? `<li><span>ราคาอยู่โซน</span><span>${D.c[D.c.length - 1] > R.smc.pd.mid ? '<span class="dn">Premium (แพง)</span>' : '<span class="up">Discount (ถูก)</span>'}</span></li>` : '');
  // setup
  const su = setup(), stt = R.stats[S.strat];
  if (su) {
    const risk = Math.abs(su.e - su.sl);
    $('setup').innerHTML = `<div class="big ${su.d === 1 ? 'up' : 'dn'}" style="font-size:26px">${su.label} ${fx(su.e)}</div>
      <ul class="kv"><li><span>สถานะ</span><span>${su.kind === 'pending' ? 'รอราคามาถึง' : 'ถืออยู่ตั้งแต่ ' + esc(fmtTime(D.t[su.i0])) + (su.cur != null ? ` (${su.cur >= 0 ? '+' : ''}${su.cur.toFixed(2)}R)` : '')}</span></li>
      <li><span>SL</span><span class="dn">${fx(su.sl)} (${fx(risk)})</span></li>
      <li><span>RR ถึง TP หลัก</span><span>1:${(Math.abs((su.fib ? (su.tps.length > 1 ? su.tps[1] : su.tps[0]) : su.tps[su.tps.length - 1]) - su.e) / risk).toFixed(1)}</span></li>
      ${su.tps.map((t, k) => `<li><span>TP${k + 1}${S.strat === 'ENV' ? (k ? ' เส้นนอก' : ' เส้นกลาง') : su.fib ? (su.tps.length > 1 ? [' Fibo 0', ' −0.27 (ระบบ)', ' −0.618'][k] : ' −0.27') : ` (${k + 1}R)`}</span><span class="up">${fx(t)}</span></li>`).join('')}
      <li><span>วิธีออกของระบบ</span><span>${S.strat === 'ENV' ? 'TP เส้นนอก / SL' : S.strat === 'OTE' ? 'TP −0.27 / SL' : 'SuperTrend กลับทิศ / SL'}</span></li></ul>`;
  } else $('setup').innerHTML = `<p class="mu" style="margin:0">ยังไม่มีไม้หรือ Limit ที่รออยู่ รอสัญญาณใหม่</p>`;
  // elliott
  const ew = R.ew;
  if (ew.found) {
    $('ew').innerHTML = `<div style="font-weight:600">${ew.dirText}</div><p style="margin:4px 0 8px">${esc(ew.phase)}</p>
      <ul class="kv">${ew.targets.map(t => `<li><span>เป้า ${esc(t.text)}</span><span>${fx(t.p)}</span></li>`).join('')}<li><span>ความเข้ากับสัดส่วน Fibo</span><span>${ew.score < 1.2 ? 'ดี' : ew.score < 2.2 ? 'พอใช้' : 'อ่อน'}</span></li></ul>
      <p class="note">การนับคลื่นเป็นการตีความ ตัวนับเลือกชุด 5 คลื่นที่ผ่านกฎและใกล้สัดส่วน Fibo ที่สุด ใช้เป็นแผนที่ประกอบเท่านั้น</p>`;
  } else $('ew').innerHTML = '<p class="mu" style="margin:0">ยังนับคลื่นที่ผ่านกฎไม่ได้ในช่วงนี้ ลองเปลี่ยน TF หรือปรับ Zigzag ในตั้งค่า</p>';
  // levels
  const n = D.c.length - 1, px = D.c[n], act = a => a.filter(z => z.end === null);
  const rows = [];
  const near = (arr, dir, side) => act(arr).filter(z => z.dir === dir && (side > 0 ? z.bot > px : z.top < px)).sort((a, b) => side > 0 ? a.bot - b.bot : b.top - a.top)[0];
  const add = (name, z, cls) => z && rows.push(`<span class="${cls}">${name}</span><span class="mu">${fx(z.bot)} – </span><span>${fx(z.top)}</span>`);
  add('Bear OB เหนือราคา', near(R.smc.obs, -1, 1), 'dn'); add('FVG ↓ เหนือราคา', near(R.smc.fvgs, -1, 1), 'dn');
  add('Bull OB ใต้ราคา', near(R.smc.obs, 1, -1), 'up'); add('FVG ↑ ใต้ราคา', near(R.smc.fvgs, 1, -1), 'up');
  for (const q of R.smc.eqs.filter(q => q.end === null).sort((x, y) => Math.abs(x.p - px) - Math.abs(y.p - px)).slice(0, 2)) rows.push(`<span class="${q.type === 'EQH' ? 'dn' : 'up'}">${q.type} liquidity</span><span></span><span>${fx(q.p)}</span>`);
  const lb = R.smc.breaks[R.smc.breaks.length - 1];
  if (lb) rows.push(`<span>${lb.tag} ล่าสุด ${lb.dir === 1 ? '▲' : '▼'}</span><span class="mu">${n - lb.i} แท่งก่อน</span><span>${fx(lb.p)}</span>`);
  $('levels').innerHTML = rows.join('') || '<span class="mu">ไม่มีโซนที่ยังใช้ได้</span>';
  backtest();
}

function backtest() {
  const tfN = (TFS.find(x => x[0] === S.tf) || [])[1];
  $('btTitle').textContent = `ทดสอบย้อนหลัง ${symName()} ${tfN} (${D.c.length.toLocaleString()} แท่ง, ${fmtD.format(new Date(D.t[0] * 1000))} ${new Date(D.t[0] * 1000).getUTCFullYear()} ถึงล่าสุด)`;
  $('btBody').innerHTML = STRATS.map(([k, name]) => {
    const s = R.stats[k], ys = Object.entries(s.yr), mx = Math.max(1, ...ys.map(([, v]) => Math.abs(v)));
    return `<tr data-k="${k}" class="${k === S.strat ? 'sel' : ''}"><td class="name">${name}</td><td>${s.n}</td><td>${s.n ? (s.win * 100).toFixed(0) + '%' : '–'}</td><td class="${s.avg >= 0 ? 'up' : 'dn'}">${s.n ? (s.avg >= 0 ? '+' : '') + s.avg.toFixed(3) : '–'}</td><td class="${s.sum >= 0 ? 'up' : 'dn'}">${s.sum.toFixed(1)}</td><td>${s.dd.toFixed(1)}</td><td>${isFinite(s.pf) ? s.pf.toFixed(2) : '–'}</td>
      <td><div class="yr" title="${esc(ys.map(([y, v]) => y + ': ' + v.toFixed(1) + 'R').join(', '))}">${ys.map(([y, v]) => `<i class="${v < 0 ? 'n' : ''}" style="height:${Math.max(2, Math.abs(v) / mx * 24)}px"></i>`).join('')}</div></td></tr>`;
  }).join('');
  const s = R.stats[S.strat];
  $('btNote').textContent = `R = กำไรขาดทุนเทียบกับความเสี่ยงต่อไม้ หัก spread ${spread()} ต่อไม้แล้ว · ผลรายปี: ${Object.entries(s.yr).map(([y, v]) => y + ' ' + (v >= 0 ? '+' : '') + v.toFixed(1) + 'R').join(' · ') || '–'} · ผลย้อนหลังบนข้อมูลชุดเดียวกับที่ดู ไม่รับประกันอนาคต`;
  drawEq(s.eq);
}
$('btBody').addEventListener('click', e => { const tr = e.target.closest('tr'); if (!tr) return; S.strat = tr.dataset.k; $('strat').value = S.strat; save(); overlays(); panels(); });
function drawEq(eq) {
  const svg = $('eq'), w = svg.clientWidth || 600, h = 150;
  if (!eq.length) { svg.innerHTML = ''; return; }
  const mn = Math.min(0, ...eq), mxv = Math.max(0, ...eq), X = i => 40 + i / Math.max(1, eq.length - 1) * (w - 50), Y = v => 10 + (mxv - v) / ((mxv - mn) || 1) * (h - 30);
  const p = eq.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  const col = eq[eq.length - 1] >= 0 ? 'var(--up)' : 'var(--dn)';
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.innerHTML = `<line x1="40" x2="${w - 10}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--line)"/><polyline points="${p}" fill="none" stroke="${col}" stroke-width="2"/>
    <text x="4" y="${Y(mxv) + 4}" font-size="11" fill="var(--mute)">${mxv.toFixed(0)}R</text><text x="4" y="${Y(mn)}" font-size="11" fill="var(--mute)">${mn.toFixed(0)}R</text><text x="${w - 10}" y="${h - 4}" font-size="11" fill="var(--mute)" text-anchor="end">R สะสม: ${esc(STRATS.find(x => x[0] === S.strat)[1])}</text>`;
}
new ResizeObserver(() => R && drawEq(R.stats[S.strat].eq)).observe($('eq'));

// copy setup
$('copySetup').addEventListener('click', async () => {
  const su = R && setup(); if (!su) { $('copied').textContent = 'ไม่มี Setup'; return; }
  const txt = `${symName()} ${S.tf} ${su.label} ${fx(su.e)} | SL ${fx(su.sl)} | ${su.tps.map((t, k) => `TP${k + 1} ${fx(t)}`).join(' | ')}`;
  try { await navigator.clipboard.writeText(txt); $('copied').textContent = 'คัดลอกแล้ว'; } catch (e) { $('copied').textContent = txt; }
});

// ───────── CSV upload ─────────
$('upBtn').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  const txt = await f.text(), rows = [];
  for (const line of txt.split(/\r?\n/)) {
    const p = line.split(/[,;\t]/).map(s => s.trim()); if (p.length < 5) continue;
    let ti = 0, t; // MT5 export: date, time, o, h, l, c
    if (/^\d{4}[.\-/]\d\d[.\-/]\d\d$/.test(p[0]) && /^\d\d:\d\d/.test(p[1])) { t = Date.parse(p[0].replace(/\./g, '-') + 'T' + p[1] + (p[1].length === 5 ? ':00' : '') + 'Z') / 1000; ti = 1; }
    else if (/^\d{9,13}$/.test(p[0])) t = +p[0] > 1e11 ? +p[0] / 1000 : +p[0];
    else t = Date.parse(p[0].replace(/\./g, '-').replace(' ', 'T') + (/[zZ+]/.test(p[0]) ? '' : 'Z')) / 1000;
    const v = p.slice(ti + 1, ti + 5).map(Number);
    if (!isFinite(t) || v.some(x => !isFinite(x))) continue;
    rows.push([t, v[0], v[1], v[2], v[3]]);
  }
  rows.sort((a, b) => a[0] - b[0]);
  if (rows.length < 60) { $('upd').textContent = 'อ่านไฟล์ไม่ได้ ต้องมีคอลัมน์ เวลา, Open, High, Low, Close'; return; }
  csvData = rows; S.sym = 'CSV'; buildControls(); load();
});

// ───────── settings ─────────
const fields = ['stLen', 'stMult', 'useEma', 'useHtf', 'pv', 'obBuf', 'zz', 'env', 'envTrend'];
function fillSet() { $('s_spread').value = spread(); for (const k of fields) { const el = $('s_' + k); if (el.type === 'checkbox') el.checked = cfg[k]; else el.value = cfg[k]; } }
$('setBtn').addEventListener('click', () => { fillSet(); $('dlg').showModal(); });
$('setReset').addEventListener('click', () => { cfg = { ...DEF }; delete spreads[S.sym]; fillSet(); });
$('setF').addEventListener('submit', () => {
  for (const k of fields) { const el = $('s_' + k); cfg[k] = el.type === 'checkbox' ? el.checked : (+el.value || DEF[k]); }
  cfg.env = +$('s_env').value || 0;
  const sp = +$('s_spread').value; if (isFinite(sp) && sp >= 0) spreads[S.sym] = sp;
  save(); if (D) { compute(); overlays(); panels(); }
});

// ───────── AI panel ─────────
let sample = null, msgs = [], ctl = null;
function summary() {
  const n = D.c.length - 1, I = R.ind, r = v => +(+v).toFixed(digits), b = bias(), su = setup();
  const act = a => a.filter(z => z.end === null).slice(-3).map(z => ({ dir: z.dir === 1 ? 'bull' : 'bear', top: r(z.top), bot: r(z.bot), barsAgo: n - z.i0 }));
  return {
    symbol: symName(), timeframe: S.tf, lastBarTime: fmtFull.format(new Date(D.t[n] * 1000)) + ' (เวลาไทย)', price: r(D.c[n]), atr14: r(I.atr[n]),
    last40: Array.from({ length: Math.min(40, n + 1) }, (_, k) => { const i = n - Math.min(39, n) + k; return [r(D.o[i]), r(D.h[i]), r(D.l[i]), r(D.c[i])]; }),
    bias: { score: b.sc, text: b.text, parts: Object.fromEntries(b.items) },
    superTrend: { dir: I.st.dir[n], line: r(I.st.st[n]) }, ema200: r(I.ema200[n]), sma200: r(I.sma200[n]),
    smc: { structure: R.smc.dir, lastBreaks: R.smc.breaks.slice(-3).map(x => ({ tag: x.tag, dir: x.dir, price: r(x.p), barsAgo: n - x.i })), orderBlocks: act(R.smc.obs), fvg: act(R.smc.fvgs),
      liquidity: R.smc.eqs.filter(q => q.end === null).slice(-3).map(q => ({ type: q.type, price: r(q.p) })), premiumDiscount: R.smc.pd ? { high: r(R.smc.pd.hi), low: r(R.smc.pd.lo), mid: r(R.smc.pd.mid) } : null },
    elliott: R.ew.found ? { count: R.ew.dirText, phase: R.ew.phase, points: R.ew.labels.map(x => ({ wave: x.lab, price: r(x.p), barsAgo: n - x.i })), targets: R.ew.targets.map(t => ({ name: t.text, price: r(t.p) })), fibFit: +R.ew.score.toFixed(2) } : 'ยังนับไม่ได้',
    strategies: Object.fromEntries(STRATS.map(([k, nm]) => { const s = R.stats[k]; return [nm, { trades: s.n, winRate: +(s.win * 100).toFixed(0), avgR: +s.avg.toFixed(3), totalR: +s.sum.toFixed(1), maxDD_R: +s.dd.toFixed(1), byYearR: Object.fromEntries(Object.entries(s.yr).map(([y, v]) => [y, +v.toFixed(1)])) }]; })),
    selectedSetup: su ? { system: STRATS.find(x => x[0] === S.strat)[1], type: su.label, status: su.kind, entry: r(su.e), sl: r(su.sl), tps: su.tps.map(r) } : null,
  };
}
const SYS = `คุณคือผู้ช่วยวิเคราะห์กราฟเทรดในแอป AI SuperChart ตอบเป็นภาษาไทย กระชับ อ่านง่ายบนมือถือ ใช้ข้อความธรรมดา (ไม่ใช้ markdown ตาราง)
ใช้เฉพาะตัวเลขในข้อมูล JSON ที่ให้ ห้ามแต่งราคา ข่าว หรือเหตุการณ์ที่ไม่มีในข้อมูล ถ้าข้อมูลไม่พอให้บอกตรงๆ
ข้อมูลไม่ใช่เรียลไทม์ ให้อ้างเวลาแท่งล่าสุดเสมอ ผลทดสอบย้อนหลังเป็น in-sample บนข้อมูลชุดนี้
โครงคำตอบแรก: 1) ภาพรวม/bias พร้อมเหตุผลจาก SuperTrend, EMA200, TF ใหญ่, โครงสร้าง SMC, Elliott  2) ระดับสำคัญ (OB, FVG, liquidity, premium/discount)  3) สถานการณ์ฝั่งขึ้นและฝั่งลง แต่ละฝั่งมีจุดเข้า SL TP ที่อิงโซนในข้อมูล และเงื่อนไขที่ทำให้แผนใช้ไม่ได้  4) ระบบไหนในแอปมีผลย้อนหลังดีกว่าบน TF นี้ และข้อควรระวัง
ปิดท้ายสั้นๆ ว่าไม่ใช่คำแนะนำการลงทุน และให้คุมความเสี่ยงต่อไม้`;
async function ask(q) {
  if (!sample || !R) return;
  ctl?.abort(); ctl = new AbortController();
  const ctx = JSON.stringify(summary());
  if (!msgs.length || q === null) msgs = [{ role: 'user', content: SYS + '\n\nข้อมูลกราฟ (JSON):\n' + ctx + '\n\nวิเคราะห์กราฟนี้' }];
  else msgs.push({ role: 'user', content: q + '\n\n(ข้อมูลกราฟล่าสุด JSON: ' + ctx + ')' });
  const box = $('ai'); if (q === null) box.textContent = '';
  if (q) { const d = document.createElement('div'); d.className = 'q'; d.textContent = 'คุณ: ' + q; box.appendChild(d); }
  const out = document.createElement('div'); out.textContent = 'กำลังคิด…'; box.appendChild(out);
  $('aiState').textContent = 'กำลังวิเคราะห์…'; $('aiBtn').disabled = true;
  try {
    const res = await sample(msgs, { modelTier: 'default', cache: false, signal: ctl.signal, onText: ({ text }) => { out.textContent = text; box.scrollTop = box.scrollHeight; } });
    out.textContent = res.text; msgs.push({ role: 'assistant', content: res.text }); $('aiState').textContent = '';
  } catch (e) {
    if (e?.name === 'AbortError') return;
    out.textContent = e?.text || ''; $('aiState').textContent = e?.code === 'rate_limited' ? 'ใช้งานถี่เกินไป รอสักครู่แล้วลองใหม่' : e?.code === 'not_granted' ? 'ยังไม่ได้อนุญาตให้ใช้ AI' : 'AI ตอบไม่สำเร็จ';
    if (e?.code === 'not_granted') $('aiCard').hidden = true;
  } finally { $('aiBtn').disabled = false; }
}
$('aiBtn').addEventListener('click', () => ask(null));
$('askF').addEventListener('submit', e => { e.preventDefault(); const q = $('ask').value.trim(); if (!q) return; $('ask').value = ''; ask(q); });
$('aiState').textContent = 'กำลังเชื่อมต่อ AI…'; $('aiBtn').disabled = true; $('askF').hidden = true;
(async () => {
  try { sample = window.claude?.use ? await window.claude.use('sample') : null; } catch (e) { sample = null; }
  if (sample) { $('aiState').textContent = ''; $('aiBtn').disabled = false; $('askF').hidden = false; }
  else $('aiState').textContent = 'AI ใช้ได้เมื่อเปิดหน้านี้ใน Claude';
})();

new MutationObserver(() => { if (R) overlays(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => R && overlays());

// ───────── boot ─────────
const boot = (st) => {
  if (st && st.view) Object.assign(S, st.view);
  window.claude?.hot?.snapshot?.(() => ({ view: S }));
  getJSON('data/index.json').then(j => {
    index = j; if (!index.symbols[S.sym]) S.sym = 'XAUUSD';
    buildControls(); load();
  }).catch(e => { $('upd').textContent = 'โหลดรายการข้อมูลไม่สำเร็จ'; });
};
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data ?? {});
}
