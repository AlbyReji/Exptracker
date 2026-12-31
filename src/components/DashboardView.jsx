import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, CreditCard, Receipt } from 'lucide-react';
import { BreakdownDoughnutChart, CashFlowTrendChart } from './Charts';
import SummaryCards from './SummaryCards';
import {
  currentMonthISO,
  formatCurrency,
  getNextDueInfo,
  isEmiDueInMonth,
  pluralize,
  todayISO,
} from '../utils/format';

function getDueBadge(emi, currentMonth, now) {
  if (emi.lastPaidMonth === currentMonth) {
    return { text: 'Paid this month', cls: 'done' };
  }
  const dueInThisMonth = isEmiDueInMonth(emi, now.getFullYear(), now.getMonth());
  const nextDue = getNextDueInfo(emi.dueDay, emi.startDate, emi.lastPaidMonth, now);
  if (!dueInThisMonth) {
    return { text: `Starts ${nextDue.shortLabel}`, cls: 'neutral' };
  }
  if (nextDue.diffDays === 0) return { text: 'Due today', cls: 'urgent' };
  if (nextDue.diffDays <= 5) return { text: nextDue.badge, cls: 'pending' };
  return { text: `Due ${nextDue.shortLabel}`, cls: 'neutral' };
}

export default function DashboardView({
  transactions,
  emis,
  debts,
  currency,
  busy,
  selectedMonth,
  onClearMonthFilter,
  onNavigate,
  onOpenAddTransaction,
  onMarkEmiPaid,
}) {
  const [doughnutMode, setDoughnutMode] = useState('SPENDING'); // SPENDING | DEBT
  const now = new Date();
  const currentMonth = currentMonthISO(now);

  const scopedTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (selectedMonth && !(t.date || '').startsWith(selectedMonth)) return false;
      return true;
    });
  }, [transactions, selectedMonth]);

  const spendingBreakdown = useMemo(() => {
    const map = {};
    for (const t of scopedTransactions) {
      if (t.type === 'Expense') {
        map[t.category] = (map[t.category] || 0) + t.amount;
      }
    }
    const entries = Object.entries(map).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((s, [, v]) => s + v, 0);
    return { entries, total };
  }, [scopedTransactions]);

  const debtBreakdown = useMemo(() => {
    const map = {};
    for (const d of debts) {
      if (d.outstandingBalance > 0) {
        map[d.type] = (map[d.type] || 0) + d.outstandingBalance;
      }
    }
    for (const e of emis) {
      const rem = e.monthlyEmi * e.remainingTenure;
      if (rem > 0) {
        map[e.category] = (map[e.category] || 0) + rem;
      }
    }
    const entries = Object.entries(map).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((s, [, v]) => s + v, 0);
    return { entries, total };
  }, [debts, emis]);

  const activeEmis = emis.filter((e) => e.remainingTenure > 0);
  const upcomingEmis = [...activeEmis]
    .sort((a, b) => {
      const aPaid = a.lastPaidMonth === currentMonth ? 1 : 0;
      const bPaid = b.lastPaidMonth === currentMonth ? 1 : 0;
      if (aPaid !== bPaid) return aPaid - bPaid;
      return (
        getNextDueInfo(a.dueDay, a.startDate, a.lastPaidMonth, now).diffDays -
        getNextDueInfo(b.dueDay, b.startDate, b.lastPaidMonth, now).diffDays
      );
    })
    .slice(0, 4);

  const topDebts = [...debts]
    .filter((d) => d.outstandingBalance > 0)
    .sort((a, b) => b.outstandingBalance - a.outstandingBalance)
    .slice(0, 3);

  const recentTransactions = [...scopedTransactions]
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    .slice(0, 6);

  const isFilteredEmpty = Boolean(selectedMonth) && transactions.length > 0 && recentTransactions.length === 0;

  return (
    <div className="view-stack">
      <SummaryCards
        transactions={scopedTransactions}
        emis={emis}
        debts={debts}
        currency={currency}
      />

      <div className="dashboard-charts-row">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h3>Cash Flow Trend</h3>
              <p className="muted">Income vs Expenses (Last 6 months)</p>
            </div>
            <div className="chart-legend-inline">
              <span className="inline-legend-item">
                <span className="legend-dot" style={{ backgroundColor: '#10b981' }} />
                Income
              </span>
              <span className="inline-legend-item">
                <span className="legend-dot" style={{ backgroundColor: '#4f46e5' }} />
                Expenses
              </span>
            </div>
          </div>
          <CashFlowTrendChart transactions={transactions} currency={currency} />
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <h3>{doughnutMode === 'SPENDING' ? 'Spending by Category' : 'Debt Breakdown'}</h3>
              <p className="muted">
                {doughnutMode === 'SPENDING'
                  ? 'Expense distribution'
                  : 'Outstanding debts & EMIs by type'}
              </p>
            </div>
            <div className="segmented-control" aria-label="Chart breakdown mode">
              <button
                type="button"
                className={doughnutMode === 'SPENDING' ? 'active' : ''}
                onClick={() => setDoughnutMode('SPENDING')}
              >
                Spending
              </button>
              <button
                type="button"
                className={doughnutMode === 'DEBT' ? 'active' : ''}
                onClick={() => setDoughnutMode('DEBT')}
              >
                Debt
              </button>
            </div>
          </div>

          {doughnutMode === 'SPENDING' ? (
            <BreakdownDoughnutChart
              entries={spendingBreakdown.entries}
              total={spendingBreakdown.total}
              centerLabel="Total Spent"
              currency={currency}
              emptyText="No expense transactions for this period."
            />
          ) : (
            <BreakdownDoughnutChart
              entries={debtBreakdown.entries}
              total={debtBreakdown.total}
              centerLabel="Total Debt"
              currency={currency}
              emptyText="No outstanding debts or EMIs."
            />
          )}
        </section>
      </div>

      <div className="dashboard-bottom-row">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h3>Recent Transactions</h3>
            </div>
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => onNavigate('transactions')}
            >
              View All <ArrowRight size={14} />
            </button>
          </div>

          {isFilteredEmpty ? (
            <div className="empty-state">
              <Receipt size={24} className="muted" />
              <p>No transactions for the selected period.</p>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={onClearMonthFilter}
              >
                Show All Months
              </button>
            </div>
          ) : recentTransactions.length === 0 ? (
            <div className="empty-state">
              <Receipt size={24} className="muted" />
              <p>No transactions recorded yet.</p>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={onOpenAddTransaction}
              >
                Add Transaction
              </button>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table compact-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Category</th>
                    <th className="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {recentTransactions.map((tx) => (
                    <tr key={tx.id}>
                      <td>
                        <div className="cell-title">{tx.description || tx.category}</div>
                        <div className="cell-sub">{tx.date}</div>
                      </td>
                      <td>
                        <span className="pill">{tx.category}</span>
                      </td>
                      <td
                        className={`num strong ${
                          tx.type === 'Income' ? 'text-emerald' : ''
                        }`}
                      >
                        {tx.type === 'Income' ? '+' : '−'}
                        {formatCurrency(tx.amount, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <h3>Debt Health &amp; Upcoming EMIs</h3>
            </div>
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => onNavigate('emis')}
            >
              Manage EMIs <ArrowRight size={14} />
            </button>
          </div>

          {topDebts.length > 0 && (
            <div className="health-bars">
              {topDebts.map((d) => {
                const paidPct =
                  d.originalAmount > 0
                    ? Math.min(
                        100,
                        Math.max(
                          0,
                          Math.round(
                            ((d.originalAmount - d.outstandingBalance) / d.originalAmount) * 100
                          )
                        )
                      )
                    : 0;
                return (
                  <div key={d.id} className="health-bar-item">
                    <div className="breakdown-row">
                      <span className="strong">{d.name}</span>
                      <span className="muted">
                        {formatCurrency(d.outstandingBalance, currency)} /{' '}
                        {formatCurrency(d.originalAmount, currency)} ({paidPct}% paid)
                      </span>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${paidPct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="upcoming-divider">
            <h4>Upcoming EMIs</h4>
          </div>

          {upcomingEmis.length === 0 ? (
            <div className="empty-state" style={{ padding: '1.25rem 0.5rem' }}>
              <CreditCard size={22} className="muted" />
              <p>No active EMIs.</p>
            </div>
          ) : (
            <div className="dashboard-list">
              {upcomingEmis.map((emi) => {
                const badge = getDueBadge(emi, currentMonth, now);
                const paidThisMonth = emi.lastPaidMonth === currentMonth;
                return (
                  <div key={emi.id} className="dashboard-list-row">
                    <div>
                      <div className="emi-title-row">
                        <span className="cell-title">{emi.name}</span>
                        <span className={`status-badge ${badge.cls}`}>{badge.text}</span>
                      </div>
                      <div className="cell-sub">
                        {pluralize(emi.remainingTenure, 'month')} left ·{' '}
                        {emi.lender || emi.category}
                      </div>
                    </div>
                    <div className="upcoming-right">
                      <span className="strong">{formatCurrency(emi.monthlyEmi, currency)}</span>
                      <button
                        type="button"
                        className="btn-mark-paid"
                        disabled={busy || paidThisMonth}
                        onClick={() =>
                          onMarkEmiPaid(emi.id, {
                            paymentDate: todayISO(),
                            paymentMode: 'Bank Transfer',
                          })
                        }
                      >
                        <CheckCircle2 size={13} />
                        {paidThisMonth ? 'Paid' : 'Mark Paid'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
