import { formatCurrency } from '../utils/format';

export function CurrentVsSimulatedBarChart({ baseline, simulated, currency }) {
  const groups = [
    { label: 'Income', cur: baseline.totalMonthlyIncome, sim: simulated.totalMonthlyIncome },
    { label: 'Expenses', cur: baseline.totalMonthlyExpenses, sim: simulated.totalMonthlyExpenses },
    { label: 'Debt/EMI', cur: baseline.totalMonthlyDebt, sim: simulated.totalMonthlyDebt },
    {
      label: 'Balance',
      cur: Math.max(0, baseline.remainingMonthlyBalance),
      sim: Math.max(0, simulated.remainingMonthlyBalance),
    },
  ];

  const maxVal = Math.max(1, ...groups.flatMap((g) => [g.cur, g.sim]));
  if (groups.every((g) => g.cur === 0 && g.sim === 0)) {
    return (
      <div className="empty-state" style={{ padding: '2rem 1rem' }}>
        <p>Enter income or expenses to compare current vs. simulated cash flow.</p>
      </div>
    );
  }

  const h = 155;
  const barW = 24;
  const pairGap = 6;
  const groupW = 92;
  const startX = 24;
  const svgW = startX + groups.length * groupW + 16;

  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${svgW} ${h + 34}`}
        className="svg-chart"
        role="img"
        aria-label="Current vs Simulated cash flow bar chart"
      >
        {[0.25, 0.5, 0.75, 1].map((r) => {
          const y = h - r * (h - 18);
          return (
            <line
              key={r}
              x1="12"
              x2={svgW - 12}
              y1={y}
              y2={y}
              stroke="currentColor"
              strokeOpacity="0.08"
              strokeDasharray="4 4"
            />
          );
        })}

        {groups.map((g, idx) => {
          const x = startX + idx * groupW + 12;
          const curH = g.cur > 0 ? Math.max(4, (g.cur / maxVal) * (h - 22)) : 3;
          const simH = g.sim > 0 ? Math.max(4, (g.sim / maxVal) * (h - 22)) : 3;
          return (
            <g key={g.label}>
              <rect
                x={x}
                y={h - curH}
                width={barW}
                height={curH}
                rx="5"
                fill="#94a3b8"
                opacity="0.75"
              >
                <title>{`Current ${g.label}: ${formatCurrency(g.cur, currency)}`}</title>
              </rect>
              <rect
                x={x + barW + pairGap}
                y={h - simH}
                width={barW}
                height={simH}
                rx="5"
                fill="#4f46e5"
                opacity="0.92"
              >
                <title>{`Simulated ${g.label}: ${formatCurrency(g.sim, currency)}`}</title>
              </rect>
              <text
                x={x + barW + pairGap / 2}
                y={h + 20}
                textAnchor="middle"
                className="chart-axis-label"
              >
                {g.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function SavingsProjectionLineChart({ projection, currency }) {
  if (!projection || projection.length < 2) return null;
  const allVals = projection.flatMap((p) => [p.balance, p.targetCumulative]);
  const maxVal = Math.max(1, ...allVals);
  const minVal = Math.min(0, ...allVals);
  const span = Math.max(1, maxVal - minVal);

  const w = 380;
  const h = 155;
  const padX = 16;
  const padY = 16;
  const usableW = w - padX * 2;
  const usableH = h - padY * 2;

  const toX = (idx) => padX + (idx / (projection.length - 1)) * usableW;
  const toY = (val) => padY + ((maxVal - val) / span) * usableH;

  const balPath = projection
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.balance).toFixed(1)}`)
    .join(' ');
  const targetPath = projection
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.targetCumulative).toFixed(1)}`
    )
    .join(' ');
  const zeroY = toY(0);
  const areaPath = `${balPath} L ${toX(projection.length - 1).toFixed(1)} ${zeroY.toFixed(
    1
  )} L ${toX(0).toFixed(1)} ${zeroY.toFixed(1)} Z`;

  const last = projection[projection.length - 1];
  const isNegativeEnd = last.balance < 0;

  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${w} ${h + 24}`}
        className="svg-chart"
        role="img"
        aria-label="Monthly savings projection line chart"
      >
        <defs>
          <linearGradient id="simSavGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={isNegativeEnd ? '#e11d48' : '#10b981'} stopOpacity="0.28" />
            <stop offset="100%" stopColor={isNegativeEnd ? '#e11d48' : '#10b981'} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        <line
          x1={padX}
          x2={w - padX}
          y1={zeroY}
          y2={zeroY}
          stroke="currentColor"
          strokeOpacity="0.16"
        />

        <path d={areaPath} fill="url(#simSavGrad)" />
        <path
          d={targetPath}
          fill="none"
          stroke="#6366f1"
          strokeWidth="1.8"
          strokeDasharray="5 4"
        />
        <path
          d={balPath}
          fill="none"
          stroke={isNegativeEnd ? '#e11d48' : '#10b981'}
          strokeWidth="2.4"
        />

        <text x={padX} y={h + 16} className="chart-tick-label">
          Month 0
        </text>
        <text x={w - padX} y={h + 16} textAnchor="end" className="chart-tick-label">
          Month {last.month} ({formatCurrency(last.balance, currency)})
        </text>
      </svg>
    </div>
  );
}

export function DebtRepaymentProjectionChart({ projection, currency }) {
  if (!projection || projection.length < 2) return null;
  const maxVal = Math.max(1, projection[0]?.remainingCommitment || 0);
  if ((projection[0]?.remainingCommitment || 0) === 0) {
    return (
      <div className="empty-state" style={{ padding: '2rem 1rem' }}>
        <p>No monthly EMI or debt commitments in this scenario.</p>
      </div>
    );
  }

  const w = 380;
  const h = 155;
  const padX = 16;
  const padY = 16;
  const usableW = w - padX * 2;
  const usableH = h - padY * 2;

  const toX = (idx) => padX + (idx / (projection.length - 1)) * usableW;
  const toY = (val) => padY + (1 - val / maxVal) * usableH;

  const linePath = projection
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.remainingCommitment).toFixed(1)}`
    )
    .join(' ');
  const areaPath = `${linePath} L ${toX(projection.length - 1).toFixed(1)} ${h - padY} L ${toX(
    0
  ).toFixed(1)} ${h - padY} Z`;

  const last = projection[projection.length - 1];

  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${w} ${h + 24}`}
        className="svg-chart"
        role="img"
        aria-label="Debt repayment projection chart"
      >
        <defs>
          <linearGradient id="simDebtGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.03" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill="url(#simDebtGrad)" />
        <path d={linePath} fill="none" stroke="#f59e0b" strokeWidth="2.4" />
        <text x={padX} y={h + 16} className="chart-tick-label">
          Total: {formatCurrency(projection[0].remainingCommitment, currency)}
        </text>
        <text x={w - padX} y={h + 16} textAnchor="end" className="chart-tick-label">
          Paid by Mo {last.month}: {formatCurrency(last.cumulativePaid, currency)}
        </text>
      </svg>
    </div>
  );
}

export function EmiRatioIndicator({ emiRatio, debtRatio }) {
  const clamped = Math.min(100, Math.max(0, emiRatio));
  const status =
    emiRatio === 0
      ? { label: 'No EMI Load', cls: 'done' }
      : emiRatio <= 30
      ? { label: 'Healthy (≤ 30%)', cls: 'done' }
      : emiRatio <= 45
      ? { label: 'Moderate (31–45%)', cls: 'pending' }
      : { label: 'High Load (> 45%)', cls: 'urgent' };

  return (
    <div className="ratio-indicator">
      <div className="breakdown-row">
        <span className="strong">EMI-to-Income Ratio: {emiRatio}%</span>
        <span className={`status-badge ${status.cls}`}>{status.label}</span>
      </div>
      <div className="ratio-gauge-track" aria-label={`EMI to income ratio ${emiRatio}%`}>
        <div
          className={`ratio-gauge-fill ${
            emiRatio > 45 ? 'danger' : emiRatio > 30 ? 'amber' : 'emerald'
          }`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <div className="emi-progress-meta">
        <span>0%</span>
        <span>30% Benchmark</span>
        <span>Total Debt-to-Income: {debtRatio}%</span>
      </div>
    </div>
  );
}
