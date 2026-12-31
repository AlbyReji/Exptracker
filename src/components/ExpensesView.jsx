import { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import {
  CATEGORIES,
  PAYMENT_METHODS,
  currentMonthISO,
  exportExpensesToCsv,
  formatCurrency,
  todayISO,
} from '../utils/format';

const EMPTY_FORM = {
  date: todayISO(),
  title: '',
  category: 'Food & Dining',
  amount: '',
  paymentMethod: 'UPI',
  notes: '',
};

export default function ExpensesView({
  expenses,
  currency,
  busy,
  planner,
  onSavePlanner,
  onAddExpense,
  onUpdateExpense,
  onDeleteExpense,
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [editingCaps, setEditingCaps] = useState(false);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState(currentMonthISO());

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses
      .filter((item) => {
        if (monthFilter && !(item.date || '').startsWith(monthFilter)) return false;
        if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
        if (q) {
          const hay = `${item.title} ${item.category} ${item.notes} ${item.paymentMethod}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [expenses, search, categoryFilter, monthFilter]);

  const filteredTotal = useMemo(
    () => filteredExpenses.reduce((sum, item) => sum + (Number(item.amount) || 0), 0),
    [filteredExpenses]
  );

  const categoryTotals = useMemo(() => {
    const map = {};
    for (const item of filteredExpenses) {
      map[item.category] = (map[item.category] || 0) + (Number(item.amount) || 0);
    }
    return Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [filteredExpenses]);

  const startNew = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, date: todayISO() });
    setShowForm(true);
  };

  const startEdit = (item) => {
    setEditingId(item.id);
    setForm({
      date: item.date || todayISO(),
      title: item.title || '',
      category: item.category || 'Other',
      amount: String(item.amount ?? ''),
      paymentMethod: item.paymentMethod || 'UPI',
      notes: item.notes || '',
    });
    setShowForm(true);
  };

  const cancelForm = () => {
    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.amount || Number(form.amount) <= 0) return;

    const payload = {
      ...form,
      amount: Number(form.amount),
    };

    if (editingId) {
      await onUpdateExpense({ ...payload, id: editingId });
    } else {
      await onAddExpense(payload);
    }
    cancelForm();
  };

  return (
    <div className="view-stack">
      <div className="toolbar">
        <div className="toolbar-filters">
          <div className="input-with-icon">
            <Search size={16} />
            <input
              type="text"
              placeholder="Search expenses..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
          >
            <option value="ALL">All Categories</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="month-filter">
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              aria-label="Filter by month"
            />
            {monthFilter && (
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setMonthFilter('')}
                title="Show all months"
              >
                All
              </button>
            )}
          </div>
        </div>

        <div className="toolbar-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              const csv = exportExpensesToCsv(filteredExpenses);
              const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `expenses-${todayISO()}.csv`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            disabled={filteredExpenses.length === 0}
            title="Export filtered expenses to CSV"
          >
            <Download size={15} />
            CSV
          </button>

          <button type="button" className="btn-primary" onClick={startNew} disabled={busy}>
            <Plus size={16} />
            Add Expense
          </button>
        </div>
      </div>

      {showForm && (
        <form className="panel form-panel" onSubmit={handleSubmit}>
          <div className="panel-header">
            <h3>{editingId ? 'Edit Expense' : 'New Expense'}</h3>
            <button type="button" className="btn-icon" onClick={cancelForm} aria-label="Close form">
              <X size={18} />
            </button>
          </div>

          <div className="form-grid">
            <label>
              <span>Title *</span>
              <input
                type="text"
                required
                placeholder="e.g., Groceries, Coffee, Electricity Bill"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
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
              <span>Date *</span>
              <input
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </label>

            <label>
              <span>Category</span>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Payment Method</span>
              <select
                value={form.paymentMethod}
                onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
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

          <div className="form-actions">
            <button type="button" className="btn-secondary" onClick={cancelForm}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={busy}>
              {editingId ? 'Save Changes' : 'Add Expense'}
            </button>
          </div>
        </form>
      )}

      <div className="expenses-layout">
        <div className="panel table-panel">
          <div className="panel-header">
            <div>
              <h3>Expenses</h3>
              <p className="muted">
                Showing {filteredExpenses.length} item{filteredExpenses.length === 1 ? '' : 's'} · Total{' '}
                <strong>{formatCurrency(filteredTotal, currency)}</strong>
              </p>
            </div>
          </div>

          {filteredExpenses.length === 0 ? (
            <div className="empty-state">
              <p>No expenses match your filters.</p>
              <button type="button" className="btn-secondary" onClick={startNew}>
                <Plus size={16} /> Add your first expense
              </button>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Title</th>
                    <th>Category</th>
                    <th>Method</th>
                    <th className="num">Amount</th>
                    <th className="actions-col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredExpenses.map((item) => (
                    <tr key={item.id}>
                      <td className="nowrap muted">{item.date}</td>
                      <td>
                        <div className="cell-title">{item.title}</div>
                        {item.notes && <div className="cell-sub">{item.notes}</div>}
                      </td>
                      <td>
                        <span className="pill">{item.category}</span>
                      </td>
                      <td className="muted">{item.paymentMethod}</td>
                      <td className="num strong">{formatCurrency(item.amount, currency)}</td>
                      <td className="actions-col">
                        <button
                          type="button"
                          className="btn-icon"
                          onClick={() => startEdit(item)}
                          title="Edit expense"
                          disabled={busy}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon danger"
                          onClick={() => onDeleteExpense(item.id)}
                          title="Delete expense"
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
          )}
        </div>

        <aside className="panel breakdown-panel">
          <div className="panel-header">
            <h3>Top Categories</h3>
            {onSavePlanner && (
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setEditingCaps(!editingCaps)}
              >
                {editingCaps ? 'Done' : 'Set Caps'}
              </button>
            )}
          </div>
          {editingCaps ? (
            <div className="caps-editor">
              <p className="muted" style={{ marginBottom: '0.5rem' }}>
                Monthly spending caps (leave 0 for none):
              </p>
              {CATEGORIES.map((cat) => (
                <label key={cat} className="cap-row">
                  <span>{cat}</span>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={planner?.categoryCaps?.[cat] || ''}
                    placeholder="0"
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      onSavePlanner({
                        ...planner,
                        categoryCaps: {
                          ...(planner?.categoryCaps || {}),
                          [cat]: val,
                        },
                      });
                    }}
                  />
                </label>
              ))}
            </div>
          ) : categoryTotals.length === 0 ? (
            <p className="muted">No data for this selection.</p>
          ) : (
            <div className="breakdown-list">
              {categoryTotals.map(([cat, total]) => {
                const cap = Number(planner?.categoryCaps?.[cat]) || 0;
                const pct =
                  cap > 0
                    ? Math.min(100, Math.round((total / cap) * 100))
                    : filteredTotal > 0
                    ? Math.round((total / filteredTotal) * 100)
                    : 0;
                const overCap = cap > 0 && total > cap;
                return (
                  <div key={cat} className="breakdown-item">
                    <div className="breakdown-row">
                      <span>{cat}</span>
                      <span className={`strong ${overCap ? 'text-danger' : ''}`}>
                        {formatCurrency(total, currency)}
                        {cap > 0 ? ` / ${formatCurrency(cap, currency)}` : ''}
                      </span>
                    </div>
                    <div className="progress-track">
                      <div
                        className={`progress-fill ${overCap ? 'danger' : ''}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="breakdown-pct">
                      {cap > 0
                        ? `${pct}% of monthly cap${overCap ? ' (Over limit!)' : ''}`
                        : `${pct}% of filtered`}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
