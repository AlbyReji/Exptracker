import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Landmark,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  TrendingDown,
  Wallet,
  X,
} from 'lucide-react';
import { BreakdownDoughnutChart } from './Charts';
import DatePicker from './DatePicker';
import Modal from './Modal';
import { DEBT_TYPES, PAYMENT_MODES, formatCurrency, pluralize, todayISO } from '../utils/format';

const EMPTY_DEBT = {
  name: '',
  lender: '',
  type: 'Personal Loan',
  originalAmount: '',
  outstandingBalance: '',
  interestRate: '0',
  minMonthlyPayment: '',
  dueDateNotes: '',
};

export function simulatePayoff(debts, strategy) {
  const active = debts
    .filter((d) => d.outstandingBalance > 0)
    .map((d) => ({
      balance: d.outstandingBalance,
      apr: d.interestRate || 0,
      minPay: Math.max(d.minMonthlyPayment || 0, d.outstandingBalance * 0.02, 500),
    }));

  if (active.length === 0) {
    return { months: 0, totalInterest: 0, timeline: [{ month: 0, total: 0 }] };
  }

  let months = 0;
  let totalInterest = 0;
  const maxMonths = 360;
  const timeline = [{ month: 0, total: active.reduce((s, d) => s + d.balance, 0) }];

  while (active.some((d) => d.balance > 0.01) && months < maxMonths) {
    months += 1;
    active.sort((a, b) => {
      if (a.balance <= 0 && b.balance > 0) return 1;
      if (b.balance <= 0 && a.balance > 0) return -1;
      if (strategy === 'AVALANCHE') return b.apr - a.apr;
      return a.balance - b.balance;
    });

    for (const d of active) {
      if (d.balance <= 0) continue;
      const monthlyInterest = (d.balance * (d.apr / 100)) / 12;
      totalInterest += monthlyInterest;
      const payment = Math.min(d.balance + monthlyInterest, d.minPay);
      d.balance = Math.max(0, d.balance + monthlyInterest - payment);
    }

    if (months % 6 === 0 || !active.some((d) => d.balance > 0.01)) {
      timeline.push({
        month: months,
        total: Math.round(active.reduce((s, d) => s + d.balance, 0)),
      });
    }
  }

  return { months, totalInterest: Math.round(totalInterest), timeline };
}

function formatCountdown(months) {
  if (months <= 0) return 'Debt-Free!';
  const yrs = Math.floor(months / 12);
  const mos = months % 12;
  if (yrs === 0) return `${pluralize(mos, 'Month')} left`;
  if (mos === 0) return `${pluralize(yrs, 'Year')} left`;
  return `${pluralize(yrs, 'Year')}, ${pluralize(mos, 'Month')} left`;
}

function formatFutureMonth(months) {
  if (months <= 0) return 'Now';
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

export default function DebtManagerView({
  debts,
  currency,
  busy,
  onAddDebt,
  onUpdateDebt,
  onDeleteDebt,
  onLogDebtPayment,
}) {
  const [form, setForm] = useState(EMPTY_DEBT);
  const [editingId, setEditingId] = useState(null);
  const [debtModalOpen, setDebtModalOpen] = useState(false);

  const [strategy, setStrategy] = useState('AVALANCHE'); // AVALANCHE | SNOWBALL
  const [statusFilter, setStatusFilter] = useState('ACTIVE'); // ACTIVE | PAID_OFF | ALL
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');

  const [payTarget, setPayTarget] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayISO());
  const [payMode, setPayMode] = useState('Bank Transfer');

  const activeDebtsCount = debts.filter((d) => d.outstandingBalance > 0).length;
  const paidOffDebtsCount = debts.length - activeDebtsCount;

  const sortedDebts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...debts]
      .filter((d) => {
        if (statusFilter === 'ACTIVE' && d.outstandingBalance <= 0) return false;
        if (statusFilter === 'PAID_OFF' && d.outstandingBalance > 0) return false;
        if (typeFilter !== 'ALL' && d.type !== typeFilter) return false;
        if (q) {
          const hay = `${d.name} ${d.lender} ${d.type}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.outstandingBalance === 0 && b.outstandingBalance > 0) return 1;
        if (b.outstandingBalance === 0 && a.outstandingBalance > 0) return -1;

        if (strategy === 'AVALANCHE') {
          if (b.interestRate !== a.interestRate) return b.interestRate - a.interestRate;
          return a.outstandingBalance - b.outstandingBalance;
        }
        if (a.outstandingBalance !== b.outstandingBalance) {
          return a.outstandingBalance - b.outstandingBalance;
        }
        return b.interestRate - a.interestRate;
      });
  }, [debts, strategy, statusFilter, search, typeFilter]);

  const totals = useMemo(() => {
    const original = debts.reduce((s, d) => s + d.originalAmount, 0);
    const outstanding = debts.reduce((s, d) => s + d.outstandingBalance, 0);
    const paidOffAmt = Math.max(0, original - outstanding);
    const minMonthly = debts
      .filter((d) => d.outstandingBalance > 0)
      .reduce((s, d) => s + d.minMonthlyPayment, 0);
    const paidOffPct =
      original > 0
        ? Math.min(100, Math.max(0, Math.round(((original - outstanding) / original) * 1000) / 10))
        : 0;
    return { original, outstanding, paidOffAmt, minMonthly, paidOffPct };
  }, [debts]);

  const simulation = useMemo(() => {
    const av = simulatePayoff(debts, 'AVALANCHE');
    const sb = simulatePayoff(debts, 'SNOWBALL');
    const active = strategy === 'AVALANCHE' ? av : sb;
    return { av, sb, active };
  }, [debts, strategy]);

  const allocation = useMemo(() => {
    const map = {};
    for (const d of debts) {
      if (d.outstandingBalance > 0) {
        map[d.type] = (map[d.type] || 0) + d.outstandingBalance;
      }
    }
    const entries = Object.entries(map).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((s, [, v]) => s + v, 0);
    return { entries, total };
  }, [debts]);

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_DEBT);
    setDebtModalOpen(true);
  };

  const openEdit = (debt) => {
    setEditingId(debt.id);
    setForm({
      name: debt.name || '',
      lender: debt.lender || '',
      type: debt.type || 'Personal Loan',
      originalAmount: String(debt.originalAmount ?? ''),
      outstandingBalance: String(debt.outstandingBalance ?? ''),
      interestRate: String(debt.interestRate ?? 0),
      minMonthlyPayment: String(debt.minMonthlyPayment ?? ''),
      dueDateNotes: debt.dueDateNotes || '',
    });
    setDebtModalOpen(true);
  };

  const closeDebtModal = () => {
    setDebtModalOpen(false);
    setEditingId(null);
    setForm(EMPTY_DEBT);
  };

  const handleDebtSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const orig = Math.max(0, Number(form.originalAmount) || 0);
    const out =
      form.outstandingBalance !== '' ? Math.max(0, Number(form.outstandingBalance) || 0) : orig;

    const payload = {
      name: form.name,
      lender: form.lender,
      type: form.type,
      originalAmount: orig || out,
      outstandingBalance: out,
      interestRate: Math.max(0, Number(form.interestRate) || 0),
      minMonthlyPayment: Math.max(0, Number(form.minMonthlyPayment) || 0),
      dueDateNotes: form.dueDateNotes,
    };

    if (editingId) {
      await onUpdateDebt({ ...payload, id: editingId });
    } else {
      await onAddDebt(payload);
    }
    closeDebtModal();
  };

  const openLogPayment = (debt) => {
    setPayTarget(debt);
    setPayAmount(
      String(
        debt.minMonthlyPayment > 0
          ? Math.min(debt.minMonthlyPayment, debt.outstandingBalance)
          : debt.outstandingBalance
      )
    );
    setPayDate(todayISO());
    setPayMode('Bank Transfer');
  };

  const handleLogPaymentSubmit = async (e) => {
    e.preventDefault();
    if (!payTarget) return;
    const amt = Math.min(payTarget.outstandingBalance, Math.max(0, Number(payAmount) || 0));
    if (amt <= 0) return;

    await onLogDebtPayment(payTarget.id, {
      amount: amt,
      paymentDate: payDate,
      paymentMode: payMode,
    });
    setPayTarget(null);
    setPayAmount('');
  };

  const timelineChart = useMemo(() => {
    const pts = simulation.active.timeline;
    const maxTotal = Math.max(1, pts[0]?.total || 1);
    const w = 360;
    const h = 150;
    const padX = 12;
    const padY = 14;
    const stepPts = pts.slice(0, 10);
    if (stepPts.length < 2) return null;

    const coords = stepPts.map((p, idx) => {
      const x = padX + (idx / (stepPts.length - 1)) * (w - padX * 2);
      const y = padY + (1 - p.total / maxTotal) * (h - padY * 2);
      return { x, y, ...p };
    });

    const lineD = coords
      .map((c, idx) => {
        if (idx === 0) return `M ${c.x} ${c.y}`;
        return `H ${c.x} V ${c.y}`;
      })
      .join(' ');
    const areaD = `${lineD} V ${h - padY} H ${coords[0].x} Z`;
    return { w, h, lineD, areaD, coords };
  }, [simulation.active.timeline]);

  const ringRadius = 22;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringDash = (Math.min(100, totals.paidOffPct) / 100) * ringCirc;

  const listHeading =
    statusFilter === 'ACTIVE'
      ? `Payoff Order & Active Debts (${sortedDebts.length})`
      : statusFilter === 'PAID_OFF'
      ? `Paid-Off Debts (${sortedDebts.length})`
      : `All Debts (${sortedDebts.length})`;

  const balanceExceedsOriginal =
    form.originalAmount !== '' &&
    form.outstandingBalance !== '' &&
    Number(form.outstandingBalance) > Number(form.originalAmount);

  return (
    <div className="view-stack">
      <div className="toolbar">
        <div className="segmented-control" role="tablist" aria-label="Debt payoff strategy">
          <button
            type="button"
            className={strategy === 'AVALANCHE' ? 'active' : ''}
            onClick={() => setStrategy('AVALANCHE')}
          >
            Avalanche (Highest APR)
          </button>
          <button
            type="button"
            className={strategy === 'SNOWBALL' ? 'active' : ''}
            onClick={() => setStrategy('SNOWBALL')}
          >
            Snowball (Lowest Balance)
          </button>
        </div>

        <div className="toolbar-filters">
          <div className="input-with-icon">
            <Search size={15} />
            <input
              type="text"
              placeholder="Search debts, lenders..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <button type="button" className="btn-primary" onClick={openAdd} disabled={busy}>
            <Plus size={16} />
            Add Debt
          </button>
        </div>
      </div>

      <section className="kpi-grid-4" aria-label="Debt KPIs">
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total Outstanding Debt</span>
          </div>
          <div className="kpi-value">{formatCurrency(totals.outstanding, currency)}</div>
          <div className="kpi-foot kpi-foot-split">
            <span className="muted">
              {pluralize(activeDebtsCount, 'active liability', 'active liabilities')}
            </span>
            <svg width="64" height="22" viewBox="0 0 64 22" aria-hidden="true">
              <polyline
                fill="none"
                stroke="#6366f1"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points="2,4 18,9 34,11 48,16 62,19"
              />
            </svg>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total Original Debt</span>
            <span className="kpi-pill up">Debt reduced</span>
          </div>
          <div className="kpi-value">{formatCurrency(totals.original, currency)}</div>
          <div className="kpi-foot">
            <span className="muted">{formatCurrency(totals.paidOffAmt, currency)} paid off so far</span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Min. Monthly Payment</span>
            <span className="kpi-pill up">Payment Health</span>
          </div>
          <div className="kpi-value">
            {formatCurrency(totals.minMonthly, currency)}{' '}
            <span className="muted" style={{ fontSize: '0.9rem', fontWeight: 500 }}>
              / mo
            </span>
          </div>
          <div className="kpi-foot">
            <span className="muted">Required monthly minimum</span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Overall Paid Off</span>
          </div>
          <div className="kpi-foot kpi-foot-split">
            <div>
              <div className="kpi-value">{totals.paidOffPct}%</div>
              <div className="muted" style={{ fontSize: '0.78rem' }}>
                <CheckCircle2 size={12} className="text-emerald" style={{ verticalAlign: 'middle' }} />{' '}
                {totals.paidOffPct}% Complete
              </div>
            </div>
            <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
              <circle
                cx="28"
                cy="28"
                r={ringRadius}
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.1"
                strokeWidth="6"
              />
              <circle
                cx="28"
                cy="28"
                r={ringRadius}
                fill="none"
                stroke="#4f46e5"
                strokeWidth="6"
                strokeDasharray={`${ringDash} ${ringCirc}`}
                strokeLinecap="round"
                transform="rotate(-90 28 28)"
              />
            </svg>
          </div>
        </div>
      </section>

      <div className="panel debt-strategy-banner">
        <div className="debt-strategy-left">
          <TrendingDown size={20} className="text-indigo" />
          <div>
            <div className="strong">
              {strategy === 'AVALANCHE'
                ? 'Avalanche Strategy Active · Prioritizing highest interest rate first'
                : 'Snowball Strategy Active · Prioritizing lowest balance first'}
            </div>
            <div className="muted" style={{ fontSize: '0.82rem' }}>
              Estimated debt-free date: <strong>{formatFutureMonth(simulation.active.months)}</strong> ·
              Est. interest: <strong>{formatCurrency(simulation.active.totalInterest, currency)}</strong>
            </div>
          </div>
        </div>
        <span className="kpi-pill up">
          <Sparkles size={12} />
          {strategy === 'AVALANCHE' ? 'Max Interest Saved' : 'Fastest Wins'}
        </span>
      </div>

      <div className="debt-main-layout">
        <section className="panel">
          <div className="panel-header" style={{ flexWrap: 'wrap' }}>
            <div>
              <h3>{listHeading}</h3>
            </div>
            <div className="toolbar-filters">
              <div className="segmented-control" role="tablist" aria-label="Filter debts by status">
                {[
                  { id: 'ACTIVE', label: `Active (${activeDebtsCount})` },
                  { id: 'PAID_OFF', label: `Paid Off (${paidOffDebtsCount})` },
                  { id: 'ALL', label: `All (${debts.length})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={statusFilter === tab.id ? 'active' : ''}
                    onClick={() => setStatusFilter(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                aria-label="Filter by debt type"
              >
                <option value="ALL">All Types</option>
                {DEBT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {sortedDebts.length === 0 ? (
            <div className="empty-state">
              <Landmark size={28} className="muted" />
              <p>
                {statusFilter === 'ACTIVE' && paidOffDebtsCount > 0
                  ? 'All tracked debts are paid off!'
                  : statusFilter === 'PAID_OFF'
                  ? 'No paid-off debts yet.'
                  : 'No debts tracked yet.'}
              </p>
              {statusFilter === 'ACTIVE' && paidOffDebtsCount > 0 ? (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setStatusFilter('PAID_OFF')}
                >
                  View Paid-Off Debts ({paidOffDebtsCount})
                </button>
              ) : (
                <button type="button" className="btn-secondary" onClick={openAdd}>
                  <Plus size={16} /> Add your first debt
                </button>
              )}
            </div>
          ) : (
            <div className="debt-priority-list">
              {sortedDebts.map((debt, index) => {
                const isPaidOff = debt.outstandingBalance === 0;
                const paidOffPct =
                  debt.originalAmount > 0
                    ? Math.min(
                        100,
                        Math.max(
                          0,
                          Math.round(
                            ((debt.originalAmount - debt.outstandingBalance) /
                              debt.originalAmount) *
                              100
                          )
                        )
                      )
                    : isPaidOff
                    ? 100
                    : 0;

                const badgeText = isPaidOff
                  ? 'Paid Off'
                  : index === 0
                  ? 'Current Priority'
                  : index === 1
                  ? 'Next Target'
                  : 'On Track';
                const badgeCls = isPaidOff
                  ? 'done'
                  : index === 0
                  ? 'pending'
                  : index === 1
                  ? 'priority'
                  : 'done';

                return (
                  <div key={debt.id} className={`debt-priority-card ${isPaidOff ? 'is-completed' : ''}`}>
                    <div className="debt-card-top">
                      <div className="emi-title-row">
                        <span className="strong">
                          {isPaidOff ? debt.name : `Priority #${index + 1} — ${debt.name}`}
                        </span>
                        <span className="pill">
                          {debt.type} · {debt.interestRate}% APR
                        </span>
                      </div>

                      <div className="emi-row-status">
                        <span className={`status-badge ${badgeCls}`}>{badgeText}</span>
                        <button
                          type="button"
                          className="btn-icon"
                          onClick={() => openEdit(debt)}
                          title="Edit debt"
                          aria-label={`Edit ${debt.name}`}
                          disabled={busy}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon danger"
                          onClick={() => onDeleteDebt(debt.id)}
                          title="Delete debt"
                          aria-label={`Delete ${debt.name}`}
                          disabled={busy}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <div className="debt-card-metrics">
                      <div>
                        <span className="metric-label">Outstanding</span>
                        <div className="strong">
                          {formatCurrency(debt.outstandingBalance, currency)}{' '}
                          <span className="muted" style={{ fontSize: '0.78rem' }}>
                            / {formatCurrency(debt.originalAmount, currency)}
                          </span>
                        </div>
                      </div>

                      <div>
                        <span className="metric-label">Min. Payment</span>
                        <div className="strong">
                          {formatCurrency(debt.minMonthlyPayment, currency)}
                        </div>
                      </div>

                      <div className="emi-row-progress">
                        <div className="emi-row-progress-label">
                          <span>
                            {debt.outstandingBalance > debt.originalAmount
                              ? 'Accrued above original'
                              : `${paidOffPct}% Paid Off`}
                          </span>
                          {debt.dueDateNotes && <span className="muted">{debt.dueDateNotes}</span>}
                        </div>
                        <div className="progress-track">
                          <div className="progress-fill" style={{ width: `${paidOffPct}%` }} />
                        </div>
                      </div>

                      {!isPaidOff && (
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          disabled={busy}
                          onClick={() => openLogPayment(debt)}
                        >
                          <Wallet size={14} className="text-emerald" />
                          Log Payment
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <aside className="emi-side-widgets">
          <section className="panel">
            <div className="panel-header" style={{ marginBottom: '0.5rem' }}>
              <h3>Debt Payoff Timeline</h3>
            </div>
            {timelineChart ? (
              <svg
                viewBox={`0 0 ${timelineChart.w} ${timelineChart.h}`}
                className="svg-chart"
                role="img"
                aria-label="Debt Payoff Timeline"
              >
                <defs>
                  <linearGradient id="debtTimelineGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366f1" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="#6366f1" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <path d={timelineChart.areaD} fill="url(#debtTimelineGrad)" />
                <path d={timelineChart.lineD} fill="none" stroke="#6366f1" strokeWidth="2.5" />
              </svg>
            ) : (
              <p className="muted">Add active debts to project your payoff timeline.</p>
            )}
          </section>

          <div className="debt-sub-grid">
            <section className="panel">
              <div className="panel-header" style={{ marginBottom: '0.6rem' }}>
                <h3>Debt Allocation</h3>
              </div>
              <BreakdownDoughnutChart
                entries={allocation.entries}
                total={allocation.total}
                centerLabel="Total"
                currency={currency}
                emptyText="No active debts."
              />
            </section>

            <div className="emi-side-widgets">
              <section className="panel">
                <div className="panel-header" style={{ marginBottom: '0.5rem' }}>
                  <h3>Strategy Comparison</h3>
                </div>
                <div className="strategy-compare-grid">
                  <div>
                    <div className="muted" style={{ fontSize: '0.75rem' }}>
                      Avalanche
                    </div>
                    <div className="strong">
                      {formatCurrency(simulation.av.totalInterest, currency)}
                    </div>
                    <div className="muted" style={{ fontSize: '0.72rem' }}>
                      {simulation.av.months} mo
                    </div>
                  </div>
                  <div className="muted" style={{ fontSize: '0.78rem', alignSelf: 'center' }}>
                    vs.
                  </div>
                  <div>
                    <div className="muted" style={{ fontSize: '0.75rem' }}>
                      Snowball
                    </div>
                    <div className="strong">
                      {formatCurrency(simulation.sb.totalInterest, currency)}
                    </div>
                    <div className="muted" style={{ fontSize: '0.72rem' }}>
                      {simulation.sb.months} mo
                    </div>
                  </div>
                </div>
              </section>

              <section className="panel">
                <div className="panel-header" style={{ marginBottom: '0.35rem' }}>
                  <h3>Debt-Free Countdown</h3>
                </div>
                <div className="strong" style={{ fontSize: '1.15rem' }}>
                  {formatCountdown(simulation.active.months)}
                </div>
                <div className="muted" style={{ fontSize: '0.78rem', marginTop: '0.2rem' }}>
                  Target: {formatFutureMonth(simulation.active.months)}
                </div>
              </section>
            </div>
          </div>
        </aside>
      </div>

      <Modal
        isOpen={debtModalOpen}
        onClose={closeDebtModal}
        labelledBy="debt-modal-title"
        busy={busy}
      >
        <div className="modal-header">
          <div className="modal-title-group">
            <Landmark size={20} className="text-indigo" />
            <h2 id="debt-modal-title">{editingId ? 'Edit Debt' : 'Add New Debt'}</h2>
          </div>
          <button type="button" className="btn-icon" onClick={closeDebtModal} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="modal-body" onSubmit={handleDebtSubmit}>
          <div className="form-grid">
            <label>
              <span>Debt Name *</span>
              <input
                type="text"
                required
                placeholder="e.g., HDFC Credit Card, Home Loan"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>

            <label>
              <span>Lender</span>
              <input
                type="text"
                placeholder="e.g., HDFC, SBI, Friend"
                value={form.lender}
                onChange={(e) => setForm({ ...form, lender: e.target.value })}
              />
            </label>

            <label>
              <span>Debt Type</span>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                {DEBT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Total Original Amount *</span>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                placeholder="e.g., 100000"
                value={form.originalAmount}
                onChange={(e) => setForm({ ...form, originalAmount: e.target.value })}
              />
            </label>

            <label>
              <span>Current Outstanding Balance *</span>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                placeholder="e.g., 65000"
                value={form.outstandingBalance}
                onChange={(e) => setForm({ ...form, outstandingBalance: e.target.value })}
              />
            </label>

            <label>
              <span>Interest Rate (APR %)</span>
              <input
                type="number"
                min="0"
                step="0.1"
                placeholder="e.g., 14.5"
                value={form.interestRate}
                onChange={(e) => setForm({ ...form, interestRate: e.target.value })}
              />
            </label>

            <label>
              <span>Minimum Monthly Payment</span>
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="e.g., 3500"
                value={form.minMonthlyPayment}
                onChange={(e) => setForm({ ...form, minMonthlyPayment: e.target.value })}
              />
            </label>

            <label>
              <span>Due Date / Notes</span>
              <input
                type="text"
                placeholder="e.g., Due 12th monthly"
                value={form.dueDateNotes}
                onChange={(e) => setForm({ ...form, dueDateNotes: e.target.value })}
              />
            </label>
          </div>

          {balanceExceedsOriginal && (
            <div className="alert alert-warn" role="note">
              <AlertTriangle size={15} style={{ flexShrink: 0 }} />
              <span>
                Outstanding balance exceeds original amount (e.g., accrued interest or fees). Your
                exact entered balance will be saved.
              </span>
            </div>
          )}

          <div className="form-actions">
            <button type="button" className="btn-secondary" onClick={closeDebtModal}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={busy}>
              {editingId ? 'Save Debt' : 'Add Debt'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        labelledBy="log-pay-title"
        size="sm"
        busy={busy}
      >
        {payTarget && (
          <>
            <div className="modal-header">
              <div className="modal-title-group">
                <Wallet size={20} className="text-emerald" />
                <h2 id="log-pay-title">Log Debt Payment</h2>
              </div>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setPayTarget(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form className="modal-body" onSubmit={handleLogPaymentSubmit}>
              <p className="muted">
                Paying <strong>{payTarget.name}</strong> (Outstanding:{' '}
                <strong>{formatCurrency(payTarget.outstandingBalance, currency)}</strong>). This
                will deduct from the balance and record an expense transaction.
              </p>

              <div className="form-grid">
                <label className="span-2">
                  <span>Payment Amount *</span>
                  <input
                    type="number"
                    required
                    min="0.01"
                    max={payTarget.outstandingBalance}
                    step="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                  />
                </label>

                <label>
                  <span>Payment Date *</span>
                  <DatePicker value={payDate} onChange={setPayDate} ariaLabel="Payment Date" />
                </label>

                <label>
                  <span>Payment Mode</span>
                  <select value={payMode} onChange={(e) => setPayMode(e.target.value)}>
                    {PAYMENT_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="form-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setPayTarget(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={busy}>
                  Confirm Payment
                </button>
              </div>
            </form>
          </>
        )}
      </Modal>
    </div>
  );
}
