import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Pencil,
  PieChart,
  Plus,
  RefreshCcw,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import Modal from './Modal';
import MonthPicker from './MonthPicker';
import {
  EXPENSE_CATEGORIES,
  computeMonthlyBudgets,
  currentMonthISO,
  formatCurrency,
  getPreviousMonthISO,
  pluralize,
} from '../utils/format';

const EMPTY_BUDGET = {
  category: 'Food & Dining',
  monthlyLimit: '',
  rolloverEnabled: false,
};

export default function BudgetsView({
  budgets,
  transactions,
  currency,
  busy,
  onAddBudget,
  onUpdateBudget,
  onDeleteBudget,
}) {
  const [selectedMonth, setSelectedMonth] = useState(() => currentMonthISO());
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_BUDGET);

  const activeMonth = selectedMonth || currentMonthISO();
  const prevMonth = getPreviousMonthISO(activeMonth);

  const computedBudgets = useMemo(
    () => computeMonthlyBudgets(budgets, transactions, activeMonth),
    [budgets, transactions, activeMonth]
  );

  const summary = useMemo(() => {
    const totalBase = computedBudgets.reduce((s, b) => s + b.monthlyLimit, 0);
    const totalRollover = computedBudgets.reduce((s, b) => s + b.rolloverAmount, 0);
    const totalEffective = computedBudgets.reduce((s, b) => s + b.effectiveBudget, 0);
    const totalSpent = computedBudgets.reduce((s, b) => s + b.actualSpent, 0);
    const totalRemaining = Number((totalEffective - totalSpent).toFixed(2));
    const overspent = computedBudgets.filter((b) => b.status === 'overspent');
    const warnings = computedBudgets.filter((b) => b.status === 'warning');
    const usedPct =
      totalEffective > 0 ? Math.min(100, Math.round((totalSpent / totalEffective) * 1000) / 10) : 0;

    return {
      totalBase,
      totalRollover,
      totalEffective,
      totalSpent,
      totalRemaining,
      overspent,
      warnings,
      usedPct,
    };
  }, [computedBudgets]);

  const usedCategories = useMemo(
    () => new Set(budgets.map((b) => b.category)),
    [budgets]
  );

  const availableCategories = useMemo(() => {
    if (editingId) return EXPENSE_CATEGORIES;
    const remaining = EXPENSE_CATEGORIES.filter((c) => !usedCategories.has(c));
    return remaining.length > 0 ? remaining : EXPENSE_CATEGORIES;
  }, [editingId, usedCategories]);

  const openAdd = () => {
    setEditingId(null);
    const defaultCat =
      EXPENSE_CATEGORIES.find((c) => !usedCategories.has(c)) || EXPENSE_CATEGORIES[0];
    setForm({
      category: defaultCat,
      monthlyLimit: '',
      rolloverEnabled: true,
    });
    setModalOpen(true);
  };

  const openEdit = (budget) => {
    setEditingId(budget.id);
    setForm({
      category: budget.category,
      monthlyLimit: String(budget.monthlyLimit ?? ''),
      rolloverEnabled: Boolean(budget.rolloverEnabled),
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
    setForm(EMPTY_BUDGET);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const limit = Number(form.monthlyLimit);
    if (!form.category || !limit || limit <= 0) return;

    const payload = {
      category: form.category,
      monthlyLimit: limit,
      rolloverEnabled: Boolean(form.rolloverEnabled),
    };

    if (editingId) {
      await onUpdateBudget({ ...payload, id: editingId });
    } else {
      const existingSameCat = budgets.find((b) => b.category === form.category);
      if (existingSameCat) {
        await onUpdateBudget({ ...payload, id: existingSameCat.id });
      } else {
        await onAddBudget(payload);
      }
    }
    closeModal();
  };

  return (
    <div className="view-stack">
      <div className="toolbar">
        <p className="muted">
          Set monthly category budgets, monitor spending against limits, and carry forward unused
          amounts.
        </p>
        <div className="toolbar-actions">
          <MonthPicker
            value={activeMonth}
            onChange={(val) => setSelectedMonth(val || currentMonthISO())}
            ariaLabel="Select budget month"
          />
          <button type="button" className="btn-primary" onClick={openAdd} disabled={busy}>
            <Plus size={16} />
            Set Budget
          </button>
        </div>
      </div>

      <section className="kpi-grid-4" aria-label="Budget KPIs">
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total Monthly Budget</span>
            <PieChart size={17} className="text-indigo" />
          </div>
          <div className="kpi-value">{formatCurrency(summary.totalEffective, currency)}</div>
          <div className="kpi-foot">
            <span className="muted">
              Base: {formatCurrency(summary.totalBase, currency)}
              {summary.totalRollover > 0
                ? ` + ${formatCurrency(summary.totalRollover, currency)} rollover`
                : ''}
            </span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Actual Spent ({activeMonth})</span>
            <Wallet size={17} className="text-amber" />
          </div>
          <div className="kpi-value">{formatCurrency(summary.totalSpent, currency)}</div>
          <div className="kpi-progress-foot">
            <div className="progress-track">
              <div
                className={`progress-fill ${
                  summary.totalSpent > summary.totalEffective && summary.totalEffective > 0
                    ? 'danger'
                    : ''
                }`}
                style={{ width: `${summary.usedPct}%` }}
              />
            </div>
            <span className="muted" style={{ fontSize: '0.76rem' }}>
              {summary.usedPct}% of effective budget used
            </span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Remaining Budget</span>
            <CheckCircle2
              size={17}
              className={summary.totalRemaining < 0 ? 'text-danger' : 'text-emerald'}
            />
          </div>
          <div
            className={`kpi-value ${
              summary.totalRemaining < 0 ? 'text-danger' : summary.totalRemaining > 0 ? 'text-emerald' : ''
            }`}
          >
            {formatCurrency(summary.totalRemaining, currency)}
          </div>
          <div className="kpi-foot">
            <span
              className={`kpi-pill ${
                summary.totalRemaining < 0
                  ? 'down'
                  : summary.totalRemaining > 0
                  ? 'up'
                  : 'neutral'
              }`}
            >
              {summary.totalRemaining < 0
                ? 'Over Budget'
                : summary.totalRemaining > 0
                ? 'On Track'
                : 'Neutral'}
            </span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Overspending Alerts</span>
            <AlertTriangle
              size={17}
              className={summary.overspent.length > 0 ? 'text-danger' : 'muted'}
            />
          </div>
          <div className="kpi-value">{summary.overspent.length}</div>
          <div className="kpi-foot">
            <span className={`kpi-pill ${summary.overspent.length > 0 ? 'down' : 'up'}`}>
              {summary.overspent.length > 0
                ? `${pluralize(summary.overspent.length, 'category', 'categories')} over limit`
                : 'All within budget'}
            </span>
          </div>
        </div>
      </section>

      {summary.overspent.length > 0 && (
        <div className="alert alert-error budget-alert-banner" role="alert">
          <AlertTriangle size={18} style={{ flexShrink: 0 }} />
          <div>
            <strong>Overspending Alert:</strong>{' '}
            {summary.overspent
              .map(
                (b) =>
                  `${b.category} exceeded by ${formatCurrency(
                    Math.abs(b.remaining),
                    currency
                  )}`
              )
              .join(' · ')}
          </div>
        </div>
      )}

      {summary.overspent.length === 0 && summary.warnings.length > 0 && (
        <div className="alert alert-warn" role="status">
          <AlertTriangle size={16} style={{ flexShrink: 0 }} />
          <span>
            <strong>Approaching Limit:</strong>{' '}
            {summary.warnings.map((b) => `${b.category} (${b.usedPct}% used)`).join(' · ')}
          </span>
        </div>
      )}

      {computedBudgets.length === 0 ? (
        <div className="panel empty-state">
          <PieChart size={28} className="muted" />
          <p>No monthly category budgets configured yet.</p>
          <button type="button" className="btn-secondary" onClick={openAdd}>
            <Plus size={16} /> Set your first category budget
          </button>
        </div>
      ) : (
        <div className="emi-grid">
          {computedBudgets.map((b) => {
            const isOver = b.status === 'overspent';
            const isWarn = b.status === 'warning';
            const barWidth = Math.min(100, Math.max(0, b.usedPct));

            return (
              <article
                key={b.id}
                className={`panel emi-card ${isOver ? 'budget-card-over' : ''}`}
              >
                <div className="emi-card-header">
                  <div>
                    <div className="emi-title-row">
                      <h3>{b.category}</h3>
                      {isOver ? (
                        <span className="status-badge urgent">
                          Overspent by {formatCurrency(Math.abs(b.remaining), currency)}
                        </span>
                      ) : isWarn ? (
                        <span className="status-badge pending">{b.usedPct}% Used</span>
                      ) : (
                        <span className="status-badge done">On Track</span>
                      )}
                    </div>
                    <p className="muted" style={{ fontSize: '0.8rem' }}>
                      Base: {formatCurrency(b.monthlyLimit, currency)}
                      {b.rolloverEnabled && (
                        <>
                          {' '}
                          ·{' '}
                          <span className="text-indigo">
                            <RefreshCcw
                              size={11}
                              style={{ verticalAlign: 'middle', marginRight: '3px' }}
                            />
                            Rollover
                            {b.rolloverAmount > 0
                              ? ` +${formatCurrency(b.rolloverAmount, currency)} from ${prevMonth}`
                              : ' enabled'}
                          </span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="emi-card-actions">
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() => openEdit(b)}
                      title={`Edit ${b.category} budget`}
                      aria-label={`Edit ${b.category} budget`}
                      disabled={busy}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon danger"
                      onClick={() => onDeleteBudget(b.id)}
                      title={`Delete ${b.category} budget`}
                      aria-label={`Delete ${b.category} budget`}
                      disabled={busy}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <div className="emi-metrics">
                  <div>
                    <span className="metric-label">Effective Budget</span>
                    <span className="metric-value">
                      {formatCurrency(b.effectiveBudget, currency)}
                    </span>
                  </div>
                  <div>
                    <span className="metric-label">Actual Spent</span>
                    <span className={`metric-value ${isOver ? 'text-danger' : ''}`}>
                      {formatCurrency(b.actualSpent, currency)}
                    </span>
                  </div>
                  <div>
                    <span className="metric-label">{isOver ? 'Over By' : 'Remaining'}</span>
                    <span className={`metric-value ${isOver ? 'text-danger' : 'highlight'}`}>
                      {formatCurrency(Math.abs(b.remaining), currency)}
                    </span>
                  </div>
                </div>

                <div className="emi-progress-block">
                  <div className="progress-track">
                    <div
                      className={`progress-fill ${
                        isOver ? 'danger' : isWarn ? 'amber' : 'emerald'
                      }`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                  <div className="emi-progress-meta">
                    <span>{b.usedPct}% of budget used</span>
                    <span className="muted">{activeMonth}</span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={closeModal}
        labelledBy="budget-modal-title"
        size="sm"
        busy={busy}
      >
        <div className="modal-header">
          <div className="modal-title-group">
            <PieChart size={20} className="text-indigo" />
            <h2 id="budget-modal-title">
              {editingId ? 'Edit Category Budget' : 'Set Monthly Budget'}
            </h2>
          </div>
          <button type="button" className="btn-icon" onClick={closeModal} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          <div className="form-grid">
            <label className="span-2">
              <span>Expense Category *</span>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                disabled={Boolean(editingId)}
              >
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="span-2">
              <span>Monthly Budget Limit *</span>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                placeholder="e.g., 10000"
                value={form.monthlyLimit}
                onChange={(e) => setForm({ ...form, monthlyLimit: e.target.value })}
              />
            </label>
          </div>

          <label className="switch-row" style={{ marginTop: '0.4rem' }}>
            <input
              type="checkbox"
              checked={form.rolloverEnabled}
              onChange={(e) => setForm({ ...form, rolloverEnabled: e.target.checked })}
            />
            <span className="switch-track" aria-hidden="true" />
            <span className="switch-label">
              Enable monthly rollover (carry unused budget into next month)
            </span>
          </label>

          <div className="form-actions">
            <button type="button" className="btn-secondary" onClick={closeModal}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={busy}>
              {editingId ? 'Save Budget' : 'Set Budget'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
