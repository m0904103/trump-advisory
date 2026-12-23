import React, { useState, useEffect, useRef } from 'react';
import './App.css';
import RiskIndicator from './components/RiskIndicator';
import SentimentMeter from './components/SentimentMeter';
import LiveFeed from './components/LiveFeed';
import SectorImpact from './components/SectorImpact';
import BacktestTracker from './components/BacktestTracker';
import NouTrumpMacroPanel from './components/NouTrumpMacroPanel';
import { Activity } from 'lucide-react';

const GEN31_STATUS_URL = 'https://m0904103.github.io/q_quant_888/gen31_rsi_status.json';

function cleanHeadline(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/([,;?\!])([A-Za-z0-9])/g, '$1 $2')
    .replace(/(\))([A-Za-z0-9])/g, '$1 $2')
    .replace(/([a-z])(\()/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatTimeAge(tsStr) {
  if (!tsStr) return { ageText: '未知時間', stale: true };
  const norm = String(tsStr).trim().replace(' ', 'T') + '+08:00';
  const d = new Date(norm);
  if (Number.isNaN(d.getTime())) return { ageText: '時間格式異常', stale: false };
  const mins = Math.max(0, Math.floor((Date.now() - d.getTime()) / 60000));
  const stale = mins > 24 * 60;
  if (mins < 60) return { ageText: `${mins} 分鐘前`, stale };
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return { ageText: `${hrs} 小時前`, stale };
  const days = Math.floor(hrs / 24);
  return { ageText: `${days} 天前`, stale };
}

function App() {
  const [globalStats, setGlobalStats] = useState({
    riskScore: 65,
    bullishPercent: 15,
    bearishPercent: 55,
    neutralPercent: 30,
    hotSector: 'general',
    marketMode: 'US',
    macroStress: null,
    liquidityStress: null,
    macroRegime: null
  });

  const [marketMode, setMarketMode] = useState('US');
  const activeModeRef = useRef('US');
  const [newsFeeds, setNewsFeeds] = useState([]);
  const [apiStatus, setApiStatus] = useState('等待連線...');

  const [twVix, setTwVix] = useState('28.25');
  const [usVix, setUsVix] = useState('17.35');

  const analyzeSentiment = (text, presetLevel = null) => {
    const lowerText = (text || '').toLowerCase();

    // 若已由 Gen 31 24H 核彈哨兵標記為 RED_NUKE，直接強制判定強烈看空
    if (presetLevel === 'RED_NUKE') {
      return {
        type: 'analysis-down',
        label: '🔴 核彈看空 (Bearish Alert)',
        score: -5,
        topics: ['finance'],
        matchedKeywords: [{ word: 'RED_NUKE', type: 'bearish' }]
      };
    }

    // 強烈看空字眼 (銀行倒閉、暴跌、裁員、系統性風險、川普關稅)
    const strongBearish = [
      'war', 'crash', 'crashes', 'crisis', 'panic', 'collapse', 'collapses',
      'missile', 'attack', 'sanction', 'sanctions', 'emergency', 'tariff', 'tariffs',
      'trade war', 'recession', 'bankrupt', 'bankruptcy', 'default', 'plunge', 'plunges',
      'bank failure', 'seized', 'shut', 'layoff', 'layoffs', 'cut jobs', 'job cuts', 'cuts jobs'
    ];
    // 一般看空字眼 (包含動詞複數型態，避免 falls/drops 漏判)
    const bearish = [
      'down', 'drop', 'drops', 'fall', 'falls', 'decline', 'declines', 'slump', 'slumps',
      'tumble', 'tumbles', 'fear', 'risk', 'bear', 'bearish', 'sell', 'selloff', 'loss', 'losses',
      'tension', 'threat', 'rate hike', 'hike', 'ban', 'miss', 'misses', 'dive', 'weak',
      'downgrade', 'lawsuit', 'probe', 'halts', 'halt', 'warn', 'warns', 'warning', 'bust'
    ];
    // 嚴格看多字眼 (移除易誤判的 cut / crypto / bitcoin / deal)
    const bullish = [
      'rally', 'rallies', 'surge', 'surges', 'soar', 'soars', 'jump', 'jumps', 'climb', 'climbs',
      'beat', 'beats', 'outperform', 'upgrade', 'upgrades', 'rate cut', 'optimism', 'ceasefire',
      'breakout', 'bullish', 'boom', 'record high', 'all-time high', 'strong earnings', 'raises guidance'
    ];

    let score = 0;
    const topics = [];
    const matchedKeywords = [];

    const checkTopic = (regex, category) => {
      const match = lowerText.match(regex);
      if (match) {
        topics.push(category);
        matchedKeywords.push({ word: match[0], type: 'neutral' });
      }
    };

    checkTopic(/\b(tech|apple|nvidia|nvda|chip|ai|software|microsoft|google|googl|amazon)\b/i, 'tech');
    checkTopic(/\b(oil|energy|gas|crude|saudi|opec|hormuz)\b/i, 'oil');
    checkTopic(/\b(gold|gld|silver|treasury|bond)\b/i, 'finance');
    checkTopic(/\b(bank|finance|fed|rate|yield|fomc)\b/i, 'finance');
    checkTopic(/\b(war|defense|military|missile|arms)\b/i, 'defense');

    const isNegated = (word) => {
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = lowerText.match(new RegExp(`\\b${escaped}\\b`, 'i'));
      if (!match) return false;
      const idx = match.index;
      const prefix = lowerText.substring(Math.max(0, idx - 18), idx);
      return /\b(not|no|never|dont|don't|doesn't|won't)\b/i.test(prefix);
    };

    const applyScore = (word, points, type) => {
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = lowerText.match(new RegExp(`\\b${escaped}\\b`, 'i'));
      if (match) {
        if (isNegated(word)) {
          score += (points * -0.5);
        } else {
          score += points;
          matchedKeywords.push({ word: match[0], type });
        }
      }
    };

    // 偵測「cut 10,000 jobs / cut ... jobs」等裁員句型
    if (/\bcut\b.{0,20}\bjobs?\b/i.test(lowerText) || /\bjobs?\b.{0,15}\bcut\b/i.test(lowerText)) {
      score -= 3;
      matchedKeywords.push({ word: 'cut jobs', type: 'bearish' });
    }

    // 總經通膨 / 殖利率上升 = 利空
    const isMacroInflation = /\b(pce|cpi|inflation|yield|yields|unemployment)\b/i.test(lowerText);
    if (isMacroInflation) {
      if (/\b(rise|rises|high|hot|surge|surges|jump|climb|spike)\b/i.test(lowerText)) score -= 2.5;
      if (/\b(cool|cools|drop|drops|fall|falls|decline)\b/i.test(lowerText)) score += 2.0;
    }

    strongBearish.forEach(word => applyScore(word, -3, 'bearish'));
    bearish.forEach(word => applyScore(word, -1.5, 'bearish'));
    bullish.forEach(word => applyScore(word, 1.5, 'bullish'));

    // 中文混合標題補判（因 Gen 31 哨兵同時含鉅亨網中文頭條）
    if (/[\u4e00-\u9fff]/.test(text)) {
      const twRes = analyzeSentimentTW(text, presetLevel);
      score += twRes.score;
      matchedKeywords.push(...twRes.matchedKeywords);
    }

    let result = { type: 'quote', label: '中立 (Neutral)', score, topics, matchedKeywords };
    if (score <= -1.5) result = { type: 'analysis-down', label: '看空 (Bearish)', score, topics, matchedKeywords };
    else if (score >= 1.5) result = { type: 'market-up', label: '看多 (Bullish)', score, topics, matchedKeywords };
    return result;
  };

  const analyzeSentimentTW = (text, presetLevel = null) => {
    if (presetLevel === 'RED_NUKE') {
      return {
        type: 'analysis-down',
        label: '🔴 核彈看空 (Bearish Alert)',
        score: -5,
        topics: ['finance_tw'],
        matchedKeywords: [{ word: '核彈警報', type: 'bearish' }]
      };
    }

    const strongBearish = [
      '崩盤', '暴跌', '跌停', '斷頭', '倒閉', '接管', '外資倒貨', '提款', '利空', '衰退',
      '地緣政治', '封鎖', '晶片禁令', '重挫', '砍單', '大逃殺', '風暴', '二次探底',
      '外資期貨空單', '血洗', '跳水', '殺盤', '大跌', '股災', '崩跌', '泡沫破滅', '黑天鵝', '關稅重擊'
    ];
    const bearish = [
      '跌', '賣超', '看壞', '下修', '看淡', '保守', '賣壓', '出脫', '走弱', '失利',
      '下挫', '裁員', '毒藥', '回檔', '修正', '探底', '疲軟', '熊市', '泡沫', '去槓桿',
      '震盪', '減碼', '懲罰', '拋售', '升息', '警鐘', '腰斬', '調查', '缺席', '風險'
    ];
    const bullish = [
      '漲', '創高', '買超', '看好', '紅盤', '爆發', '大賺', '漲停', '噴出', '強勁',
      '新高', '超乎預期', '回補', '軋空', '利多', '狂買', '停戰', '喊買', '牛市', '受惠', '買盤'
    ];

    let score = 0;
    const topics = [];
    const matchedKeywords = [];

    const checkTopicTW = (regex, topicName) => {
      const match = text.match(regex);
      if (match) {
        topics.push(topicName);
        matchedKeywords.push({ word: match[0], type: 'neutral' });
        return true;
      }
      return false;
    };

    if (!checkTopicTW(/聯發科|2454/i, 'semiconductor_2454') && !checkTopicTW(/台積電|2330/i, 'semiconductor_2330')) {
      checkTopicTW(/半導體|晶片/i, 'semiconductor_general');
    }
    checkTopicTW(/長榮|2603|陽明|2609|萬海|2615|航運|運價/i, 'shipping_general');
    checkTopicTW(/ai|伺服器|散熱|緯穎|廣達|奇鋐/i, 'ai_server_general');
    checkTopicTW(/金融|富邦|國泰|中信金|兆豐金|升息|降息/i, 'finance_tw');

    const isNegatedTW = (word) => {
      const idx = text.indexOf(word);
      if (idx === -1) return false;
      const prefix = text.substring(Math.max(0, idx - 5), idx);
      return /不|未|沒|否認|停止/.test(prefix);
    };

    const applyScoreTW = (word, points, type) => {
      if (text.includes(word)) {
        if (isNegatedTW(word)) score += (points * -0.5);
        else {
          score += points;
          matchedKeywords.push({ word, type });
        }
      }
    };

    strongBearish.forEach(word => applyScoreTW(word, -3, 'bearish'));
    bearish.forEach(word => applyScoreTW(word, -1.5, 'bearish'));
    bullish.forEach(word => applyScoreTW(word, 1.5, 'bullish'));

    let result = { type: 'quote', label: '中立 (Neutral)', score, topics, matchedKeywords };
    if (score <= -1.5) result = { type: 'analysis-down', label: '看空 (Bearish)', score, topics, matchedKeywords };
    else if (score >= 1.5) result = { type: 'market-up', label: '看多 (Bullish)', score, topics, matchedKeywords };
    return result;
  };

  const fetchGlobalData = async (mode) => {
    try {
      setApiStatus('同步 Gen 32 財經哨兵與總經...');
      let sentinelItems = [];
      let macroStress = null;
      let liquidityStress = null;
      let macroRegime = null;
      let gen31SyncTs = '';

      // 1. 優先讀取已上線的 Gen 31 24H 財經核彈哨兵（CNBC + 鉅亨網 + Yahoo + Google News，零 2023 過期舊聞）
      try {
        const gRes = await fetch(`${GEN31_STATUS_URL}?t=${Date.now()}`, { cache: 'no-store' });
        if (gRes.ok) {
          const gJson = await gRes.json();
          if (gJson.live_vix) setUsVix(String(Number(gJson.live_vix).toFixed(2)));
          if (gJson.snapshot?.tw_vix) setTwVix(String(Number(gJson.snapshot.tw_vix).toFixed(2)));
          gen31SyncTs = gJson.updated_at || '';
          const mg = gJson.macro_geopolitics || {};
          const ml = gJson.monetary_liquidity || {};
          macroStress = typeof mg.macro_stress_score === 'number' ? mg.macro_stress_score : null;
          liquidityStress = typeof ml.liquidity_stress_score === 'number' ? ml.liquidity_stress_score : null;
          macroRegime = mg.macro_regime || null;

          const ns = gJson.news_flash_sentinel || {};
          const reds = (ns.red_nuke_top || []).map(it => ({
            title: `[🔴 ${it.source || '核彈哨兵'}] ${cleanHeadline(it.title)}`,
            level: 'RED_NUKE',
            pubTime: it.published_at || it.pubDate || it.date || gen31SyncTs || ''
          }));
          const yellows = (ns.yellow_watch_top || []).map(it => ({
            title: `[🟡 ${it.source || '財經哨兵'}] ${cleanHeadline(it.title)}`,
            level: 'YELLOW_WATCH',
            pubTime: it.published_at || it.pubDate || it.date || gen31SyncTs || ''
          }));
          sentinelItems = [...reds, ...yellows];
        }
      } catch (e) {
        console.warn('Gen 31 sentinel fetch fallback:', e);
      }

      // 2. 補充財經 RSS（徹底移除已停更的 2023 CNN 舊 RSS）
      let extraItems = [];
      try {
        if (mode === 'TW') {
          const rssUrl = 'https://technews.tw/category/finance/feed/';
          const response = await fetch(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`);
          const rssJson = await response.json();
          extraItems = (rssJson.items || []).slice(0, 10).map(it => ({ title: `[科技新報] ${cleanHeadline(it.title)}`, level: null, pubTime: it.pubDate || '' }));
        } else {
          const cnbcUrl = 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664';
          const response = await fetch(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(cnbcUrl)}`);
          const rssJson = await response.json();
          extraItems = (rssJson.items || []).slice(0, 10).map(it => ({ title: `[CNBC Finance] ${cleanHeadline(it.title)}`, level: null, pubTime: it.pubDate || '' }));
        }
      } catch (e) {
        console.warn('Extra finance RSS fallback:', e);
      }

      const mergedItems = [...sentinelItems, ...extraItems];
      if (activeModeRef.current !== mode) return;

      if (mergedItems.length > 0) {
        setApiStatus('NLP 權重重構與總經共振校準中...');

        let totalBullish = 0;
        let totalBearish = 0;
        let totalNeutral = 0;
        let allTopics = [];

        const processedNews = mergedItems.map(item => {
          const sentiment = mode === 'TW'
            ? analyzeSentimentTW(item.title, item.level)
            : analyzeSentiment(item.title, item.level);

          if (sentiment.type === 'market-up') totalBullish++;
          else if (sentiment.type === 'analysis-down') totalBearish++;
          else totalNeutral++;

          allTopics = allTopics.concat(sentiment.topics);

          return {
            title: item.title,
            pubTime: item.pubTime || '',
            type: sentiment.type,
            sentimentLabel: sentiment.label,
            score: sentiment.score,
            matchedKeywords: sentiment.matchedKeywords
          };
        });

        const total = mergedItems.length;
        const bPct = Math.round((totalBullish / total) * 100);
        const bearPct = Math.round((totalBearish / total) * 100);
        const nPct = Math.max(0, 100 - bPct - bearPct);

        let hotSector = 'general';
        if (allTopics.length > 0) {
          const counts = {};
          allTopics.forEach(t => { counts[t] = (counts[t] || 0) + 1; });
          hotSector = Object.keys(counts).reduce((a, b) => (counts[a] > counts[b] ? a : b));
        }

        let newRisk = 25 + (bearPct * 0.75);
        if (macroStress !== null && liquidityStress !== null) {
          newRisk = Math.round((newRisk * 0.4) + (macroStress * 0.25) + (liquidityStress * 0.35));
        }
        newRisk = Math.min(Math.max(Math.round(newRisk), 5), 99);

        setGlobalStats({
          riskScore: newRisk,
          bullishPercent: bPct,
          bearishPercent: bearPct,
          neutralPercent: nPct,
          hotSector,
          marketMode: mode,
          macroStress,
          liquidityStress,
          macroRegime
        });

        setNewsFeeds(processedNews);
        const ageInfo = formatTimeAge(gen31SyncTs);
        setApiStatus(
          gen31SyncTs
            ? `Gen 32 資料截止 ${gen31SyncTs} (UTC+8｜距今 ${ageInfo.ageText})${ageInfo.stale ? ' ⚠️ 資料已過期' : ''}`
            : 'Gen 32 哨兵＋總經同步完成'
        );
      } else {
        setApiStatus('哨兵連線重試中...');
      }
    } catch (error) {
      setApiStatus('網路錯誤');
    }
  };

  useEffect(() => {
    activeModeRef.current = marketMode;
    fetchGlobalData(marketMode);
    const interval = setInterval(() => {
      fetchGlobalData(marketMode);
    }, 60000);
    return () => clearInterval(interval);
  }, [marketMode]);

  return (
    <div className="dashboard-container">
      <header className="header-container" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 className="title-glow">{marketMode === 'US' ? '川普投顧：全球政經風險預測終端機' : '護國神山：台股政經風險預測終端機'}</h1>
          <p className="text-muted" style={{ marginTop: '4px' }}>
            {marketMode === 'US'
              ? 'Global Macro & Geo-Risk Terminal • Gen 32 24H Sentinel (CNBC + 鉅亨網 + Yahoo + Google News)'
              : 'TAIEX Macro & Geo-Risk Terminal • Gen 32 Chinese Financial Sentinel (鉅亨網 + TechNews)'}
          </p>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px' }}>
          <button
            onClick={() => setMarketMode(prev => prev === 'US' ? 'TW' : 'US')}
            style={{
              background: marketMode === 'US' ? 'rgba(0, 210, 255, 0.1)' : 'rgba(0, 255, 136, 0.1)',
              border: marketMode === 'US' ? '1px solid rgba(0, 210, 255, 0.3)' : '1px solid rgba(0, 255, 136, 0.3)',
              color: marketMode === 'US' ? 'var(--accent-blue)' : 'var(--accent-green)',
              padding: '6px 12px',
              borderRadius: '8px',
              fontWeight: 'bold',
              cursor: 'pointer',
              transition: 'all 0.3s ease'
            }}
          >
            {marketMode === 'US' ? '🇺🇸 切換台股' : '🇹🇼 切換美股'}
          </button>

          {marketMode === 'TW' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(255, 60, 60, 0.15)', border: '1px solid var(--accent-red)', padding: '6px 12px', borderRadius: '8px', boxShadow: '0 0 10px rgba(255, 60, 60, 0.2)' }}>
              <span style={{ fontSize: '12px', color: 'var(--accent-red)', fontWeight: 'bold' }}>TAIEX VIX:</span>
              <input
                type="number"
                value={twVix}
                onChange={(e) => setTwVix(e.target.value)}
                style={{ width: '60px', background: 'transparent', border: 'none', color: '#fff', fontSize: '14px', fontWeight: 'bold', outline: 'none', textAlign: 'right' }}
                step="0.01"
              />
            </div>
          )}
          {marketMode === 'US' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(0, 210, 255, 0.15)', border: '1px solid var(--accent-blue)', padding: '6px 12px', borderRadius: '8px', boxShadow: '0 0 10px rgba(0, 210, 255, 0.2)' }}>
              <span style={{ fontSize: '12px', color: 'var(--accent-blue)', fontWeight: 'bold' }}>CBOE VIX:</span>
              <input
                type="number"
                value={usVix}
                onChange={(e) => setUsVix(e.target.value)}
                style={{ width: '60px', background: 'transparent', border: 'none', color: '#fff', fontSize: '14px', fontWeight: 'bold', outline: 'none', textAlign: 'right' }}
                step="0.01"
              />
            </div>
          )}

          <div className="status-badge pulse-green">
            <Activity size={16} />
            <span>連線正常 | {apiStatus}</span>
          </div>
        </div>
      </header>

      <main className="dashboard-grid">
        <NouTrumpMacroPanel />
        <RiskIndicator stats={{ ...globalStats, twVix, usVix, marketMode }} />
        <SentimentMeter stats={{ ...globalStats, marketMode }} />
        <LiveFeed incomingNews={newsFeeds} apiStatus={apiStatus} marketMode={marketMode} />
        <SectorImpact stats={{ ...globalStats, marketMode }} />
        <BacktestTracker marketMode={marketMode} />
      </main>

      <footer style={{ textAlign: 'center', padding: '24px', color: 'var(--text-secondary)', fontSize: '12px', borderTop: '1px solid var(--panel-border)', marginTop: '24px' }}>
        ⚠️ 免責聲明：本系統所有分析結果皆為開源財經新聞之大數據 NLP 綜合判定，僅供學術研究與概念展示，不構成任何真實投資建議。<br/>
        Data Source: {marketMode === 'US' ? 'Gen 32 24H Financial Sentinel (CNBC / 鉅亨網 / Yahoo Finance / Google News)' : 'Gen 32 中文財經哨兵 (鉅亨網 / TechNews 科技新報)'}
      </footer>
    </div>
  );
}

export default App;
