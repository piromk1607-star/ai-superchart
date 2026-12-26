"""Fetch OHLC from Yahoo chart API and write compact JSON per symbol/timeframe for the app."""
import json, urllib.request, time
SYMS = {"XAUUSD": "GC=F", "EURUSD": "EURUSD=X", "GBPUSD": "GBPUSD=X", "USDJPY": "USDJPY=X", "BTCUSD": "BTC-USD", "NAS100": "NQ=F", "US500": "ES=F", "OIL": "CL=F"}
TFS = {"15m": ("15m", "60d"), "1h": ("60m", "730d"), "1d": ("1d", "10y")}
def get(sym, iv, rng):
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?interval={iv}&range={rng}"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    for k in range(4):
        try:
            return json.load(urllib.request.urlopen(req, timeout=30))["chart"]["result"][0]
        except Exception as e:
            print("retry", sym, iv, e); time.sleep(2 + 3 * k)
    raise SystemExit("fail " + sym)
idx = {}
for name, sym in SYMS.items():
    for tf, (iv, rng) in TFS.items():
        r = get(sym, iv, rng); q = r["indicators"]["quote"][0]; rows = []
        for i, t in enumerate(r["timestamp"]):
            o, h, l, c = q["open"][i], q["high"][i], q["low"][i], q["close"][i]
            if None in (o, h, l, c): continue
            dg = 2 if c > 50 else 5 if c < 5 else 3
            rows.append([t, round(o, dg), round(h, dg), round(l, dg), round(c, dg)])
        if tf == "1h":   # also build 4h from 1h
            h4 = {}
            for row in rows:
                k = row[0] // 14400 * 14400
                if k not in h4: h4[k] = [k, row[1], row[2], row[3], row[4]]
                else: b = h4[k]; b[2] = max(b[2], row[2]); b[3] = min(b[3], row[3]); b[4] = row[4]
            json.dump(list(h4.values()), open(f"data/{name}_4h.json", "w"), separators=(",", ":"))
        json.dump(rows, open(f"data/{name}_{tf}.json", "w"), separators=(",", ":"))
        idx.setdefault(name, {})[tf] = [len(rows), rows[-1][0]]
        print(name, tf, len(rows), time.strftime("%Y-%m-%d %H:%M", time.gmtime(rows[-1][0])))
json.dump({"updated": int(time.time()), "symbols": idx}, open("data/index.json", "w"))
