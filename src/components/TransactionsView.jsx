import { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Receipt, Repeat, Search, Trash2, X } from 'lucide-react';
import { BreakdownDoughnutChart } from './Charts';
import DatePicker from './DatePicker';
import MonthPicker from './MonthPicker';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_MODES,
  currentMonthISO,
  exportTransactionsToCsv,
  formatCurrency,
  todayISO,
} from '../utils/format';

const EMPTY_TX = {
  date: todayISO(),
  type: 'Expense',
  category: 'Food & Dining',
  description: '',
  amount: '',
  paymentMode: 'UPI',
  isRecurring: false,
};

const PAGE_SIZE = 8;

export default function TransactionsView({
  transactions,
  currency,
  busy,
  onAddTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
}) {
  const [form, setForm] = useState(EMPTY_TX);
  const [editingId, setEditingId] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL'); // ALL | Income | Expense
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [paymentFilter, setPaymentFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('');
  const [page, setPage] = useState(1);

  const allCategories = useMemo(
    () => [...new Set([...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES])],
    []
  );

  const monthScoped = useMemo(() => {
    if (!monthFilter) return transactions;
    return transactions.filter((t) => (t.date || '').startsWith(monthFilter));
  }, [transactions, monthFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthScoped
      .filter((tx) => {
        if (typeFilter !== 'ALL' && tx.type !== typeFilter) return false;
        if (categoryFilter !== 'ALL' && tx.category !== categoryFilter) return false;
        if (paymentFilter !== 'ALL' && tx.paymentMode !== paymentFilter) return false;
        if (q) {
          const hay = `${tx.description} ${tx.category} ${tx.paymentMode} ${tx.type}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [monthScoped, search, typeFilter, categoryFilter, paymentFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const counts = useMemo(() => {
    const inc = monthScoped.filter((t) => t.type === 'Income').length;
    const exp = monthScoped.filter((t) => t.type === 'Expense').length;
    return { all: monthScoped.length, inc, exp };
  }, [monthScoped]);

  const kpis = useMemo(() => {
    const income = monthScoped
      .filter((t) => t.type === 'Income')
      .reduce((s, t) => s + t.amount, 0);
    const expense = monthScoped
      .filter((t) => t.type === 'Expense')
      .reduce((s, t) => s + t.amount, 0);
    const net = income - expense;
    const savingsRate = income > 0 ? Math.max(0, Math.round((net / income) * 1000) / 10) : 0;
    return { income, expense, net, savingsRate };
  }, [monthScoped]);

  const topExpenseCategories = useMemo(() => {
    const map = {};
    let totalExp = 0;
    for (const t of monthScoped) {
      if (t.type === 'Expense') {
        map[t.category] = (map[t.category] || 0) + t.amount;
        totalExp += t.amount;
      }
    }
    return {
      totalExp,
      list: Object.entries(map)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5),
    };
  }, [monthScoped]);

  const spendingSummary = useMemo(() => {
    const expList = monthScoped.filter((t) => t.type === 'Expense');
    if (expList.length === 0) {
      return { avgDaily: 0, peakDay: '—', mostFrequent: '—' };
    }
    const byDate = {};
    const byCatCount = {};
    for (const t of expList) {
      byDate[t.date] = (byDate[t.date] || 0) + t.amount;
      byCatCount[t.category] = (byCatCount[t.category] || 0) + 1;
    }
    const uniqueDays = Object.keys(byDate).length || 1;
    const totalExp = expList.reduce((s, t) => s + t.amount, 0);
    const avgDaily = totalExp / uniqueDays;
    const peakEntry = Object.entries(byDate).sort((a, b) => b[1] - a[1])[0];
    const freqEntry = Object.entries(byCatCount).sort((a, b) => b[1] - a[1])[0];

    return {
      avgDaily,
      peakDay: peakEntry ? `${peakEntry[0]} (${formatCurrency(peakEntry[1], currency)})` : '—',
      mostFrequent: freqEntry ? `${freqEntry[0]} (${freqEntry[1]}x)` : '—',
    };
  }, [monthScoped, currency]);

  const pendingRecurring = useMemo(() => {
    const thisMonth = currentMonthISO();
    const thisMonthKeys = new Set(
      transactions
        .filter((t) => (t.date || '').startsWith(thisMonth))
        .map((t) => `${t.type}|${t.category}|${t.description}|${t.amount}`)
    );

    const seenTemplates = new Set();
    const due = [];
    const sorted = [...transactions].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    for (const t of sorted) {
      if (!t.isRecurring) continue;
      const key = `${t.type}|${t.category}|${t.description}|${t.amount}`;
      if (seenTemplates.has(key)) continue;
      seenTemplates.add(key);
      if (!thisMonthKeys.has(key)) {
        due.push(t);
      }
    }
    return due;
  }, [transactions]);

  const handleLogAllRecurring = async () => {
    const thisMonth = currentMonthISO();
    for (const tpl of pendingRecurring) {
      const day = String(tpl.date || todayISO()).slice(8, 10) || '01';
      await onAddTransaction({
        date: `${thisMonth}-${day}`,
        type: tpl.type,
        category: tpl.category,
        description: tpl.description,
        amount: tpl.amount,
        paymentMode: tpl.paymentMode,
        isRecurring: true,
      });
    }
  };

  const openAdd = () => {
    setEditingId(null);
    setForm({ ...EMPTY_TX, date: todayISO() });
    setModalOpen(true);
  };

  const openEdit = (tx) => {
    setEditingId(tx.id);
    setForm({
      date: tx.date || todayISO(),
      type: tx.type || 'Expense',
      category: tx.category || 'Other',
      description: tx.description || '',
      amount: String(tx.amount ?? ''),
      paymentMode: tx.paymentMode || 'UPI',
      isRecurring: Boolean(tx.isRecurring),
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
    setForm(EMPTY_TX);
  };

  const handleTypeChange = (nextType) => {
    const validCats = nextType === 'Income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    setForm({
      ...form,
      type: nextType,
      category: validCats.includes(form.category) ? form.category : validCats[0],
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.amount || Number(form.amount) <= 0) return;

    const payload = {
      ...form,
      amount: Number(form.amount),
    };

    if (editingId) {
      await onUpdateTransaction({ ...payload, id: editingId });
    } else {
      await onAddTransaction(payload);
    }
    closeModal();
  };

  const formCategories = form.type === 'Income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div className="view-stack">
      <div className="toolbar">
        <p className="muted">Record, monitor, and categorize your cash flow, earnings, and spending.</p>
        <div className="toolbar-actions">
          <MonthPicker
            value={monthFilter}
            onChange={(val) => {
              setMonthFilter(val);
              setPage(1);
            }}
            ariaLabel="Filter transactions by month"
          />
          <button type="button" className="btn-primary" onClick={openAdd} disabled={busy}>
            <Plus size={16} />
            Add Transaction
          </button>
        </div>
      </div>

      <section className="kpi-grid-3" aria-label="Transactions KPIs">
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total Income</span>
          </div>
          <div className="kpi-foot kpi-foot-split">
            <div>
              <div className="kpi-value text-emerald">
                +{formatCurrency(kpis.income, currency)}
              </div>
              <div className="muted" style={{ fontSize: '0.78rem' }}>
                {counts.inc} deposit{counts.inc === 1 ? '' : 's'}
              </div>
            </div>
            <svg width="72" height="24" viewBox="0 0 72 24" aria-hidden="true">
              <polyline
                fill="none"
                stroke="#10b981"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points="2,20 18,14 34,16 50,8 70,3"
              />
            </svg>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total Expenses</span>
          </div>
          <div className="kpi-foot kpi-foot-split">
            <div>
              <div className="kpi-value text-rose">
                −{formatCurrency(kpis.expense, currency)}
              </div>
              <div className="muted" style={{ fontSize: '0.78rem' }}>
                {counts.exp} transaction{counts.exp === 1 ? '' : 's'}
              </div>
            </div>
            <svg width="72" height="24" viewBox="0 0 72 24" aria-hidden="true">
              <polyline
                fill="none"
                stroke="#e11d48"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points="2,4 20,10 38,8 54,16 70,20"
              />
            </svg>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Net Cash Flow / Savings</span>
          </div>
          <div className="kpi-value" style={{ color: kpis.net >= 0 ? 'var(--sky)' : 'var(--danger)' }}>
            {formatCurrency(kpis.net, currency)}
          </div>
          <div className="kpi-progress-foot">
            <div className="progress-track">
              <div
                className="progress-fill emerald"
                style={{ width: `${Math.min(100, kpis.savingsRate)}%` }}
              />
            </div>
            <span className="muted" style={{ fontSize: '0.76rem' }}>
              Savings Rate: {kpis.savingsRate}% · {kpis.net >= 0 ? 'Positive balance' : 'Deficit'}
            </span>
          </div>
        </div>
      </section>

      <div className="toolbar">
        <div className="toolbar-filters">
          <div className="input-with-icon">
            <Search size={15} />
            <input
              type="text"
              placeholder="Search description, category..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div className="segmented-control" role="tablist" aria-label="Filter by type">
            {[
              { id: 'ALL', label: `All (${counts.all})` },
              { id: 'Income', label: `Income (${counts.inc})` },
              { id: 'Expense', label: `Expense (${counts.exp})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={typeFilter === tab.id ? 'active' : ''}
                onClick={() => {
                  setTypeFilter(tab.id);
                  setPage(1);
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by category"
          >
            <option value="ALL">Category: All</option>
            {allCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={paymentFilter}
            onChange={(e) => {
              setPaymentFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by payment method"
          >
            <option value="ALL">Payment: All</option>
            {PAYMENT_MODES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          className="btn-secondary"
          disabled={filtered.length === 0}
          onClick={() => {
            const csv = exportTransactionsToCsv(filtered);
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `transactions-${todayISO()}.csv`;
            a.click();
            URL.revokeObjectURL(url);
          }}
        >
          <Download size={15} />
          Export CSV
        </button>
      </div>

      {pendingRecurring.length > 0 && (
        <div className="panel debt-strategy-banner">
          <div className="debt-strategy-left">
            <Repeat size={18} className="text-indigo" />
            <div>
              <div className="strong">
                {pendingRecurring.length} Recurring item{pendingRecurring.length === 1 ? '' : 's'} not
                logged this month
              </div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>
                {pendingRecurring
                  .slice(0, 3)
                  .map((r) => `${r.description || r.category} (${formatCurrency(r.amount, currency)})`)
                  .join(' · ')}
                {pendingRecurring.length > 3 ? ` +${pendingRecurring.length - 3} more` : ''}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn-primary btn-sm"
            disabled={busy}
            onClick={handleLogAllRecurring}
          >
            <Repeat size={14} />
            Log All for This Month
          </button>
        </div>
      )}

      <div className="emi-tracker-layout">
        <div className="panel table-panel">
          <div className="panel-header">
            <h3>Transactions Ledger</h3>
          </div>

          {filtered.length === 0 ? (
            <div className="empty-state">
              <Receipt size={28} className="muted" />
              <p>No transactions match your filters.</p>
              <button type="button" className="btn-secondary" onClick={openAdd}>
                <Plus size={16} /> Add Transaction
              </button>
            </div>
          ) : (
            <>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Description</th>
                      <th>Category</th>
                      <th>Payment Method</th>
                      <th>Type</th>
                      <th className="num">Amount</th>
                      <th className="actions-col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedRows.map((tx) => (
                      <tr key={tx.id}>
                        <td className="nowrap muted">{tx.date}</td>
                        <td className="cell-title">
                          <div className="emi-title-row">
                            <span>{tx.description || '—'}</span>
                            {tx.isRecurring && (
                              <span className="status-badge priority" title="Recurring monthly">
                                <Repeat size={11} style={{ marginRight: '3px', verticalAlign: 'middle' }} />
                                Recurring
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <span className="pill">{tx.category}</span>
                        </td>
                        <td className="muted">{tx.paymentMode}</td>
                        <td>
                          <span className={`status-badge ${tx.type === 'Income' ? 'done' : 'urgent'}`}>
                            {tx.type}
                          </span>
                        </td>
                        <td
                          className={`num strong ${
                            tx.type === 'Income' ? 'text-emerald' : 'text-rose'
                          }`}
                        >
                          {tx.type === 'Income' ? '+' : '−'}
                          {formatCurrency(tx.amount, currency)}
                        </td>
                        <td className="actions-col">
                          <button
                            type="button"
                            className="btn-icon"
                            onClick={() => openEdit(tx)}
                            title="Edit transaction"
                            disabled={busy}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon danger"
                            onClick={() => onDeleteTransaction(tx.id)}
                            title="Delete transaction"
                            disabled={busy}
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pagination-row">
                <span className="muted" style={{ fontSize: '0.8rem' }}>
                  Showing {(safePage - 1) * PAGE_SIZE + 1}–
                  {Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length} transactions
                </span>
                {totalPages > 1 && (
                  <div className="pagination-controls">
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </button>
                    <span className="muted" style={{ fontSize: '0.8rem' }}>
                      Page {safePage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <aside className="emi-side-widgets">
          <section className="panel">
            <div className="panel-header" style={{ marginBottom: '0.6rem' }}>
              <h3>Cash Flow Breakdown</h3>
            </div>
            <BreakdownDoughnutChart
              entries={[
                ['Earned', kpis.income],
                ['Spent', kpis.expense],
              ].filter(([, v]) => v > 0)}
              total={kpis.income + kpis.expense}
              centerLabel="Cash Flow"
              currency={currency}
              emptyText="No transactions to chart."
            />
          </section>

          <section className="panel">
            <div className="panel-header" style={{ marginBottom: '0.6rem' }}>
              <h3>Top Expense Categories</h3>
            </div>
            {topExpenseCategories.list.length === 0 ? (
              <p className="muted">No expense data yet.</p>
            ) : (
              <div className="breakdown-list">
                {topExpenseCategories.list.map(([cat, amt]) => {
                  const pct =
                    topExpenseCategories.totalExp > 0
                      ? Math.round((amt / topExpenseCategories.totalExp) * 1000) / 10
                      : 0;
                  return (
                    <div key={cat} className="breakdown-item">
                      <div className="breakdown-row">
                        <span>{cat}</span>
                        <span className="strong">
                          {formatCurrency(amt, currency)}{' '}
                          <span className="muted" style={{ fontWeight: 500 }}>
                            {pct}%
                          </span>
                        </span>
                      </div>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-header" style={{ marginBottom: '0.6rem' }}>
              <h3>Spending Summary</h3>
            </div>
            <div className="preview-kv">
              <span className="muted">Avg. Daily Spend</span>
              <strong>{formatCurrency(spendingSummary.avgDaily, currency)}</strong>
            </div>
            <div className="preview-kv">
              <span className="muted">Peak Day</span>
              <strong>{spendingSummary.peakDay}</strong>
            </div>
            <div className="preview-kv">
              <span className="muted">Most Frequent</span>
              <strong>{spendingSummary.mostFrequent}</strong>
            </div>
          </section>
        </aside>
      </div>

      {modalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="tx-modal-title">
          <div className="modal-card">
            <div className="modal-header">
              <div className="modal-title-group">
                <Receipt size={20} className="text-indigo" />
                <h2 id="tx-modal-title">
                  {editingId ? 'Edit Transaction' : 'Add Transaction'}
                </h2>
              </div>
              <button type="button" className="btn-icon" onClick={closeModal} aria-label="Close">
                <X size={18} />
              </button>
            </div>

            <form className="modal-body" onSubmit={handleSubmit}>
              <div className="form-grid">
                <label>
                  <span>Type *</span>
                  <select value={form.type} onChange={(e) => handleTypeChange(e.target.value)}>
                    <option value="Expense">Expense</option>
                    <option value="Income">Income</option>
                  </select>
                </label>

                <label>
                  <span>Date *</span>
                  <DatePicker
                    value={form.date}
                    onChange={(val) => setForm({ ...form, date: val })}
                    ariaLabel="Transaction Date"
                  />
                </label>

                <label>
                  <span>Category</span>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                  >
                    {formCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  <span>Amount *</span>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    placeholder="0.00"
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  />
                </label>

                <label>
                  <span>Description</span>
                  <input
                    type="text"
                    placeholder="e.g., Monthly Salary, Groceries"
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                  />
                </label>

                <label>
                  <span>Payment Mode</span>
                  <select
                    value={form.paymentMode}
                    onChange={(e) => setForm({ ...form, paymentMode: e.target.value })}
                  >
                    {PAYMENT_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="switch-row">
                <input
                  type="checkbox"
                  checked={form.isRecurring}
                  onChange={(e) => setForm({ ...form, isRecurring: e.target.checked })}
                />
                <span className="switch-track" aria-hidden="true" />
                <span className="switch-label">
                  Recurring monthly (Salary, Rent, Internet, Subscriptions)
                </span>
              </label>

              <div className="form-actions">
                <button type="button" className="btn-secondary" onClick={closeModal}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={busy}>
                  {editingId ? 'Save Changes' : 'Add Transaction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
