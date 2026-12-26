# AI SuperChart

เว็บแอปกราฟเทรด: SuperTrend, SMC (HH/HL, BOS/CHoCH, Order Block, FVG, Liquidity, BSL/SSL, Fibo OTE, Premium/Discount),
Elliott Wave และการทดสอบย้อนหลัง 4 ระบบ พร้อมคำอธิบายภาษาไทยเมื่อแตะโซนบนกราฟ

- **โหมด Live:** ทอง (PAXGUSDT), BTCUSDT, ETHUSDT จาก Binance อัปเดตทุก 5 วินาที ใช้ได้เมื่อเปิดจาก GitHub Pages
- **ข้อมูลย้อนหลัง:** XAUUSD, EURUSD, GBPUSD, USDJPY, BTC, Nasdaq, S&P 500, น้ำมัน ในโฟลเดอร์ `data/`
  อัปเดตอัตโนมัติทุกวันด้วย GitHub Actions (`.github/workflows/update-data.yml` เรียก `fetch.py`)
- **อัปโหลด CSV จาก MT5:** ใช้ราคาจากโบรกเกอร์ของคุณเอง
- **ผู้ช่วย AI:** ใช้ได้เฉพาะเมื่อเปิดแอปใน Claude

ไม่มีขั้นตอน build: เป็นไฟล์ HTML/JS ธรรมดา (`index.html`, `engines.js`, `chart.js`, `app.js`)

ผลทดสอบย้อนหลังไม่รับประกันอนาคต และไม่ใช่คำแนะนำการลงทุน
