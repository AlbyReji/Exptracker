import { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Home,
  Pencil,
  PlayCircle,
  Plus,
  Receipt,
  Repeat,
  Search,
  Shield,
  Smartphone,
  Trash2,
  Tv,
  Wallet,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import DatePicker from './DatePicker';
import Modal from './Modal';
import {
  BILLING_CYCLES,
  BILL_CATEGORIES,
  PAYMENT_MODES,
  advanceBillDate,
  formatCurrency,
  getBillMonthlyEquivalent,
  getBillYearlyEquivalent,
  parseISODateLocal,
  pluralize,
  todayISO,
} from '../utils/format';

const CATEGORY_STYLE = {
  Subscription: { icon: Tv, color: '#6366f1', bg: 'rgba(99, 102, 241, 0.14)' },
  Rent: { icon: Home, color: '#059669', bg: 'rgba(5, 150, 105, 0.14)' },
  Electricity: { icon: Zap, color: '#d97706', bg: 'rgba(217, 119, 6, 0.14)' },
  Internet: { icon: Wifi, color: '#0284c7', bg: 'rgba(2, 132, 199, 0.14)' },
  'Water & Gas': { icon: Droplets, color: '#0d9488', bg: 'rgba(13, 148, 136, 0.14)' },
  Phone: { icon: Smartphone, color: '#8b5cf6', bg: 'rgba(139, 92, 246, 0.14)' },
  Insurance: { icon: Shield, color: '#e11d48', bg: 'rgba(225, 29, 72, 0.14)' },
  Other: { icon: Receipt, color: '#64748b', bg: 'rgba(100, 116, 139, 0.14)' },
};

const CYCLE_SHORT = {
  Monthly: '/mo',
  Yearly: '/yr',
  Quarterly: '/qtr',
  Weekly: '/wk',
};

const EMPTY_BILL = {
  name: '',
  category: 'Subscription',
  amount: '',
  billingCycle: 'Monthly',
  startDate: todayISO(),
  nextDueDate: advanceBillDate(todayISO(), 'Monthly'),
  paymentMode: 'UPI',
  notes: '',
};

function formatLongDate(iso) {
  const d = parseISODateLocal(iso);
  if (!d) return iso || '—';
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

function formatShortMonthDay(iso) {
  const d = parseISODateLocal(iso);
  if (!d) return iso || '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function getDaysUntil(iso, referenceDate = new Date()) {
  const target = parseISODateLocal(iso);
  if (!target) return 999;
  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  return Math.round((target - today) / (1000 * 60 * 60 * 24));
}

function formatRelativeDue(diff) {
  if (diff < 0) return `Overdue ${Math.abs(diff)}d`;
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return `In ${diff} days`;
}

export default function BillsView({
  bills,
  currency,
  busy,
  onAddBill,
  onUpdateBill,
  onDeleteBill,
  onPayBill,
}) {
  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [selectedId, setSelectedId] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_BILL);

  const activeBills = useMemo(() => bills.filter((b) => !b.ended), [bills]);

  const totals = useMemo(() => {
    const monthly = activeBills.reduce((s, b) => s + getBillMonthlyEquivalent(b), 0);
    const yearly = activeBills.reduce((s, b) => s + getBillYearlyEquivalent(b), 0);
    return {
      monthly: Number(monthly.toFixed(2)),
      yearly: Number(yearly.toFixed(2)),
    };
  }, [activeBills]);

  const filteredBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...bills]
      .filter((b) => {
        if (categoryFilter !== 'ALL' && b.category !== categoryFilter) return false;
        if (q) {
          const hay = `${b.name} ${b.category} ${b.billingCycle} ${b.notes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.ended !== b.ended) return a.ended ? 1 : -1;
        return (a.nextDueDate || '').localeCompare(b.nextDueDate || '');
      });
  }, [bills, search, categoryFilter]);

  const selectedBill = useMemo(() => {
    return (
      filteredBills.find((b) => b.id === selectedId) ||
      bills.find((b) => b.id === selectedId) ||
      filteredBills[0] ||
      null
    );
  }, [filteredBills, bills, selectedId]);

  const upcomingNext7 = useMemo(() => {
    return activeBills
      .map((b) => ({ ...b, diff: getDaysUntil(b.nextDueDate, now) }))
      .filter((b) => b.diff <= 7)
      .sort((a, b) => a.diff - b.diff);
  }, [activeBills, now]);

  // Calendar grid (Monday-first M T W T F S S)
  const calendarModel = useMemo(() => {
    const firstDaySun = new Date(calYear, calMonth, 1).getDay();
    const firstDayMon = (firstDaySun + 6) % 7;
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const monthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;

    const dotsByDay = {};
    for (const b of activeBills) {
      if ((b.nextDueDate || '').startsWith(monthPrefix)) {
        const dayNum = parseInt(b.nextDueDate.slice(8, 10), 10);
        if (!dotsByDay[dayNum]) dotsByDay[dayNum] = [];
        dotsByDay[dayNum].push(CATEGORY_STYLE[b.category]?.color || '#6366f1');
      }
    }

    const cells = [];
    for (let i = 0; i < firstDayMon; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const isToday =
        calYear === now.getFullYear() && calMonth === now.getMonth() && d === now.getDate();
      cells.push({ day: d, isToday, dots: dotsByDay[d] || [] });
    }

    const title = new Date(calYear, calMonth, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
    return { title, cells };
  }, [calYear, calMonth, activeBills, now]);

  const prevCalMonth = () => {
    if (calMonth === 0) {
      setCalMonth(11);
      setCalYear((y) => y - 1);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const nextCalMonth = () => {
    if (calMonth === 11) {
      setCalMonth(0);
      setCalYear((y) => y + 1);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const openAdd = () => {
    setEditingId(null);
    const today = todayISO();
    setForm({
      ...EMPTY_BILL,
      startDate: today,
      nextDueDate: advanceBillDate(today, 'Monthly'),
    });
    setModalOpen(true);
  };

  const openEdit = (bill) => {
    setEditingId(bill.id);
    setForm({
      name: bill.name || '',
      category: bill.category || 'Subscription',
      amount: String(bill.amount ?? ''),
      billingCycle: bill.billingCycle || 'Monthly',
      startDate: bill.startDate || todayISO(),
      nextDueDate: bill.nextDueDate || advanceBillDate(bill.startDate || todayISO(), bill.billingCycle),
      paymentMode: bill.paymentMode || 'UPI',
      notes: bill.notes || '',
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingId(null);
    setForm(EMPTY_BILL);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.amount || Number(form.amount) <= 0) return;

    const payload = {
      name: form.name,
      category: form.category,
      amount: Number(form.amount),
      billingCycle: form.billingCycle,
      startDate: form.startDate || todayISO(),
      nextDueDate:
        form.nextDueDate || advanceBillDate(form.startDate || todayISO(), form.billingCycle),
      paymentMode: form.paymentMode,
      notes: form.notes,
    };

    if (editingId) {
      const existing = bills.find((b) => b.id === editingId);
      await onUpdateBill({ ...existing, ...payload, id: editingId });
    } else {
      const created = await onAddBill(payload);
      if (created?.id) setSelectedId(created.id);
    }
    closeModal();
  };

  const SelectedIcon = selectedBill
    ? CATEGORY_STYLE[selectedBill.category]?.icon || Receipt
    : Receipt;
  const selectedStyle = selectedBill
    ? CATEGORY_STYLE[selectedBill.category] || CATEGORY_STYLE.Other
    : CATEGORY_STYLE.Other;

  return (
    <div className="bills-3col-layout">
      {/* LEFT COLUMN: Calendar + Upcoming */}
      <aside className="bills-left-col">
        <section className="panel">
          <div className="cal-header">
            <button
              type="button"
              className="cal-nav-btn"
              onClick={prevCalMonth}
              aria-label="Previous month"
            >
              <ChevronLeft size={15} />
            </button>
            <span className="cal-month-title">{calendarModel.title}</span>
            <button
              type="button"
              className="cal-nav-btn"
              onClick={nextCalMonth}
              aria-label="Next month"
            >
              <ChevronRight size={15} />
            </button>
          </div>

          <div className="cal-weekdays">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
              <span key={`${d}-${i}`}>{d}</span>
            ))}
          </div>

          <div className="cal-grid">
            {calendarModel.cells.map((cell, idx) =>
              cell ? (
                <div
                  key={cell.day}
                  className={`bill-cal-cell ${cell.isToday ? 'is-today' : ''}`}
                >
                  <span>{cell.day}</span>
                  {cell.dots.length > 0 && (
                    <div className="bill-cal-dots">
                      {cell.dots.slice(0, 3).map((color, dIdx) => (
                        <span
                          key={dIdx}
                          className="bill-cal-dot"
                          style={{ backgroundColor: color }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <span key={`empty-${idx}`} />
              )
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header" style={{ marginBottom: '0.75rem' }}>
            <h3>Upcoming</h3>
            <span className="muted" style={{ fontSize: '0.78rem' }}>
              Next 7 days
            </span>
          </div>

          {upcomingNext7.length === 0 ? (
            <p className="muted" style={{ fontSize: '0.84rem' }}>
              No bills or subscriptions due in the next 7 days.
            </p>
          ) : (
            <div className="bills-upcoming-list">
              {upcomingNext7.map((b) => {
                const st = CATEGORY_STYLE[b.category] || CATEGORY_STYLE.Other;
                const Icon = st.icon;
                return (
                  <button
                    key={b.id}
                    type="button"
                    className="bill-upcoming-item"
                    onClick={() => setSelectedId(b.id)}
                  >
                    <div className="bill-icon-box" style={{ backgroundColor: st.bg, color: st.color }}>
                      <Icon size={16} />
                    </div>
                    <div className="bill-upcoming-meta">
                      <div className="cell-title">{b.name}</div>
                      <div
                        className={`cell-sub ${
                          b.diff <= 1 ? 'text-amber strong' : ''
                        }`}
                      >
                        {formatRelativeDue(b.diff)}
                      </div>
                    </div>
                    <strong className="nowrap">{formatCurrency(b.amount, currency)}</strong>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </aside>

      {/* CENTER COLUMN: Summary + List */}
      <section className="panel bills-center-col">
        <div className="bills-center-header">
          <h3>Bills &amp; Subscriptions</h3>
          <div className="toolbar-actions">
            <div className="input-with-icon" style={{ padding: '0 0.55rem' }}>
              <Search size={14} />
              <input
                type="text"
                placeholder="Search..."
                style={{ minWidth: '105px' }}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by bill category"
            >
              <option value="ALL">All</option>
              {BILL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <button type="button" className="btn-primary btn-sm" onClick={openAdd} disabled={busy}>
              <Plus size={15} />
              Add
            </button>
          </div>
        </div>

        <div className="bills-total-banner">
          <div>
            <span className="muted" style={{ fontSize: '0.78rem' }}>
              Monthly Commitment
            </span>
            <div className="bills-total-amount">{formatCurrency(totals.monthly, currency)}</div>
            <div className="muted" style={{ fontSize: '0.78rem' }}>
              Yearly Commitment: <strong>{formatCurrency(totals.yearly, currency)} / yr</strong>
            </div>
          </div>
          <span className="status-badge priority">
            {pluralize(activeBills.length, 'active bill')}
          </span>
        </div>

        {filteredBills.length === 0 ? (
          <div className="empty-state">
            <Calendar size={26} className="muted" />
            <p>No bills or subscriptions tracked yet.</p>
            <button type="button" className="btn-secondary btn-sm" onClick={openAdd}>
              <Plus size={15} /> Add Rent, Utility, or Subscription
            </button>
          </div>
        ) : (
          <div className="bills-list">
            {filteredBills.map((b) => {
              const st = CATEGORY_STYLE[b.category] || CATEGORY_STYLE.Other;
              const Icon = st.icon;
              const isSelected = selectedBill && selectedBill.id === b.id;

              return (
                <button
                  key={b.id}
                  type="button"
                  className={`bill-list-row ${isSelected ? 'is-selected' : ''} ${
                    b.ended ? 'is-ended' : ''
                  }`}
                  onClick={() => setSelectedId(b.id)}
                >
                  <div
                    className="bill-icon-box"
                    style={{ backgroundColor: st.bg, color: st.color }}
                  >
                    <Icon size={18} />
                  </div>
                  <div className="bill-row-info">
                    <div className="cell-title">{b.name}</div>
                    <div className="cell-sub">
                      {b.ended
                        ? 'Ended / Paused'
                        : `Renews ${b.billingCycle.toLowerCase()} (${formatShortMonthDay(
                            b.nextDueDate
                          )})`}
                    </div>
                  </div>
                  <div className="bill-row-amount">
                    <strong>{formatCurrency(b.amount, currency)}</strong>
                    <span className="muted" style={{ fontSize: '0.72rem' }}>
                      {CYCLE_SHORT[b.billingCycle] || '/mo'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* RIGHT COLUMN: Details Panel */}
      <aside className="panel bills-right-col">
        <div className="panel-header" style={{ marginBottom: '0.85rem' }}>
          <h3>Bill Details</h3>
        </div>

        {!selectedBill ? (
          <div className="empty-state" style={{ padding: '2.5rem 1rem' }}>
            <Repeat size={26} className="muted" />
            <p>Select a bill or subscription to view schedule details.</p>
          </div>
        ) : (
          <div className="bill-detail-body">
            <div className="bill-detail-hero">
              <div
                className="bill-detail-icon"
                style={{ backgroundColor: selectedStyle.bg, color: selectedStyle.color }}
              >
                <SelectedIcon size={28} />
              </div>
              <h3 className="bill-detail-name">{selectedBill.name}</h3>
              <div className="bill-detail-price">
                {formatCurrency(selectedBill.amount, currency)}
              </div>
              <span className="muted" style={{ fontSize: '0.82rem' }}>
                {CYCLE_SHORT[selectedBill.billingCycle] || '/mo'} · {selectedBill.category}
              </span>
            </div>

            <div className="bill-detail-card">
              <div className="bill-detail-kv">
                <span className="muted">
                  <PlayCircle size={13} style={{ verticalAlign: 'middle', marginRight: '5px' }} />
                  Start date
                </span>
                <strong>{formatLongDate(selectedBill.startDate)}</strong>
              </div>
              <div className="bill-detail-kv">
                <span className="muted">
                  <Calendar size={13} style={{ verticalAlign: 'middle', marginRight: '5px' }} />
                  Next renewal
                </span>
                <strong>
                  {selectedBill.ended ? 'Ended' : formatLongDate(selectedBill.nextDueDate)}
                </strong>
              </div>
              <div className="bill-detail-kv">
                <span className="muted">
                  <Repeat size={13} style={{ verticalAlign: 'middle', marginRight: '5px' }} />
                  Billing cycle
                </span>
                <strong>{selectedBill.billingCycle}</strong>
              </div>
              <div className="bill-detail-kv">
                <span className="muted">
                  <Wallet size={13} style={{ verticalAlign: 'middle', marginRight: '5px' }} />
                  Total paid <span className="pill">x{selectedBill.paidCount}</span>
                </span>
                <strong>
                  {formatCurrency(selectedBill.amount * selectedBill.paidCount, currency)}
                </strong>
              </div>

              <div className="bill-detail-kv" style={{ paddingTop: '0.5rem' }}>
                <span className="muted">Ended / Paused</span>
                <label className="switch-row" style={{ marginTop: 0 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedBill.ended)}
                    onChange={(e) =>
                      onUpdateBill({ ...selectedBill, ended: e.target.checked })
                    }
                    disabled={busy}
                  />
                  <span className="switch-track" aria-hidden="true" />
                </label>
              </div>
            </div>

            {!selectedBill.ended && (
              <button
                type="button"
                className="btn-pay-emi"
                disabled={busy}
                onClick={() => onPayBill(selectedBill.id)}
              >
                <CheckCircle2 size={15} />
                Mark Paid &amp; Advance Cycle
              </button>
            )}

            <div className="bill-detail-actions">
              <button
                type="button"
                className="btn-secondary"
                style={{ flex: 1 }}
                onClick={() => openEdit(selectedBill)}
                disabled={busy}
              >
                <Pencil size={14} />
                Edit
              </button>
              <button
                type="button"
                className="btn-danger"
                style={{ flex: 1 }}
                onClick={() => onDeleteBill(selectedBill.id)}
                disabled={busy}
              >
                <Trash2 size={14} />
                Delete
              </button>
            </div>
          </div>
        )}
      </aside>

      <Modal
        isOpen={modalOpen}
        onClose={closeModal}
        labelledBy="bill-modal-title"
        busy={busy}
      >
        <div className="modal-header">
          <div className="modal-title-group">
            <Repeat size={20} className="text-indigo" />
            <h2 id="bill-modal-title">
              {editingId ? 'Edit Bill / Subscription' : 'Add Bill or Subscription'}
            </h2>
          </div>
          <button type="button" className="btn-icon" onClick={closeModal} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="modal-body" onSubmit={handleSubmit}>
          <div className="form-grid">
            <label>
              <span>Name *</span>
              <input
                type="text"
                required
                placeholder="e.g., House Rent, Fiber Internet, Netflix"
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
                {BILL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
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
                placeholder="e.g., 1500"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </label>

            <label>
              <span>Billing Cycle</span>
              <select
                value={form.billingCycle}
                onChange={(e) => {
                  const nextCycle = e.target.value;
                  setForm({
                    ...form,
                    billingCycle: nextCycle,
                    nextDueDate: advanceBillDate(form.startDate || todayISO(), nextCycle),
                  });
                }}
              >
                {BILLING_CYCLES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Start Date</span>
              <DatePicker
                value={form.startDate}
                onChange={(val) =>
                  setForm({
                    ...form,
                    startDate: val,
                    nextDueDate: advanceBillDate(val, form.billingCycle),
                  })
                }
                ariaLabel="Start Date"
              />
            </label>

            <label>
              <span>Next Payment Date *</span>
              <DatePicker
                value={form.nextDueDate}
                onChange={(val) => setForm({ ...form, nextDueDate: val })}
                ariaLabel="Next Payment Date"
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
            <button type="button" className="btn-secondary" onClick={closeModal}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={busy}>
              {editingId ? 'Save Changes' : 'Add Bill'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
