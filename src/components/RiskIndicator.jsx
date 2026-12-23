import React from 'react';
import { AlertTriangle, TrendingUp, TrendingDown } from 'lucide-react';

export default function RiskIndicator({ stats }) {
  const defaultStats = { riskScore: 65, bullishPercent: 15, bearishPercent: 55 };
  const currentStats = stats || defaultStats;
  const {
    bullishPercent,
    bearishPercent,
    marketMode,
    twVix,
    usVix,
    macroStress,
    liquidityStress
  } = currentStats;

  // 1. 純粹 NLP 財經新聞情緒指數 (0~100，>50 偏多、<50 偏空)
  const nlpIndex = Math.max(5, Math.min(95, Math.round(50 + (bullishPercent * 0.5) - (bearishPercent * 0.5))));

  // 2. 修正後 VIX 恐慌換算分數 (金融常識校準：VIX 12→90分、18→58分、20→48分、23.5→30分、28+→6分)
  const activeVixRaw = marketMode === 'TW' ? twVix : usVix;
  const parsedVix = parseFloat(activeVixRaw);
  const vixScore = !isNaN(parsedVix)
    ? Math.max(5, Math.min(95, Math.round(100 - ((parsedVix - 10) * 5.2))))
    : 50;

  // 3. 整合 Gen 31 總經與聯準會流動性防禦分數（壓力越高，多頭分數越低，杜絕上下打架）
  const hasGen31Macro = typeof macroStress === 'number' && typeof liquidityStress === 'number';
  const macroHealthScore = hasGen31Macro
    ? Math.max(5, Math.min(95, Math.round(100 - (macroStress * 0.4 + liquidityStress * 0.6))))
    : null;

  let indexScore = hasGen31Macro
    ? Math.round((nlpIndex * 0.30) + (vixScore * 0.35) + (macroHealthScore * 0.35))
    : Math.round((nlpIndex * 0.45) + (vixScore * 0.55));

  // 憲法防呆封頂：當 VIX >= 22 或 Gen 31 流動性緊縮 >= 70 或總經壓力 >= 60 時，強制禁出「偏多操作」誤導訊號
  const isHighAlertRegime = (!isNaN(parsedVix) && parsedVix >= 22) || (hasGen31Macro && (liquidityStress >= 70 || macroStress >= 60));
  if (isHighAlertRegime && indexScore > 45) {
    indexScore = 45;
  }

  const title = '綜合多空預測模型 (Gen 32 同步校準)';
  const vixLabel = marketMode === 'TW' ? 'TW VIX' : 'CBOE VIX';
  const accentColor = marketMode === 'TW' ? 'var(--accent-red)' : 'var(--accent-blue)';

  const activeEngineLabel = (
    <div style={{ marginTop: '16px', fontSize: '12px', color: 'var(--text-secondary)', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px', alignItems: 'center' }}>
      <span>哨兵 NLP: <strong style={{ color: '#fff' }}>{nlpIndex}</strong></span>
      <span style={{ color: accentColor }}>⚡</span>
      <span>{vixLabel}: <strong style={{ color: '#fff' }}>{activeVixRaw}</strong> (轉換: <strong style={{ color: '#fff' }}>{vixScore}</strong>)</span>
      {hasGen31Macro && (
        <>
          <span style={{ color: accentColor }}>⚡</span>
          <span>總經健康度: <strong style={{ color: '#fff' }}>{macroHealthScore}</strong></span>
        </>
      )}
    </div>
  );

  let statusColor = 'var(--text-secondary)';
  let statusLabel = '盤整觀望 (Neutral)';
  let pulseAnimation = 'none';
  let Icon = AlertTriangle;

  if (indexScore >= 65) {
    statusColor = 'var(--accent-red)';
    statusLabel = '順勢看多 (Strong Bullish)';
    pulseAnimation = 'pulse-red';
    Icon = TrendingUp;
  } else if (indexScore >= 55) {
    statusColor = 'var(--accent-red)';
    statusLabel = '謹慎偏多 (Bullish)';
    pulseAnimation = 'pulse-red';
    Icon = TrendingUp;
  } else if (indexScore <= 35) {
    statusColor = 'var(--accent-green)';
    statusLabel = '高度防守・偏空警戒 (Defensive Bearish)';
    pulseAnimation = 'pulse-green';
    Icon = TrendingDown;
  } else if (indexScore <= 45) {
    statusColor = 'var(--accent-green)';
    statusLabel = '審慎防守・憲法高現金水位 (Cautious Bearish)';
    pulseAnimation = 'pulse-green';
    Icon = TrendingDown;
  }

  return (
    <div className="glass-panel" style={{ gridColumn: 'span 4', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '320px' }}>
      <h2 className="text-xl" style={{ marginBottom: '16px', color: 'var(--text-secondary)' }}>{title}</h2>

      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '20px 0' }}>
        <div style={{ position: 'absolute', inset: -20, borderRadius: '50%', background: `radial-gradient(circle, ${statusColor}30 0%, transparent 70%)`, animation: `${pulseAnimation} 2s infinite` }}></div>
        <Icon color={statusColor} size={48} style={{ marginRight: '16px', zIndex: 1 }} />
        <span className="risk-number" style={{ fontSize: '72px', fontWeight: 'bold', color: statusColor, textShadow: `0 0 20px ${statusColor}`, zIndex: 1 }}>{indexScore}%</span>
      </div>

      <div style={{
        marginTop: '24px',
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        background: `${statusColor}15`,
        padding: '12px 20px',
        borderRadius: '8px',
        border: `1px solid ${statusColor}40`
      }}>
        <Icon color={statusColor} size={24} />
        <span style={{ color: 'var(--text-primary)', fontWeight: '600' }}>{statusLabel}</span>
      </div>

      {activeEngineLabel}
    </div>
  );
}
