import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FastForward,
  Landmark,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { BreakdownDoughnutChart } from './Charts';
import DatePicker from './DatePicker';
import EmiDetailModal from './EmiDetailModal';
import Modal from './Modal';
import { getOverdueEmis, getProjectedCompletionDate } from '../utils/emiMath';
import {
  CURRENCIES,
  DEBT_TYPES,
  currentMonthISO,
  formatCurrency,
  getNextDueInfo,
  isEmiDueInMonth,
  pluralize,
  todayISO,
} from '../utils/format';

const EMPTY_EMI = {
  name: '',
  lender: '',
  category: 'Personal Loan',
  totalLoanAmount: '',
  monthlyEmi: '',
  interestRate: '0',
  totalTenure: '12',
  paidTenure: '0',
  remainingTenure: '12',
  dueDay: '5',
  startDate: todayISO(),
  reminderEnabled: true,
};

function ordinalDay(d) {
  const n = parseInt(d, 10) || 1;
  if (n >= 11 && n <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function getProjectedTimeline(startDate, totalTenure) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate || '');
  const start = match
    ? new Date(parseInt(match[1], 10), parseInt(match[2], 10) - 1, 1)
    : new Date();
  const months = Math.max(1, parseInt(totalTenure, 10) || 1);
  const end = new Date(start.getFullYear(), start.getMonth() + months, 1);
  const fmt = (d) => d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  return `${fmt(start)} – ${fmt(end)}`;
}

export default function EmiView({
  emis,
  transactions = [],
  currency,
  busy,
  onAddEmi,
  onUpdateEmi,
  onDeleteEmi,
  onMarkEmiPaid,
  onRequestAdvancePay,
  onPrepayEmi,
}) {
  const [form, setForm] = useState(EMPTY_EMI);
  const [tenureNote, setTenureNote] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [detailEmiId, setDetailEmiId] = useState(null);

  const [statusFilter, setStatusFilter] = useState('ACTIVE'); // ACTIVE | COMPLETED | ALL
  const [search, setSearch] = useState('');
  const [lenderFilter, setLenderFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('DUE_DATE'); // DUE_DATE | AMOUNT | REMAINING

  const now = new Date();
  const currentMonth = currentMonthISO(now);
  const currencySymbol = (CURRENCIES.find((c) => c.code === currency) || CURRENCIES[0]).symbol;

  const activeEmis = useMemo(() => emis.filter((e) => e.remainingTenure > 0), [emis]);
  const completedCount = emis.length - activeEmis.length;

  const lenders = useMemo(
    () => [...new Set(emis.map((e) => e.lender).filter(Boolean))].sort(),
    [emis]
  );

  const kpis = useMemo(() => {
    const monthlyCommitment = activeEmis.reduce((s, e) => s + e.monthlyEmi, 0);
    const remainingPrincipal = activeEmis.reduce((s, e) => s + e.monthlyEmi * e.remainingTenure, 0);
    const paidPrincipal = activeEmis.reduce((s, e) => s + e.monthlyEmi * (e.paidTenure || 0), 0);
    const totalPrincipal = remainingPrincipal + paidPrincipal;
    const repaidPct =
      totalPrincipal > 0 ? Math.round((paidPrincipal / totalPrincipal) * 1000) / 10 : 0;

    // Only count EMIs that are actually due in the current month (respecting startDate) and not yet paid
    const unpaidThisMonth = activeEmis.filter(
      (e) =>
        isEmiDueInMonth(e, now.getFullYear(), now.getMonth()) &&
        e.lastPaidMonth !== currentMonth
    );

    const nextEmi =
      [...activeEmis].sort(
        (a, b) =>
          getNextDueInfo(a.dueDay, a.startDate, a.lastPaidMonth, now).diffDays -
          getNextDueInfo(b.dueDay, b.startDate, b.lastPaidMonth, now).diffDays
      )[0] || null;

    const dueThisMonthAmt = unpaidThisMonth.reduce((s, e) => s + e.monthlyEmi, 0);

    // EMI-to-Income Ratio (uses current month income, falling back to average monthly income)
    const monthIncome = transactions
      .filter((t) => t.type === 'Income' && (t.date || '').startsWith(currentMonth))
      .reduce((s, t) => s + (Number(t.amount) || 0), 0);
    let refIncome = monthIncome;
    if (refIncome <= 0) {
      const allIncomeTx = transactions.filter((t) => t.type === 'Income');
      if (allIncomeTx.length > 0) {
        const distinctMonths = new Set(allIncomeTx.map((t) => (t.date || '').slice(0, 7))).size || 1;
        refIncome = allIncomeTx.reduce((s, t) => s + (Number(t.amount) || 0), 0) / distinctMonths;
      }
    }
    const emiToIncomePct =
      refIncome > 0 ? Math.round((monthlyCommitment / refIncome) * 1000) / 10 : null;

    const overdueList = getOverdueEmis(activeEmis, now);

    return {
      monthlyCommitment,
      remainingPrincipal,
      paidPrincipal,
      repaidPct,
      nextEmi,
      dueThisMonthAmt,
      unpaidCount: unpaidThisMonth.length,
      emiToIncomePct,
      overdueList,
    };
  }, [activeEmis, currentMonth, now, transactions]);

  const overdueById = useMemo(
    () => new Map(kpis.overdueList.map((o) => [o.id, o.overdueDays])),
    [kpis.overdueList]
  );

  const detailEmi = useMemo(
    () => emis.find((e) => e.id === detailEmiId) || null,
    [emis, detailEmiId]
  );

  const filteredEmis = useMemo(() => {
    const q = search.trim().toLowerCase();
    return emis
      .filter((e) => {
        if (statusFilter === 'ACTIVE' && e.remainingTenure === 0) return false;
        if (statusFilter === 'COMPLETED' && e.remainingTenure > 0) return false;
        if (lenderFilter !== 'ALL' && e.lender !== lenderFilter) return false;
        if (q) {
          const hay = `${e.name} ${e.lender} ${e.category}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'AMOUNT') return b.monthlyEmi - a.monthlyEmi;
        if (sortBy === 'REMAINING') {
          return b.monthlyEmi * b.remainingTenure - a.monthlyEmi * a.remainingTenure;
        }
        return (
          getNextDueInfo(a.dueDay, a.startDate, a.lastPaidMonth, now).diffDays -
          getNextDueInfo(b.dueDay, b.startDate, b.lastPaidMonth, now).diffDays
        );
      });
  }, [emis, statusFilter, lenderFilter, search, sortBy, now]);

  const categoryBreakdown = useMemo(() => {
    const map = {};
    for (const e of activeEmis) {
      const rem = e.monthlyEmi * e.remainingTenure;
      if (rem > 0) map[e.category] = (map[e.category] || 0) + rem;
    }
    const entries = Object.entries(map).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((s, [, v]) => s + v, 0);
    return { entries, total };
  }, [activeEmis]);

  // Mini repayment calendar for current month — only highlights due days on or after startDate
  const calendarDays = useMemo(() => {
    const year = now.getFullYear();
    const month = now.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const dueDaysSet = new Set(
      activeEmis
        .filter((e) => isEmiDueInMonth(e, year, month))
        .map((e) => Math.min(daysInMonth, e.dueDay))
    );

    const cells = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, hasDue: dueDaysSet.has(d), isToday: d === now.getDate() });
    }
    return {
      title: now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      cells,
    };
  }, [activeEmis, now]);

  const preview = useMemo(() => {
    const monthly = Math.max(0, Number(form.monthlyEmi) || 0);
    const total = Math.max(1, parseInt(form.totalTenure, 10) || 1);
    const paid = Math.min(total, Math.max(0, parseInt(form.paidTenure, 10) || 0));
    const remaining = Math.max(0, parseInt(form.remainingTenure, 10) || 0);
    const totalLoan = Number(form.totalLoanAmount) || monthly * total;
    const remainingAmt = monthly * remaining;
    const paidPct = total > 0 ? Math.round((paid / total) * 100) : 0;
    const nextDue = getNextDueInfo(form.dueDay, form.startDate, '', now);
    const timeline = getProjectedTimeline(form.startDate, total);

    return {
      monthly,
      total,
      paid,
      remaining,
      totalLoan,
      remainingAmt,
      paidPct,
      nextDue,
      timeline,
    };
  }, [form, now]);

  const openAdd = () => {
    setEditingId(null);
    setTenureNote('');
    setForm({ ...EMPTY_EMI, startDate: todayISO() });
    setModalOpen(true);
  };

  const openEdit = (emi) => {
    setEditingId(emi.id);
    setTenureNote('');
    setForm({
      name: emi.name || '',
      lender: emi.lender || '',
      category: emi.category || 'Personal Loan',
      totalLoanAmount: String(emi.totalLoanAmount ?? ''),
      monthlyEmi: String(emi.monthlyEmi ?? ''),
      interestRate: String(emi.interestRate ?? 0),
      totalTenure: String(emi.totalTenure ?? emi.remainingTenure + (emi.paidTenure || 0)),
      paidTenure: String(emi.paidTenure ?? 0),
      remainingTenure: String(emi.remainingTenure ?? 0),
      dueDay: String(emi.dueDay ?? 5),
      startDate: emi.startDate || todayISO(),
      reminderEnabled: true,
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
    setTenureNote('');
    setForm(EMPTY_EMI);
  };

  const handleTotalTenureChange = (val) => {
    setTenureNote('');
    const total = Math.max(1, parseInt(val, 10) || 0);
    const paid = Math.min(total, Math.max(0, parseInt(form.paidTenure, 10) || 0));
    setForm({
      ...form,
      totalTenure: val,
      paidTenure: String(paid),
      remainingTenure: String(Math.max(0, total - paid)),
    });
  };

  const handlePaidTenureChange = (val) => {
    const paid = Math.max(0, parseInt(val, 10) || 0);
    const currentTotal = Math.max(1, parseInt(form.totalTenure, 10) || 1);
    if (paid > currentTotal) {
      setTenureNote(`Total Tenure was adjusted to ${paid} months to match Paid Tenure.`);
    } else {
      setTenureNote('');
    }
    const total = Math.max(paid, currentTotal);
    setForm({
      ...form,
      totalTenure: String(total),
      paidTenure: val,
      remainingTenure: String(Math.max(0, total - paid)),
    });
  };

  const handleRemainingTenureChange = (val) => {
    const remaining = Math.max(0, parseInt(val, 10) || 0);
    const currentTotal = Math.max(1, parseInt(form.totalTenure, 10) || 1);
    if (remaining > currentTotal) {
      setTenureNote(`Total Tenure was adjusted to ${remaining} months to match Remaining Tenure.`);
    } else {
      setTenureNote('');
    }
    const total = Math.max(remaining, currentTotal);
    setForm({
      ...form,
      totalTenure: String(total),
      paidTenure: String(Math.max(0, total - remaining)),
      remainingTenure: val,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.monthlyEmi || Number(form.monthlyEmi) <= 0) return;

    const remainingTenure = Math.max(0, parseInt(form.remainingTenure, 10) || 0);
    const paidTenure = Math.max(0, parseInt(form.paidTenure, 10) || 0);
    const totalTenure = Math.max(
      remainingTenure + paidTenure,
      parseInt(form.totalTenure, 10) || remainingTenure + paidTenure || 1
    );
    const existing = editingId ? emis.find((item) => item.id === editingId) : null;

    const payload = {
      name: form.name,
      lender: form.lender,
      category: form.category,
      totalLoanAmount:
        Number(form.totalLoanAmount) || Number(form.monthlyEmi) * Math.max(1, totalTenure),
      monthlyEmi: Number(form.monthlyEmi),
      interestRate: Math.max(0, Number(form.interestRate) || 0),
      remainingTenure,
      paidTenure,
      totalTenure,
      dueDay: Math.min(31, Math.max(1, parseInt(form.dueDay, 10) || 5)),
      startDate: form.startDate || todayISO(),
      lastPaidMonth: existing?.lastPaidMonth || '',
    };

    if (editingId) {
      await onUpdateEmi({ ...payload, id: editingId });
    } else {
      await onAddEmi(payload);
    }
    closeModal();
  };

  return (
    <div className="view-stack">
      <section className="kpi-grid-4" aria-label="EMI KPIs">
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total Monthly Commitment</span>
            <CreditCard size={17} className="text-indigo" />
          </div>
          <div className="kpi-value">
            {formatCurrency(kpis.monthlyCommitment, currency)}{' '}
            <span className="muted" style={{ fontSize: '0.9rem', fontWeight: 500 }}>
              / mo
            </span>
          </div>
          <div className="kpi-foot">
            <span className="pill">{pluralize(activeEmis.length, 'Active Loan')}</span>
            {kpis.emiToIncomePct !== null && (
              <span
                className={`kpi-pill ${
                  kpis.emiToIncomePct > 45
                    ? 'down'
                    : kpis.emiToIncomePct > 30
                    ? 'warn'
                    : 'up'
                }`}
                title="Monthly EMI Commitment as a percentage of Monthly Income"
              >
                {kpis.emiToIncomePct}% of income
              </span>
            )}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total Remaining Principal</span>
            <Wallet size={17} className="text-emerald" />
          </div>
          <div className="kpi-value">{formatCurrency(kpis.remainingPrincipal, currency)}</div>
          <div className="kpi-progress-foot">
            <span className="muted" style={{ fontSize: '0.76rem' }}>
              {formatCurrency(kpis.paidPrincipal, currency)} Paid ({kpis.repaidPct}% repaid)
            </span>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${kpis.repaidPct}%` }} />
            </div>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Active EMIs</span>
            <Users size={17} className="text-emerald" />
          </div>
          <div className="kpi-value">{activeEmis.length}</div>
          <div className="kpi-foot">
            <span className="kpi-pill up">{completedCount} Completed</span>
            <span className="muted">{kpis.unpaidCount} unpaid this month</span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Next Due Installment</span>
            <Calendar size={17} className="text-amber" />
          </div>
          <div className="kpi-value">
            {kpis.nextEmi
              ? formatCurrency(kpis.nextEmi.monthlyEmi, currency)
              : formatCurrency(0, currency)}
          </div>
          <div className="kpi-foot">
            {kpis.nextEmi ? (
              <>
                <span className="kpi-pill warn">
                  {getNextDueInfo(
                    kpis.nextEmi.dueDay,
                    kpis.nextEmi.startDate,
                    kpis.nextEmi.lastPaidMonth,
                    now
                  ).badge}
                </span>
                <span className="muted" style={{ fontSize: '0.76rem' }}>
                  {kpis.nextEmi.name}
                </span>
              </>
            ) : (
              <span className="muted">No upcoming installments</span>
            )}
          </div>
        </div>
      </section>

      {kpis.overdueList.length > 0 && (
        <div className="alert alert-error budget-alert-banner" role="alert">
          <AlertTriangle size={18} style={{ flexShrink: 0 }} />
          <div>
            <strong>Overdue Installments:</strong>{' '}
            {kpis.overdueList
              .map(
                (o) =>
                  `${o.name} (${formatCurrency(o.monthlyEmi, currency)} · ${o.overdueDays}d overdue)`
              )
              .join(' · ')}
          </div>
        </div>
      )}

      <div className="toolbar">
        <div className="segmented-control" role="tablist" aria-label="Filter EMIs">
          {[
            { id: 'ACTIVE', label: `Active (${activeEmis.length})` },
            { id: 'COMPLETED', label: `Completed (${completedCount})` },
            { id: 'ALL', label: `All (${emis.length})` },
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

        <div className="toolbar-filters">
          <div className="input-with-icon">
            <Search size={15} />
            <input
              type="text"
              placeholder="Search loans, lenders..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            value={lenderFilter}
            onChange={(e) => setLenderFilter(e.target.value)}
            aria-label="Filter by lender"
          >
            <option value="ALL">All Lenders</option>
            {lenders.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label="Sort EMIs"
          >
            <option value="DUE_DATE">Sort: Due Date</option>
            <option value="AMOUNT">Sort: Monthly EMI</option>
            <option value="REMAINING">Sort: Remaining Principal</option>
          </select>

          <button type="button" className="btn-primary" onClick={openAdd} disabled={busy}>
            <Plus size={16} />
            Add EMI
          </button>
        </div>
      </div>

      <div className="emi-tracker-layout">
        <div className="emi-cards-stack">
          {filteredEmis.length === 0 ? (
            <div className="panel empty-state">
              <CreditCard size={28} className="muted" />
              <p>No EMIs match your filters.</p>
              <button type="button" className="btn-secondary" onClick={openAdd}>
                <Plus size={16} /> Add your first EMI
              </button>
            </div>
          ) : (
            filteredEmis.map((emi) => {
              const isCompleted = emi.remainingTenure === 0;
              const paidThisMonth = emi.lastPaidMonth === currentMonth;
              const remainingPrincipal = emi.monthlyEmi * emi.remainingTenure;
              const paidMonths = emi.paidTenure || 0;
              const totalMonths = emi.totalTenure || paidMonths + emi.remainingTenure || 1;
              const paidPct = Math.min(100, Math.round((paidMonths / totalMonths) * 100));
              const dueInfo = getNextDueInfo(emi.dueDay, emi.startDate, emi.lastPaidMonth, now);

              return (
                <article
                  key={emi.id}
                  className={`panel emi-row-card ${isCompleted ? 'is-completed' : ''}`}
                >
                  <div className="emi-row-top">
                    <div className="emi-row-identity">
                      <div className="emi-lender-badge">
                        <Landmark size={18} />
                      </div>
                      <div>
                        <div className="muted" style={{ fontSize: '0.78rem' }}>
                          {emi.lender || 'Personal Loan'}
                        </div>
                        <div className="emi-title-row">
                          <h3>{emi.name}</h3>
                          <span className="pill">{emi.category}</span>
                        </div>
                      </div>
                    </div>

                    <div className="emi-row-status">
                      {isCompleted ? (
                        <span className="status-badge done">Completed</span>
                      ) : paidThisMonth ? (
                        <span className="status-badge done">Paid this month</span>
                      ) : overdueById.has(emi.id) ? (
                        <span className="status-badge urgent">
                          Overdue {overdueById.get(emi.id)}d
                        </span>
                      ) : (
                        <span className={`status-badge ${dueInfo.diffDays <= 5 ? 'pending' : 'done'}`}>
                          Due {dueInfo.label} · {dueInfo.badge}
                        </span>
                      )}
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => openEdit(emi)}
                        title="Edit EMI"
                        aria-label={`Edit ${emi.name}`}
                        disabled={busy}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon danger"
                        onClick={() => onDeleteEmi(emi.id)}
                        title="Delete EMI"
                        aria-label={`Delete ${emi.name}`}
                        disabled={busy}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  <div className="emi-row-bottom">
                    <div>
                      <span className="metric-label">Monthly EMI</span>
                      <div className="emi-row-figure">{formatCurrency(emi.monthlyEmi, currency)}</div>
                    </div>

                    <div>
                      <span className="metric-label">Remaining Principal</span>
                      <div className="emi-row-figure">
                        {formatCurrency(remainingPrincipal, currency)}
                      </div>
                      <div className="cell-sub">
                        Total {formatCurrency(emi.totalLoanAmount, currency)} · {emi.interestRate}%
                        Interest
                      </div>
                    </div>

                    <div className="emi-row-progress">
                      <div className="emi-row-progress-label">
                        <span>
                          {paidMonths} of {totalMonths} months paid ({paidPct}%)
                        </span>
                        <span className="muted">
                          {isCompleted
                            ? 'Finished'
                            : `Est. ${getProjectedCompletionDate(emi.remainingTenure, now)}`}
                        </span>
                      </div>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${paidPct}%` }} />
                      </div>
                    </div>

                    <div className="emi-row-cta">
                      <div className="emi-cta-group">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => setDetailEmiId(emi.id)}
                          title="Amortization schedule, foreclosure & interest savings calculator"
                        >
                          <BarChart3 size={14} />
                          Schedule
                        </button>
                        {!isCompleted &&
                          (paidThisMonth ? (
                            <>
                              <button type="button" className="btn-secondary btn-sm" disabled>
                                <CheckCircle2 size={14} className="text-emerald" />
                                Paid
                              </button>
                              <button
                                type="button"
                                className="btn-ghost btn-sm"
                                disabled={busy}
                                onClick={() => onRequestAdvancePay(emi)}
                                title="Record an explicit extra/advance installment"
                              >
                                <FastForward size={13} />
                                Advance Pay
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="btn-primary btn-sm"
                              disabled={busy}
                              onClick={() =>
                                onMarkEmiPaid(emi.id, {
                                  paymentDate: todayISO(),
                                  paymentMode: 'Bank Transfer',
                                })
                              }
                            >
                              <CheckCircle2 size={14} />
                              Pay Now
                            </button>
                          ))}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>

        <aside className="emi-side-widgets">
          <section className="panel">
            <div className="panel-header" style={{ marginBottom: '0.6rem' }}>
              <div>
                <h3>EMI Repayment Calendar</h3>
                <p className="muted" style={{ fontSize: '0.78rem' }}>
                  {calendarDays.title}
                </p>
              </div>
            </div>
            <div className="cal-weekdays">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            <div className="cal-grid">
              {calendarDays.cells.map((cell, idx) =>
                cell ? (
                  <div
                    key={cell.day}
                    className={`mini-cal-day ${cell.hasDue ? 'has-due' : ''} ${
                      cell.isToday ? 'is-today' : ''
                    }`}
                    title={cell.hasDue ? `EMI due on day ${cell.day}` : undefined}
                  >
                    {cell.day}
                  </div>
                ) : (
                  <span key={`empty-${idx}`} />
                )
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h3>Debt Breakdown</h3>
            </div>
            <BreakdownDoughnutChart
              entries={categoryBreakdown.entries}
              total={categoryBreakdown.total}
              centerLabel="Remaining"
              currency={currency}
              emptyText="No active EMI balances."
            />
          </section>

          <section className="panel">
            <div className="panel-header" style={{ marginBottom: '0.5rem' }}>
              <h3>Repayment Forecast</h3>
            </div>
            <div className="forecast-value">
              {formatCurrency(kpis.dueThisMonthAmt, currency)}
            </div>
            <p className="muted">
              {kpis.unpaidCount > 0
                ? `${pluralize(kpis.unpaidCount, 'unpaid EMI')} due this month`
                : 'No unpaid EMIs due this month'}
            </p>
          </section>
        </aside>
      </div>

      <Modal
        isOpen={modalOpen}
        onClose={closeModal}
        labelledBy="emi-modal-title"
        size="wide"
        busy={busy}
      >
        <div className="modal-header">
          <div className="modal-title-group">
            <div className="modal-icon-badge amber">
              <CreditCard size={20} />
            </div>
            <div>
              <h2 id="emi-modal-title">{editingId ? 'Edit EMI' : 'Add New EMI'}</h2>
              <p className="muted" style={{ fontSize: '0.82rem' }}>
                Track, analyze, and automate your loan installments and repayment schedule
              </p>
            </div>
          </div>
          <button type="button" className="btn-icon" onClick={closeModal} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="emi-modal-form" onSubmit={handleSubmit}>
          <div className="emi-modal-split">
            <div className="emi-form-col">
              <div className="form-section-title">LOAN INFORMATION</div>
              <div className="emi-grid-2">
                <label>
                  <span>Name *</span>
                  <div className="field-box">
                    <Tag size={15} className="field-icon" />
                    <input
                      type="text"
                      required
                      placeholder="Car Loan EMI"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                  </div>
                </label>

                <label>
                  <span>Lender</span>
                  <div className="field-box">
                    <Building2 size={15} className="field-icon" />
                    <input
                      type="text"
                      placeholder="HDFC Bank"
                      value={form.lender}
                      onChange={(e) => setForm({ ...form, lender: e.target.value })}
                    />
                  </div>
                </label>

                <label>
                  <span>Category</span>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                  >
                    {DEBT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>Total Loan Amount</span>
                  <div className="field-box">
                    <span className="field-prefix">{currencySymbol}</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="500000"
                      value={form.totalLoanAmount}
                      onChange={(e) => setForm({ ...form, totalLoanAmount: e.target.value })}
                    />
                  </div>
                  <small className="field-hint">Original principal amount</small>
                </label>
              </div>

              <div className="form-section-title">REPAYMENT &amp; INTEREST</div>
              <div className="emi-grid-2">
                <label>
                  <span>Monthly EMI *</span>
                  <div className="field-box">
                    <span className="field-prefix">{currencySymbol}</span>
                    <input
                      type="number"
                      required
                      min="1"
                      step="0.01"
                      placeholder="12500"
                      value={form.monthlyEmi}
                      onChange={(e) => setForm({ ...form, monthlyEmi: e.target.value })}
                    />
                    <span className="field-suffix">Month</span>
                  </div>
                </label>

                <label>
                  <span>Interest Rate (%)</span>
                  <div className="field-box">
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      placeholder="8.5"
                      value={form.interestRate}
                      onChange={(e) => setForm({ ...form, interestRate: e.target.value })}
                    />
                    <span className="field-suffix">%</span>
                  </div>
                </label>
              </div>

              <div className="form-section-title">TENURE &amp; SCHEDULE</div>
              <div className="emi-grid-3">
                <label>
                  <span>Total Tenure</span>
                  <div className="field-box">
                    <input
                      type="number"
                      min="1"
                      value={form.totalTenure}
                      onChange={(e) => handleTotalTenureChange(e.target.value)}
                    />
                    <span className="field-suffix">mo</span>
                  </div>
                </label>

                <label>
                  <span>Paid Tenure</span>
                  <div className="field-box">
                    <input
                      type="number"
                      min="0"
                      value={form.paidTenure}
                      onChange={(e) => handlePaidTenureChange(e.target.value)}
                    />
                    <span className="field-suffix">mo</span>
                  </div>
                </label>

                <label>
                  <span>Remaining Tenure *</span>
                  <div className="field-box">
                    <input
                      type="number"
                      required
                      min="0"
                      value={form.remainingTenure}
                      onChange={(e) => handleRemainingTenureChange(e.target.value)}
                    />
                    <span className="field-suffix">mo</span>
                  </div>
                </label>
              </div>
              {tenureNote && (
                <small className="field-hint text-amber" style={{ marginTop: '0.35rem' }}>
                  {tenureNote}
                </small>
              )}

              <div className="emi-grid-2" style={{ marginTop: '0.75rem' }}>
                <label>
                  <span>EMI Start Date</span>
                  <DatePicker
                    value={form.startDate}
                    onChange={(val) => setForm({ ...form, startDate: val })}
                    ariaLabel="EMI Start Date"
                  />
                </label>

                <label>
                  <span>Due Day of Month *</span>
                  <select
                    value={form.dueDay}
                    onChange={(e) => setForm({ ...form, dueDay: e.target.value })}
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>
                        {ordinalDay(d)}
                      </option>
                    ))}
                  </select>
                  <small className="field-hint">
                    Due every {ordinalDay(form.dueDay)} of the month
                  </small>
                </label>
              </div>

              <label className="switch-row">
                <input
                  type="checkbox"
                  checked={form.reminderEnabled}
                  onChange={(e) => setForm({ ...form, reminderEnabled: e.target.checked })}
                />
                <span className="switch-track" aria-hidden="true" />
                <span className="switch-label">Enable auto-pay reminder notification</span>
              </label>
            </div>

            <aside className="emi-preview-col">
              <div className="form-section-title">EMI PREVIEW</div>

              <div className="emi-preview-hero">
                <div className="preview-title-line">
                  <Building2 size={15} className="text-indigo" />
                  <span>
                    {form.lender.trim() || 'Lender'} · {form.name.trim() || 'New EMI'}
                  </span>
                </div>
                <div className="preview-amount">
                  {formatCurrency(preview.monthly, currency)}{' '}
                  <span className="preview-per">/ mo</span>
                </div>
                <div className="preview-due-row">
                  <span className="muted">Next Due: {preview.nextDue.label}</span>
                  <span className="status-badge pending">{preview.nextDue.badge}</span>
                </div>
              </div>

              <div className="emi-preview-card">
                <div className="preview-card-title">Loan Breakdown</div>
                <div className="muted" style={{ fontSize: '0.8rem', marginBottom: '0.45rem' }}>
                  {preview.paid} of {preview.total} Months Paid ({preview.paidPct}%)
                </div>
                <div className="progress-track" style={{ marginBottom: '0.85rem' }}>
                  <div className="progress-fill" style={{ width: `${preview.paidPct}%` }} />
                </div>

                <div className="preview-kv">
                  <span className="muted">Total Loan:</span>
                  <strong>{formatCurrency(preview.totalLoan, currency)}</strong>
                </div>
                <div className="preview-kv">
                  <span className="muted">Remaining:</span>
                  <strong>{formatCurrency(preview.remainingAmt, currency)}</strong>
                </div>
                <div className="preview-kv">
                  <span className="muted">Interest:</span>
                  <strong>{Number(form.interestRate) || 0}%</strong>
                </div>

                <div className="preview-timeline">
                  <CalendarClock size={18} className="text-indigo" />
                  <div>
                    <div className="muted" style={{ fontSize: '0.74rem' }}>
                      Projected Repayment Timeline:
                    </div>
                    <div className="strong" style={{ fontSize: '0.83rem' }}>
                      {preview.timeline}
                    </div>
                  </div>
                </div>
              </div>
            </aside>
          </div>

          <div className="emi-modal-footer">
            <button type="button" className="btn-secondary" onClick={closeModal}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={busy}>
              <CalendarClock size={16} />
              {editingId ? 'Save EMI' : 'Add EMI & Set Reminders'}
            </button>
          </div>
        </form>
      </Modal>

      <EmiDetailModal
        emi={detailEmi}
        transactions={transactions}
        currency={currency}
        busy={busy}
        onClose={() => setDetailEmiId(null)}
        onPrepayEmi={onPrepayEmi}
      />
    </div>
  );
}
