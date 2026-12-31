import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Car,
  CheckCircle2,
  Eye,
  Flag,
  GraduationCap,
  Heart,
  Home,
  Laptop,
  Pencil,
  PiggyBank,
  Plane,
  Plus,
  Shield,
  Target,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { BreakdownDoughnutChart } from './Charts';
import DatePicker from './DatePicker';
import Modal from './Modal';
import {
  GOAL_CATEGORIES,
  PAYMENT_MODES,
  calculateGoalMetrics,
  currentMonthISO,
  formatCurrency,
  parseISODateLocal,
  pluralize,
  todayISO,
} from '../utils/format';

const CATEGORY_ICONS = {
  'Emergency Fund': Shield,
  Car,
  Travel: Plane,
  House: Home,
  Education: GraduationCap,
  Gadgets: Laptop,
  Wedding: Heart,
  Other: Target,
};

const SEGMENT_COLORS = ['#6ee7b7', '#38bdf8', '#a5b4fc', '#fcd34d', '#f9a8d4'];

function defaultTargetDateISO() {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return todayISO(d);
}

function formatExpectedMonth(iso) {
  const d = parseISODateLocal(iso);
  if (!d) return 'No date set';
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

function formatShortDate(iso) {
  const d = parseISODateLocal(iso);
  if (!d) return iso || '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

const EMPTY_GOAL = {
  name: '',
  category: 'Emergency Fund',
  targetAmount: '',
  savedAmount: '0',
  targetDate: defaultTargetDateISO(),
  notes: '',
};

export default function SavingsGoalsView({
  goals,
  currency,
  busy,
  onAddGoal,
  onUpdateGoal,
  onDeleteGoal,
  onContributeGoal,
}) {
  const [selectedGoalId, setSelectedGoalId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('ACTIVE'); // ACTIVE | COMPLETED | ALL
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_GOAL);

  const [contribTarget, setContribTarget] = useState(null);
  const [contribType, setContribType] = useState('Contributed'); // 'Contributed' | 'Withdrawn'
  const [contribAmount, setContribAmount] = useState('');
  const [contribDate, setContribDate] = useState(todayISO());
  const [contribMode, setContribMode] = useState('Bank Transfer');
  const [contribLogTx, setContribLogTx] = useState(true);

  const enrichedGoals = useMemo(
    () => goals.map((g) => ({ ...g, metrics: calculateGoalMetrics(g) })),
    [goals]
  );

  const selectedGoal = useMemo(
    () => enrichedGoals.find((g) => g.id === selectedGoalId) || null,
    [enrichedGoals, selectedGoalId]
  );

  const activeGoals = useMemo(
    () => enrichedGoals.filter((g) => !g.metrics.isCompleted),
    [enrichedGoals]
  );
  const completedCount = enrichedGoals.length - activeGoals.length;

  const filteredGoals = useMemo(() => {
    return enrichedGoals
      .filter((g) => {
        if (statusFilter === 'ACTIVE') return !g.metrics.isCompleted;
        if (statusFilter === 'COMPLETED') return g.metrics.isCompleted;
        return true;
      })
      .sort((a, b) => (a.targetDate || '9999-99-99').localeCompare(b.targetDate || '9999-99-99'));
  }, [enrichedGoals, statusFilter]);

  const kpis = useMemo(() => {
    const totalTarget = enrichedGoals.reduce((s, g) => s + g.targetAmount, 0);
    const totalSaved = enrichedGoals.reduce((s, g) => s + g.savedAmount, 0);
    const totalMonthlyRequired = activeGoals.reduce(
      (s, g) => s + g.metrics.requiredMonthlySavings,
      0
    );
    const overallPct =
      totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 1000) / 10) : 0;
    return { totalTarget, totalSaved, totalMonthlyRequired, overallPct };
  }, [enrichedGoals, activeGoals]);

  const formPreview = useMemo(() => {
    return calculateGoalMetrics({
      targetAmount: Number(form.targetAmount) || 0,
      savedAmount: Number(form.savedAmount) || 0,
      targetDate: form.targetDate,
    });
  }, [form.targetAmount, form.savedAmount, form.targetDate]);

  // Detail view derived analytics for the selected goal
  const detailStats = useMemo(() => {
    if (!selectedGoal) return null;
    const history = selectedGoal.contributions || [];
    const thisMonth = currentMonthISO();

    const contributedThisMonth = history
      .filter((c) => c.type === 'Contributed' && (c.date || '').startsWith(thisMonth))
      .reduce((s, c) => s + (Number(c.amount) || 0), 0);

    const totalWithdrawn = history
      .filter((c) => c.type === 'Withdrawn')
      .reduce((s, c) => s + (Number(c.amount) || 0), 0);

    const byModeMap = {};
    for (const c of history) {
      if (c.type === 'Contributed') {
        const mode = c.paymentMode || 'Bank Transfer';
        byModeMap[mode] = (byModeMap[mode] || 0) + (Number(c.amount) || 0);
      }
    }
    const modeEntries = Object.entries(byModeMap).sort((a, b) => b[1] - a[1]);
    const modeTotal = modeEntries.reduce((s, [, v]) => s + v, 0);

    const totalWithdrawnPct =
      selectedGoal.targetAmount > 0
        ? Math.min(
            100 - selectedGoal.metrics.progressPct,
            Math.round((totalWithdrawn / selectedGoal.targetAmount) * 1000) / 10
          )
        : 0;

    return {
      history,
      contributedThisMonth,
      totalWithdrawn,
      totalWithdrawnPct,
      modeEntries,
      modeTotal,
    };
  }, [selectedGoal]);

  const openAdd = () => {
    setEditingId(null);
    setForm({ ...EMPTY_GOAL, targetDate: defaultTargetDateISO() });
    setGoalModalOpen(true);
  };

  const openEdit = (goal) => {
    setEditingId(goal.id);
    setForm({
      name: goal.name || '',
      category: goal.category || 'Emergency Fund',
      targetAmount: String(goal.targetAmount ?? ''),
      savedAmount: String(goal.savedAmount ?? 0),
      targetDate: goal.targetDate || defaultTargetDateISO(),
      notes: goal.notes || '',
    });
    setGoalModalOpen(true);
  };

  const closeGoalModal = () => {
    setGoalModalOpen(false);
    setEditingId(null);
    setForm(EMPTY_GOAL);
  };

  const handleGoalSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.targetAmount || Number(form.targetAmount) <= 0) return;

    const payload = {
      name: form.name,
      category: form.category,
      targetAmount: Number(form.targetAmount),
      savedAmount: Math.max(0, Number(form.savedAmount) || 0),
      targetDate: form.targetDate || defaultTargetDateISO(),
      notes: form.notes,
    };

    if (editingId) {
      await onUpdateGoal({ ...payload, id: editingId });
    } else {
      await onAddGoal(payload);
    }
    closeGoalModal();
  };

  const openContribute = (goal, type = 'Contributed') => {
    setContribTarget(goal);
    setContribType(type);
    if (type === 'Withdrawn') {
      setContribAmount(String(Math.min(goal.savedAmount, Math.max(0, Math.round(goal.savedAmount * 0.25))) || ''));
      setContribLogTx(false);
    } else {
      const suggested =
        goal.metrics.requiredMonthlySavings > 0
          ? Math.min(goal.metrics.remainingAmount, Math.ceil(goal.metrics.requiredMonthlySavings))
          : goal.metrics.remainingAmount;
      setContribAmount(String(suggested > 0 ? suggested : ''));
      setContribLogTx(true);
    }
    setContribDate(todayISO());
    setContribMode('Bank Transfer');
  };

  const handleContributeSubmit = async (e) => {
    e.preventDefault();
    if (!contribTarget) return;
    const amt = Math.max(0, Number(contribAmount) || 0);
    if (amt <= 0) return;

    await onContributeGoal(contribTarget.id, {
      amount: amt,
      actionType: contribType,
      paymentDate: contribDate,
      paymentMode: contribMode,
      logExpense: contribType === 'Contributed' ? contribLogTx : false,
    });
    setContribTarget(null);
    setContribAmount('');
  };

  return (
    <div className="view-stack">
      {selectedGoal && detailStats ? (
        <>
          <div className="goal-detail-top">
            <div className="goal-detail-title">
              <button
                type="button"
                className="btn-icon"
                onClick={() => setSelectedGoalId(null)}
                aria-label="Back to all goals"
              >
                <ArrowLeft size={20} />
              </button>
              <div className="emi-lender-badge">
                {(() => {
                  const Icon = CATEGORY_ICONS[selectedGoal.category] || Target;
                  return <Icon size={20} />;
                })()}
              </div>
              <div>
                <h2 className="goal-detail-heading">{selectedGoal.name}</h2>
                <span className="muted" style={{ fontSize: '0.8rem' }}>
                  {selectedGoal.category}
                  {selectedGoal.notes ? ` · ${selectedGoal.notes}` : ''}
                </span>
              </div>
            </div>

            <div className="toolbar-actions">
              <button
                type="button"
                className="btn-pill-outline"
                onClick={() => openEdit(selectedGoal)}
                disabled={busy}
              >
                EDIT GOAL
              </button>
              <button
                type="button"
                className="btn-icon danger"
                onClick={() => onDeleteGoal(selectedGoal.id)}
                aria-label={`Delete ${selectedGoal.name}`}
                disabled={busy}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>

          <div className="goal-detail-row1">
            <section className="panel goal-plan-card">
              <div className="panel-header" style={{ marginBottom: '0.75rem' }}>
                <h3>Plan for this month</h3>
              </div>

              <div className="goal-plan-metrics">
                <div>
                  <span className="metric-label">Contributed</span>
                  <div className="strong" style={{ fontSize: '1.15rem' }}>
                    {formatCurrency(detailStats.contributedThisMonth, currency)}
                    <span className="muted" style={{ fontSize: '0.82rem', fontWeight: 500 }}>
                      /{formatCurrency(selectedGoal.metrics.requiredMonthlySavings, currency)}
                    </span>
                  </div>
                </div>
                <div>
                  <span className="metric-label">Required / Month</span>
                  <div className="strong" style={{ fontSize: '1.15rem' }}>
                    {formatCurrency(selectedGoal.metrics.requiredMonthlySavings, currency)}
                  </div>
                </div>
              </div>

              <div className="goal-area-sparkline" aria-hidden="true">
                <svg viewBox="0 0 280 72" className="svg-chart">
                  <defs>
                    <linearGradient id="goalAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.45" />
                      <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.04" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M 4 54 C 44 46, 72 58, 114 44 C 156 30, 198 44, 240 24 L 274 10 L 274 70 L 4 70 Z"
                    fill="url(#goalAreaGrad)"
                  />
                  <path
                    d="M 4 54 C 44 46, 72 58, 114 44 C 156 30, 198 44, 240 24 L 274 10"
                    fill="none"
                    stroke="#3b82f6"
                    strokeWidth="2.2"
                  />
                  <circle cx="274" cy="10" r="3.5" fill="#4f46e5" />
                </svg>
              </div>

              <div className="goal-plan-actions">
                <button
                  type="button"
                  className="btn-pill-primary"
                  disabled={busy}
                  onClick={() => openContribute(selectedGoal, 'Contributed')}
                >
                  CONTRIBUTE
                </button>
                <button
                  type="button"
                  className="btn-pill-outline"
                  disabled={busy || selectedGoal.savedAmount <= 0}
                  onClick={() => openContribute(selectedGoal, 'Withdrawn')}
                >
                  WITHDRAW
                </button>
              </div>
            </section>

            <section className="panel goal-progress-card">
              <div className="panel-header" style={{ marginBottom: '1rem' }}>
                <h3>Goal progress</h3>
              </div>

              <div className="goal-bar-thick-wrap">
                <div className="goal-bar-thick">
                  <div
                    className="goal-bar-available"
                    style={{ width: `${selectedGoal.metrics.progressPct}%` }}
                  />
                  {detailStats.totalWithdrawnPct > 0 && (
                    <div
                      className="goal-bar-withdrawn"
                      style={{ width: `${detailStats.totalWithdrawnPct}%` }}
                    />
                  )}
                  <span className="goal-bar-pct">{selectedGoal.metrics.progressPct}%</span>
                </div>
                <div className="goal-bar-callout">
                  <strong>{formatCurrency(selectedGoal.savedAmount, currency)}</strong> saved so far
                </div>
              </div>

              <div className="goal-progress-footer">
                <div className="goal-legend-col">
                  <div className="goal-legend-item">
                    <span className="legend-square" style={{ backgroundColor: '#56b4e9' }} />
                    <span>Available {formatCurrency(selectedGoal.savedAmount, currency)}</span>
                  </div>
                  <div className="goal-legend-item">
                    <span className="legend-square" style={{ backgroundColor: '#cfe8f9' }} />
                    <span>
                      Left to save {formatCurrency(selectedGoal.metrics.remainingAmount, currency)}
                    </span>
                  </div>
                  <div className="goal-legend-item">
                    <span className="legend-square" style={{ backgroundColor: '#9b7ed9' }} />
                    <span>Withdrawn {formatCurrency(detailStats.totalWithdrawn, currency)}</span>
                  </div>
                </div>

                <div className="goal-target-summary">
                  <div className="goal-target-flag">
                    <Flag size={16} />
                    <strong>Goal {formatCurrency(selectedGoal.targetAmount, currency)}</strong>
                  </div>
                  <span className="muted" style={{ fontSize: '0.82rem' }}>
                    Expected {formatExpectedMonth(selectedGoal.targetDate)}
                  </span>
                </div>
              </div>
            </section>
          </div>

          <section className="panel goal-detail-bottom3">
            <div>
              <h3 style={{ marginBottom: '0.85rem' }}>Funding Split</h3>
              <BreakdownDoughnutChart
                entries={detailStats.modeEntries}
                total={detailStats.modeTotal}
                centerLabel="Contributed"
                currency={currency}
                emptyText="No contributions logged yet."
              />
            </div>

            <div>
              <h3 style={{ marginBottom: '0.85rem' }}>Funded by Payment Mode</h3>
              {detailStats.modeEntries.length === 0 ? (
                <p className="muted">Add a contribution to see funding distribution.</p>
              ) : (
                <>
                  <div className="funded-seg-bar">
                    {detailStats.modeEntries.map(([mode, val], idx) => {
                      const pct = Math.round((val / detailStats.modeTotal) * 100);
                      return (
                        <div
                          key={mode}
                          className="funded-seg-slice"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: SEGMENT_COLORS[idx % SEGMENT_COLORS.length],
                          }}
                          title={`${mode}: ${pct}%`}
                        >
                          {pct >= 14 ? `${pct}%` : ''}
                        </div>
                      );
                    })}
                  </div>
                  <div className="funded-mode-list">
                    {detailStats.modeEntries.map(([mode, val], idx) => (
                      <div key={mode} className="funded-mode-row">
                        <span
                          className="funded-mode-bar"
                          style={{ backgroundColor: SEGMENT_COLORS[idx % SEGMENT_COLORS.length] }}
                        />
                        <span className="funded-mode-name">{mode}</span>
                        <strong className="nowrap">{formatCurrency(val, currency)}</strong>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div>
              <h3 style={{ marginBottom: '0.85rem' }}>Contribution History</h3>
              {detailStats.history.length === 0 ? (
                <p className="muted">No contributions or withdrawals recorded yet.</p>
              ) : (
                <div className="contrib-history-list">
                  {detailStats.history.slice(0, 8).map((entry) => (
                    <div key={entry.id} className="contrib-history-row">
                      <span className="muted nowrap" style={{ fontSize: '0.82rem' }}>
                        {formatShortDate(entry.date)}
                      </span>
                      <span
                        className={`status-badge ${
                          entry.type === 'Contributed' ? 'done' : 'neutral'
                        }`}
                      >
                        {entry.type}
                      </span>
                      <strong className="nowrap">{formatCurrency(entry.amount, currency)}</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </>
      ) : (
        <>
          <section className="kpi-grid-4" aria-label="Savings Goals KPIs">
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Total Goal Target</span>
                <Target size={17} className="text-indigo" />
              </div>
              <div className="kpi-value">{formatCurrency(kpis.totalTarget, currency)}</div>
              <div className="kpi-foot">
                <span className="muted">{pluralize(enrichedGoals.length, 'savings goal')}</span>
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Total Saved</span>
                <PiggyBank size={17} className="text-emerald" />
              </div>
              <div className="kpi-value text-emerald">
                {formatCurrency(kpis.totalSaved, currency)}
              </div>
              <div className="kpi-progress-foot">
                <div className="progress-track">
                  <div className="progress-fill emerald" style={{ width: `${kpis.overallPct}%` }} />
                </div>
                <span className="muted" style={{ fontSize: '0.76rem' }}>
                  {kpis.overallPct}% of total target achieved
                </span>
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Required Monthly Savings</span>
                <CalendarClock size={17} className="text-amber" />
              </div>
              <div className="kpi-value">
                {formatCurrency(kpis.totalMonthlyRequired, currency)}{' '}
                <span className="muted" style={{ fontSize: '0.9rem', fontWeight: 500 }}>
                  / mo
                </span>
              </div>
              <div className="kpi-foot">
                <span className="muted">To hit all active target dates</span>
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Active Goals</span>
                <CheckCircle2 size={17} className="text-emerald" />
              </div>
              <div className="kpi-value">{activeGoals.length}</div>
              <div className="kpi-foot">
                <span className="kpi-pill up">{completedCount} Completed</span>
              </div>
            </div>
          </section>

          <div className="toolbar">
            <div className="segmented-control" role="tablist" aria-label="Filter goals">
              {[
                { id: 'ACTIVE', label: `Active (${activeGoals.length})` },
                { id: 'COMPLETED', label: `Completed (${completedCount})` },
                { id: 'ALL', label: `All (${enrichedGoals.length})` },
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

            <button type="button" className="btn-primary" onClick={openAdd} disabled={busy}>
              <Plus size={16} />
              Add Goal
            </button>
          </div>

          {filteredGoals.length === 0 ? (
            <div className="panel empty-state">
              <Target size={28} className="muted" />
              <p>
                {statusFilter === 'ACTIVE' && completedCount > 0
                  ? 'All savings goals are completed!'
                  : statusFilter === 'COMPLETED'
                  ? 'No completed goals yet.'
                  : 'No savings goals created yet.'}
              </p>
              <button type="button" className="btn-secondary" onClick={openAdd}>
                <Plus size={16} /> Create a Savings Goal
              </button>
            </div>
          ) : (
            <div className="emi-grid">
              {filteredGoals.map((goal) => {
                const Icon = CATEGORY_ICONS[goal.category] || Target;
                const {
                  remainingAmount,
                  progressPct,
                  isCompleted,
                  isOverdue,
                  monthsLeft,
                  requiredMonthlySavings,
                } = goal.metrics;

                return (
                  <article
                    key={goal.id}
                    className={`panel emi-card ${isCompleted ? 'is-completed' : ''}`}
                  >
                    <div className="emi-card-header">
                      <div className="emi-row-identity">
                        <div className="emi-lender-badge">
                          <Icon size={18} />
                        </div>
                        <div>
                          <div className="emi-title-row">
                            <button
                              type="button"
                              className="goal-title-btn"
                              onClick={() => setSelectedGoalId(goal.id)}
                            >
                              {goal.name}
                            </button>
                            <span className="pill">{goal.category}</span>
                          </div>
                          <p className="muted" style={{ fontSize: '0.8rem' }}>
                            Target: {goal.targetDate || 'No date'}
                            {isCompleted ? (
                              <>
                                {' '}
                                · <span className="text-emerald strong">Goal Reached!</span>
                              </>
                            ) : isOverdue ? (
                              <>
                                {' '}
                                · <span className="text-danger strong">Past target date</span>
                              </>
                            ) : (
                              <> · {pluralize(monthsLeft, 'month')} left</>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="emi-card-actions">
                        <button
                          type="button"
                          className="btn-icon"
                          onClick={() => setSelectedGoalId(goal.id)}
                          title={`View ${goal.name} details`}
                          aria-label={`View ${goal.name} details`}
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          onClick={() => openEdit(goal)}
                          title={`Edit ${goal.name}`}
                          aria-label={`Edit ${goal.name}`}
                          disabled={busy}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon danger"
                          onClick={() => onDeleteGoal(goal.id)}
                          title={`Delete ${goal.name}`}
                          aria-label={`Delete ${goal.name}`}
                          disabled={busy}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>

                    <div className="emi-metrics">
                      <div>
                        <span className="metric-label">Saved</span>
                        <span className="metric-value highlight">
                          {formatCurrency(goal.savedAmount, currency)}
                        </span>
                      </div>
                      <div>
                        <span className="metric-label">Target</span>
                        <span className="metric-value">
                          {formatCurrency(goal.targetAmount, currency)}
                        </span>
                      </div>
                      <div>
                        <span className="metric-label">Required / Mo</span>
                        <span className="metric-value text-indigo">
                          {formatCurrency(requiredMonthlySavings, currency)}
                        </span>
                      </div>
                    </div>

                    <div className="emi-progress-block">
                      <div className="progress-track">
                        <div
                          className="progress-fill emerald"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <div className="emi-progress-meta">
                        <span>
                          {progressPct}% saved · {formatCurrency(remainingAmount, currency)}{' '}
                          remaining
                        </span>
                        {goal.notes && <span className="muted">{goal.notes}</span>}
                      </div>
                    </div>

                    {!isCompleted && (
                      <div className="emi-card-footer">
                        <div className="emi-footer-buttons">
                          <button
                            type="button"
                            className="btn-pay-emi"
                            disabled={busy}
                            onClick={() => openContribute(goal, 'Contributed')}
                          >
                            <Wallet size={15} />
                            Add Contribution
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => setSelectedGoalId(goal.id)}
                          >
                            Details
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      <Modal
        isOpen={goalModalOpen}
        onClose={closeGoalModal}
        labelledBy="goal-modal-title"
        busy={busy}
      >
        <div className="modal-header">
          <div className="modal-title-group">
            <Target size={20} className="text-indigo" />
            <h2 id="goal-modal-title">{editingId ? 'Edit Savings Goal' : 'Create Savings Goal'}</h2>
          </div>
          <button type="button" className="btn-icon" onClick={closeGoalModal} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="modal-body" onSubmit={handleGoalSubmit}>
          <div className="form-grid">
            <label>
              <span>Goal Name *</span>
              <input
                type="text"
                required
                placeholder="e.g., 6-Month Emergency Fund, New Car"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>

            <label>
              <span>Category</span>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {GOAL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Target Amount *</span>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                placeholder="e.g., 300000"
                value={form.targetAmount}
                onChange={(e) => setForm({ ...form, targetAmount: e.target.value })}
              />
            </label>

            <label>
              <span>Already Saved</span>
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="0"
                value={form.savedAmount}
                onChange={(e) => setForm({ ...form, savedAmount: e.target.value })}
              />
            </label>

            <label>
              <span>Target Date *</span>
              <DatePicker
                value={form.targetDate}
                onChange={(val) => setForm({ ...form, targetDate: val })}
                ariaLabel="Target Date"
              />
            </label>

            <label>
              <span>Notes</span>
              <input
                type="text"
                placeholder="Optional note"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </label>
          </div>

          {Number(form.targetAmount) > 0 && (
            <div className="emi-form-preview">
              <div>
                <span className="muted">Remaining to Save:</span>{' '}
                <strong>{formatCurrency(formPreview.remainingAmount, currency)}</strong>
              </div>
              <div>
                <span className="muted">Required Monthly Savings:</span>{' '}
                <strong className="text-indigo">
                  {formatCurrency(formPreview.requiredMonthlySavings, currency)} / mo
                </strong>
              </div>
            </div>
          )}

          <div className="form-actions">
            <button type="button" className="btn-secondary" onClick={closeGoalModal}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={busy}>
              {editingId ? 'Save Goal' : 'Create Goal'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(contribTarget)}
        onClose={() => setContribTarget(null)}
        labelledBy="contrib-modal-title"
        size="sm"
        busy={busy}
      >
        {contribTarget && (
          <>
            <div className="modal-header">
              <div className="modal-title-group">
                <PiggyBank size={20} className="text-emerald" />
                <h2 id="contrib-modal-title">
                  {contribType === 'Withdrawn' ? 'Withdraw from Goal' : 'Add Contribution'}
                </h2>
              </div>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setContribTarget(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form className="modal-body" onSubmit={handleContributeSubmit}>
              <p className="muted">
                {contribType === 'Withdrawn' ? (
                  <>
                    Withdrawing from <strong>{contribTarget.name}</strong> (Available:{' '}
                    <strong>{formatCurrency(contribTarget.savedAmount, currency)}</strong>).
                  </>
                ) : (
                  <>
                    Contributing to <strong>{contribTarget.name}</strong> (Remaining:{' '}
                    <strong>
                      {formatCurrency(contribTarget.metrics.remainingAmount, currency)}
                    </strong>
                    ).
                  </>
                )}
              </p>

              <div className="form-grid">
                <label className="span-2">
                  <span>
                    {contribType === 'Withdrawn' ? 'Withdraw Amount *' : 'Contribution Amount *'}
                  </span>
                  <input
                    type="number"
                    required
                    min="0.01"
                    max={contribType === 'Withdrawn' ? contribTarget.savedAmount : undefined}
                    step="0.01"
                    value={contribAmount}
                    onChange={(e) => setContribAmount(e.target.value)}
                  />
                </label>

                <label>
                  <span>Date *</span>
                  <DatePicker
                    value={contribDate}
                    onChange={setContribDate}
                    ariaLabel="Contribution Date"
                  />
                </label>

                <label>
                  <span>Payment Mode</span>
                  <select value={contribMode} onChange={(e) => setContribMode(e.target.value)}>
                    {PAYMENT_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {contribType === 'Contributed' && (
                <label className="switch-row" style={{ marginTop: '0.4rem' }}>
                  <input
                    type="checkbox"
                    checked={contribLogTx}
                    onChange={(e) => setContribLogTx(e.target.checked)}
                  />
                  <span className="switch-track" aria-hidden="true" />
                  <span className="switch-label">
                    Also log contribution in Income &amp; Expenses ledger
                  </span>
                </label>
              )}

              <div className="form-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setContribTarget(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={busy}>
                  {contribType === 'Withdrawn' ? 'Confirm Withdrawal' : 'Save Contribution'}
                </button>
              </div>
            </form>
          </>
        )}
      </Modal>
    </div>
  );
}
