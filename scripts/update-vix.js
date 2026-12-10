import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function fetchUsVix() {
  try {
    const res = await fetch('https://query1.finance.yahoo.com/v8/finance/chart/%5EVIX?interval=1d&range=1d', {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const meta = data.chart?.result?.[0]?.meta;
    const price = meta?.regularMarketPrice || meta?.chartPreviousClose;
    if (price) {
      return parseFloat(price).toFixed(2);
    }
  } catch (err) {
    console.error('Failed to fetch US VIX:', err.message);
  }
  return null;
}

async function fetchTaiexData() {
  try {
    const res = await fetch('https://query1.finance.yahoo.com/v8/finance/chart/%5ETWII?interval=1d&range=1d', {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const meta = data.chart?.result?.[0]?.meta;
    if (meta) {
      const current = meta.regularMarketPrice;
      const prev = meta.chartPreviousClose;
      const pctChange = ((current - prev) / prev) * 100;
      return { current, prev, pctChange };
    }
  } catch (err) {
    console.error('Failed to fetch TAIEX:', err.message);
  }
  return null;
}

async function main() {
  try {
    console.log('--- VIX & TAIEX Auto-Update Process ---');
    const usVixFetched = await fetchUsVix();
    const taiexData = await fetchTaiexData();

    console.log(`Fetched US VIX: ${usVixFetched}`);
    if (taiexData) {
      console.log(`Fetched TAIEX Index: ${taiexData.current} (Change: ${taiexData.pctChange.toFixed(2)}%)`);
    }

    const appJsxPath = path.join(__dirname, '../src/App.jsx');
    let content = fs.readFileSync(appJsxPath, 'utf8');

    // Read existing TW VIX from useState('XX.XX')
    const twMatch = content.match(/useState\('(\d+\.\d+)'\);\s*\/\/\s*twVix|const \[twVix,\s*setTwVix\]\s*=\s*useState\('(\d+\.\d+)'\)/);
    let currentTwVix = twMatch ? parseFloat(twMatch[1] || twMatch[2]) : 28.25;

    // Try fetching real TW VIX from q_quant_888 live_portfolio.json first
    let formattedTwVix = null;
    try {
      const qRes = await fetch('https://m0904103.github.io/q_quant_888/live_portfolio.json?t=' + Date.now());
      if (qRes.ok) {
        const qJson = await qRes.json();
        const realTwVix = qJson?.market_regime?.tw_vix || qJson?.indices?.['台指VIX (波動率)']?.close;
        if (realTwVix) formattedTwVix = Number(realTwVix).toFixed(2);
      }
    } catch (e) {}

    if (!formattedTwVix) {
      let newTwVix = currentTwVix;
      if (taiexData && taiexData.pctChange !== 0) {
        const vixAdjustment = -taiexData.pctChange * 1.5;
        newTwVix = Math.max(15, Math.min(60, currentTwVix + vixAdjustment));
      }
      formattedTwVix = newTwVix.toFixed(2);
    }
    console.log(`Computed/Fetched TW VIX: ${formattedTwVix}`);

    // Replace TW VIX & US VIX useState values in App.jsx
    content = content.replace(
      /(const \[twVix,\s*setTwVix\]\s*=\s*useState\(')\d+\.\d+('\);)/,
      `$1${formattedTwVix}$2`
    );
    if (usVixFetched) {
      content = content.replace(
        /(const \[usVix,\s*setUsVix\]\s*=\s*useState\(')\d+\.\d+('\);)/,
        `$1${usVixFetched}$2`
      );
    }

    fs.writeFileSync(appJsxPath, content, 'utf8');
    console.log('App.jsx updated successfully!');
  } catch (err) {
    console.error('Auto-update script error:', err);
  }
}

main();
