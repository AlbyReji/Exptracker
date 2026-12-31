import { ArrowUpRight, CreditCard, Landmark, Receipt, TrendingUp, Wallet } from 'lucide-react';
import { formatCurrency } from '../utils/format';

export default function SummaryCards({ transactions, emis, debts, currency }) {
  const totalIncome = transactions
    .filter((t) => t.type === 'Income')
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

  const totalExpenses = transactions
    .filter((t) => t.type === 'Expense')
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

  const activeEmis = emis.filter((e) => e.remainingTenure > 0);
  const monthlyEmiOutflow = activeEmis.reduce((sum, e) => sum + e.monthlyEmi, 0);

  const totalOriginalDebt = debts.reduce((sum, d) => sum + d.originalAmount, 0);
  const totalOutstandingDebt = debts.reduce((sum, d) => sum + d.outstandingBalance, 0);
  const debtPaidPct =
    totalOriginalDebt > 0
      ? Math.round(((totalOriginalDebt - totalOutstandingDebt) / totalOriginalDebt) * 100)
      : 0;

  const netCashFlow = totalIncome - totalExpenses;

  return (
    <section className="kpi-grid-4" aria-label="Financial KPIs">
      <div className="kpi-card">
        <div className="kpi-top">
          <span className="kpi-label">Net Cash Flow</span>
          <Wallet size={17} className="muted" />
        </div>
        <div className="kpi-value">{formatCurrency(netCashFlow, currency)}</div>
        <div className="kpi-foot">
          <span className={`kpi-pill ${netCashFlow >= 0 ? 'up' : 'down'}`}>
            {netCashFlow >= 0 ? 'Positive' : 'Deficit'}
          </span>
          <span className="muted">Income − Expenses</span>
        </div>
      </div>

      <div className="kpi-card">
        <div className="kpi-top">
          <span className="kpi-label">Total Income</span>
          <TrendingUp size={17} className="muted" />
        </div>
        <div className="kpi-value">{formatCurrency(totalIncome, currency)}</div>
        <div className="kpi-foot kpi-foot-split">
          <span className="kpi-pill up">
            <ArrowUpRight size={12} />
            {transactions.filter((t) => t.type === 'Income').length} entries
          </span>
          <svg width="68" height="22" viewBox="0 0 68 22" className="mini-sparkline" aria-hidden="true">
            <polyline
              fill="none"
              stroke="#10b981"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points="2,18 16,13 28,15 42,8 54,10 66,3"
            />
          </svg>
        </div>
      </div>

      <div className="kpi-card">
        <div className="kpi-top">
          <span className="kpi-label">Total Expenses</span>
          <Receipt size={17} className="muted" />
        </div>
        <div className="kpi-value">{formatCurrency(totalExpenses, currency)}</div>
        <div className="kpi-foot">
          <span className="kpi-pill warn">
            <CreditCard size={12} />
            {formatCurrency(monthlyEmiOutflow, currency)}/mo EMIs
          </span>
        </div>
      </div>

      <div className="kpi-card">
        <div className="kpi-top">
          <span className="kpi-label">Outstanding Debt</span>
          <Landmark size={17} className="muted" />
        </div>
        <div className="kpi-value">{formatCurrency(totalOutstandingDebt, currency)}</div>
        <div className="kpi-progress-foot">
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${debtPaidPct}%` }} />
          </div>
          <div className="kpi-progress-meta">
            <span>{debtPaidPct}% paid off</span>
            <span>{activeEmis.length} active EMIs</span>
          </div>
        </div>
      </div>
    </section>
  );
}
