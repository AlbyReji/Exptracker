import { formatCurrency } from '../utils/format';

const CHART_COLORS = [
  '#4f46e5',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#64748b',
  '#0ea5e9',
  '#ec4899',
];

function getRecentMonths(count = 6) {
  const months = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const label = d.toLocaleString('en-US', { month: 'short' });
    months.push({ key: `${yyyy}-${mm}`, label });
  }
  return months;
}

function getNiceCeiling(rawMax) {
  if (rawMax <= 0) return 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const normalized = rawMax / magnitude;
  let step;
  if (normalized <= 1) step = 1;
  else if (normalized <= 2) step = 2;
  else if (normalized <= 4) step = 4;
  else if (normalized <= 5) step = 5;
  else if (normalized <= 8) step = 8;
  else step = 10;
  return Math.max(4, step * magnitude);
}

export function CashFlowTrendChart({ transactions, currency }) {
  const months = getRecentMonths(6);

  const series = months.map((m) => {
    const monthTx = transactions.filter((t) => (t.date || '').startsWith(m.key));
    const income = monthTx
      .filter((t) => t.type === 'Income')
      .reduce((s, t) => s + t.amount, 0);
    const expense = monthTx
      .filter((t) => t.type === 'Expense')
      .reduce((s, t) => s + t.amount, 0);
    return { ...m, income, expense };
  });

  const rawMax = Math.max(0, ...series.map((s) => Math.max(s.income, s.expense)));

  if (rawMax === 0) {
    return (
      <div className="empty-state" style={{ padding: '2.5rem 1rem' }}>
        <p>No cash flow data recorded for the last 6 months.</p>
      </div>
    );
  }

  const maxVal = getNiceCeiling(rawMax);
  const chartHeight = 175;
  const groupWidth = 74;
  const barWidth = 22;
  const barGap = 6;
  const startX = 52;
  const svgWidth = startX + series.length * groupWidth + 16;

  const formatAxis = (val) => {
    if (val >= 100000) return `${(val / 100000).toFixed(1).replace(/\.0$/, '')}L`;
    if (val >= 1000) return `${(val / 1000).toFixed(1).replace(/\.0$/, '')}k`;
    return `${Math.round(val)}`;
  };

  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${svgWidth} ${chartHeight + 36}`}
        className="svg-chart"
        role="img"
        aria-label="Cash Flow Trend: Income vs Expenses"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = chartHeight - ratio * (chartHeight - 18);
          return (
            <g key={ratio}>
              <line
                x1="44"
                x2={svgWidth - 8}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeOpacity="0.08"
                strokeDasharray={ratio === 0 ? undefined : '4 4'}
              />
              <text x="38" y={y + 4} textAnchor="end" className="chart-tick-label">
                {formatAxis(maxVal * ratio)}
              </text>
            </g>
          );
        })}

        {series.map((item, idx) => {
          const xBase = startX + idx * groupWidth + 10;
          const incH = item.income > 0 ? Math.max(4, (item.income / maxVal) * (chartHeight - 22)) : 3;
          const expH =
            item.expense > 0 ? Math.max(4, (item.expense / maxVal) * (chartHeight - 22)) : 3;

          return (
            <g key={item.key}>
              <rect
                x={xBase}
                y={chartHeight - incH}
                width={barWidth}
                height={incH}
                rx="6"
                fill="#10b981"
                opacity={item.income > 0 ? 0.95 : 0.18}
              >
                <title>{`${item.label} Income: ${formatCurrency(item.income, currency)}`}</title>
              </rect>
              <rect
                x={xBase + barWidth + barGap}
                y={chartHeight - expH}
                width={barWidth}
                height={expH}
                rx="6"
                fill="#4f46e5"
                opacity={item.expense > 0 ? 0.95 : 0.18}
              >
                <title>{`${item.label} Expenses: ${formatCurrency(item.expense, currency)}`}</title>
              </rect>
              <text
                x={xBase + barWidth + barGap / 2}
                y={chartHeight + 22}
                textAnchor="middle"
                className="chart-axis-label"
              >
                {item.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function BreakdownDoughnutChart({ entries, total, centerLabel, currency, emptyText }) {
  if (total <= 0 || entries.length === 0) {
    return (
      <div className="empty-state" style={{ padding: '2rem 1rem' }}>
        <p>{emptyText}</p>
      </div>
    );
  }

  const size = 168;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 60;
  const strokeWidth = 22;
  const circumference = 2 * Math.PI * radius;

  let accumulated = 0;

  return (
    <div className="doughnut-layout doughnut-vertical">
      <div className="doughnut-svg-wrap" style={{ width: size, height: size }}>
        <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={centerLabel}>
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.08"
            strokeWidth={strokeWidth}
          />
          {entries.map(([label, val], idx) => {
            const fraction = val / total;
            const dash = Math.max(0, fraction * circumference - 2);
            const offset = -accumulated * circumference;
            accumulated += fraction;
            return (
              <circle
                key={label}
                cx={cx}
                cy={cy}
                r={radius}
                fill="none"
                stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={offset}
                transform={`rotate(-90 ${cx} ${cy})`}
              />
            );
          })}
        </svg>
        <div className="doughnut-center">
          <strong>{formatCurrency(total, currency)}</strong>
          <span className="muted" style={{ fontSize: '0.7rem' }}>
            {centerLabel}
          </span>
        </div>
      </div>

      <div className="doughnut-legend">
        {entries.slice(0, 5).map(([label, val], idx) => {
          const pct = Math.round((val / total) * 100);
          return (
            <div key={label} className="legend-row">
              <span
                className="legend-dot"
                style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
              />
              <span className="legend-label">
                {label} <span className="muted">· {pct}%</span>
              </span>
              <span className="legend-val">{formatCurrency(val, currency)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
