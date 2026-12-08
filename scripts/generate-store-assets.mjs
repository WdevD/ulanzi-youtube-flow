/*
 * Render the plugin icon and the Community Store cover with Chrome.
 * Keeps the marketing art reproducible and free of real user data.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN = path.join(ROOT, "com.ulanzi.YouTubeFlow.ulanziPlugin");
const CHROME =
  process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const iconSvg = (size = 512) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0f172a"/>
      <stop offset="1" stop-color="#1e293b"/>
    </linearGradient>
    <linearGradient id="red" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ff5a6e"/>
      <stop offset="1" stop-color="#e11d48"/>
    </linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#000" flood-opacity=".35"/>
    </filter>
  </defs>
  <rect width="512" height="512" rx="116" fill="url(#bg)"/>
  <rect x="5" y="5" width="502" height="502" rx="111" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="2"/>
  <path d="M62 332 C148 244 218 398 304 300 S414 210 454 252"
        fill="none" stroke="#38bdf8" stroke-width="20" stroke-linecap="round" opacity=".48"/>
  <rect x="126" y="126" width="260" height="260" rx="78" fill="url(#red)" filter="url(#shadow)"/>
  <path d="M224 194 L344 256 L224 318 Z" fill="#fff"/>
  <circle cx="126" cy="126" r="9" fill="#38bdf8" opacity=".75"/>
  <circle cx="386" cy="386" r="9" fill="#38bdf8" opacity=".75"/>
</svg>`;

const iconHtml = (size) => `<!doctype html>
<html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: ${size}px; height: ${size}px; overflow: hidden; background: transparent; }
  svg { display: block; width: ${size}px; height: ${size}px; }
</style></head><body>${iconSvg(size)}</body></html>`;

const coverHtml = () => `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #e7eaf0;
    background:
      radial-gradient(900px 420px at 82% 4%, rgba(56,189,248,.20), transparent 60%),
      radial-gradient(700px 480px at 6% 96%, rgba(225,29,72,.16), transparent 62%),
      linear-gradient(135deg, #0b1220 0%, #111827 58%, #0f172a 100%);
    position: relative;
  }
  .grid {
    position: absolute; inset: 0;
    background-image: linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px),
                      linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px);
    background-size: 48px 48px;
    mask-image: radial-gradient(circle at 50% 40%, #000 30%, transparent 75%);
  }
  .wrap { position: relative; display: flex; align-items: center; height: 100%; padding: 0 84px; gap: 52px; }
  .left { flex: 1; min-width: 0; }
  .brand { display: flex; align-items: center; gap: 22px; margin-bottom: 26px; }
  .icon { width: 132px; height: 132px; flex: 0 0 132px; filter: drop-shadow(0 18px 30px rgba(0,0,0,.35)); }
  .kicker {
    display: inline-flex; align-items: center; gap: 8px;
    padding: 7px 12px; border-radius: 999px;
    background: rgba(56,189,248,.10); border: 1px solid rgba(56,189,248,.28);
    color: #bae6fd; font-size: 13px; font-weight: 650; letter-spacing: .08em; text-transform: uppercase;
  }
  h1 { margin: 0; font-size: 76px; line-height: .98; letter-spacing: -.035em; font-weight: 760; }
  .sub { margin: 18px 0 0; font-size: 24px; line-height: 1.35; color: #aeb9ca; max-width: 610px; }
  .chips { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 28px; }
  .chip {
    padding: 9px 13px; border-radius: 10px; font-size: 14px; color: #dbeafe;
    background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.10);
  }
  .footer { margin-top: 30px; color: #7f8ea6; font-size: 13px; letter-spacing: .02em; }
  .right { width: 340px; flex: 0 0 340px; display: flex; justify-content: center; }
  .key {
    width: 270px; height: 330px; border-radius: 34px; padding: 22px;
    background: linear-gradient(180deg, #1d2637, #131a28);
    border: 1px solid rgba(255,255,255,.12);
    box-shadow: 0 30px 70px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.08);
    display: flex; flex-direction: column; justify-content: space-between;
    transform: rotate(-4deg);
  }
  .key-top { display: flex; align-items: center; justify-content: space-between; color: #8ea0b9; font-size: 12px; letter-spacing: .06em; text-transform: uppercase; }
  .live { display: inline-flex; align-items: center; gap: 6px; color: #fca5a5; }
  .live i { width: 8px; height: 8px; border-radius: 50%; background: #f43f5e; box-shadow: 0 0 0 4px rgba(244,63,94,.16); }
  .art {
    height: 170px; border-radius: 20px; display: flex; align-items: center; justify-content: center;
    background: radial-gradient(120px 100px at 50% 40%, rgba(56,189,248,.18), transparent 70%), #0b1220;
    border: 1px solid rgba(255,255,255,.07);
  }
  .play { width: 92px; height: 92px; border-radius: 28px; background: linear-gradient(145deg, #ff5a6e, #e11d48); display: flex; align-items: center; justify-content: center; box-shadow: 0 16px 30px rgba(225,29,72,.35); }
  .play:after { content: ""; width: 0; height: 0; border-top: 20px solid transparent; border-bottom: 20px solid transparent; border-left: 30px solid #fff; margin-left: 8px; }
  .key-bottom { display: flex; align-items: center; justify-content: space-between; }
  .new { padding: 8px 12px; border-radius: 10px; background: rgba(56,189,248,.13); color: #7dd3fc; border: 1px solid rgba(56,189,248,.25); font-size: 13px; font-weight: 650; }
  .knob { width: 54px; height: 54px; border-radius: 50%; background: conic-gradient(from 210deg, #334155, #64748b, #334155); border: 1px solid rgba(255,255,255,.18); box-shadow: inset 0 0 0 10px #0d1422; }
</style></head><body>
  <div class="grid"></div>
  <div class="wrap">
    <div class="left">
      <div class="brand">
        ${iconSvg(132).replace('class="', 'class="icon ')}
        <div>
          <div class="kicker">Ulanzi Studio plugin</div>
          <h1>YouTube Flow</h1>
        </div>
      </div>
      <p class="sub">Your channels on Ulanzi Studio keys and knobs — unwatched counts, LIVE status, hubs and quality automation.</p>
      <div class="chips">
        <span class="chip">Unwatched</span>
        <span class="chip">LIVE</span>
        <span class="chip">Hubs</span>
        <span class="chip">Knob browsing</span>
        <span class="chip">Quality automation</span>
      </div>
      <div class="footer">Open source · Ulanzi Community Store</div>
    </div>
    <div class="right">
      <div class="key">
        <div class="key-top"><span>Channel</span><span class="live"><i></i>LIVE</span></div>
        <div class="art"><div class="play"></div></div>
        <div class="key-bottom"><span class="new">12 New</span><span class="knob"></span></div>
      </div>
    </div>
  </div>
</body></html>`;

function render(html, output, width, height) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ytflow-asset-"));
  const file = path.join(tmp, "page.html");
  fs.writeFileSync(file, html);

  return new Promise((resolve, reject) => {
    const chrome = spawn(
      CHROME,
      [
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        "--force-device-scale-factor=1",
        `--window-size=${width},${height}`,
        `--screenshot=${output}`,
        `file://${file}`
      ],
      { stdio: "ignore" }
    );

    chrome.on("error", reject);
    chrome.on("exit", (code) => {
      try {
        fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
      } catch (_) {}

      if (code === 0 && fs.existsSync(output)) {
        resolve();
      } else {
        reject(new Error(`Chrome exited with ${code}`));
      }
    });
  });
}

async function main() {
  fs.mkdirSync(path.join(ROOT, "resources"), { recursive: true });

  await render(iconHtml(512), path.join(PLUGIN, "resources", "icon.png"), 512, 512);
  console.log("saved com.ulanzi.YouTubeFlow.ulanziPlugin/resources/icon.png");

  await render(coverHtml(), path.join(ROOT, "resources", "cover.png"), 1200, 630);
  console.log("saved resources/cover.png");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
