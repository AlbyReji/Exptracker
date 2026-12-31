import { useMemo, useState } from 'react';
import {
  Calculator,
  CalendarClock,
  CreditCard,
  History,
  Sparkles,
  Table,
  X,
} from 'lucide-react';
import Modal from './Modal';
import {
  buildAmortizationSchedule,
  calculateForeclosure,
  calculatePrepaymentSavings,
} from '../utils/emiMath';
import { PAYMENT_MODES, formatCurrency, pluralize, todayISO } from '../utils/format';

export default function EmiDetailModal({
  emi,
  transactions,
  currency,
  busy,
  onClose,
  onPrepayEmi,
}) {
  const [tab, setTab] = useState('SCHEDULE'); // SCHEDULE | SAVINGS | FORECLOSURE | HISTORY
  const [extraMonthly, setExtraMonthly] = useState('0');
  const [lumpSum, setLumpSum] = useState('');
  const [prepayMode, setPrepayMode] = useState('Bank Transfer');
  const [foreclosureFeePct, setForeclosureFeePct] = useState('2');

  const baseSchedule = useMemo(
    () => (emi ? buildAmortizationSchedule(emi, 0, 0) : null),
    [emi]
  );

  const savings = useMemo(
    () =>
      emi
        ? calculatePrepaymentSavings(
            emi,
            Math.max(0, Number(extraMonthly) || 0),
            Math.max(0, Number(lumpSum) || 0)
          )
        : null,
    [emi, extraMonthly, lumpSum]
  );

  const foreclosure = useMemo(
    () => (emi ? calculateForeclosure(emi, Math.max(0, Number(foreclosureFeePct) || 0)) : null),
    [emi, foreclosureFeePct]
  );

  const paymentHistory = useMemo(() => {
    if (!emi) return [];
    return transactions
      .filter(
        (t) =>
          (t.linkedEntityType === 'emi' && t.linkedEntityId === emi.id) ||
          (t.category === 'EMI Payment' && (t.description || '').includes(emi.name))
      )
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [emi, transactions]);

  if (!emi || !baseSchedule || !savings || !foreclosure) return null;

  const principalSharePct =
    baseSchedule.totalPayment > 0
      ? Math.round((baseSchedule.totalPrincipal / baseSchedule.totalPayment) * 100)
      : 100;
  const interestSharePct = Math.max(0, 100 - principalSharePct);

  const handleApplyLumpSum = async () => {
    const amt = Math.max(0, Number(lumpSum) || 0);
    if (amt <= 0 || !onPrepayEmi) return;
    await onPrepayEmi(emi.id, {
      amount: amt,
      newRemainingTenure: savings.newMonths,
      paymentDate: todayISO(),
      paymentMode: prepayMode,
    });
    setLumpSum('');
  };

  return (
    <Modal isOpen={Boolean(emi)} onClose={onClose} labelledBy="emi-detail-title" size="wide" busy={busy}>
      <div className="modal-header">
        <div className="modal-title-group">
          <div className="modal-icon-badge amber">
            <CreditCard size={20} />
          </div>
          <div>
            <h2 id="emi-detail-title">{emi.name} — Schedule &amp; Analytics</h2>
            <p className="muted" style={{ fontSize: '0.82rem' }}>
              {emi.lender || emi.category} · {formatCurrency(emi.monthlyEmi, currency)}/mo ·{' '}
              {emi.interestRate}% APR · Projected completion: <strong>{baseSchedule.completionDate}</strong>
            </p>
          </div>
        </div>
        <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </div>

      <div className="modal-body">
        <div className="segmented-control" role="tablist" aria-label="EMI detail tabs">
          {[
            { id: 'SCHEDULE', label: 'Amortization Schedule', icon: Table },
            { id: 'SAVINGS', label: 'Interest Savings & Prepay', icon: Sparkles },
            { id: 'FORECLOSURE', label: 'Foreclosure Calculator', icon: Calculator },
            { id: 'HISTORY', label: `Payment History (${paymentHistory.length})`, icon: History },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                className={tab === t.id ? 'active' : ''}
                onClick={() => setTab(t.id)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
              >
                <Icon size={14} />
                {t.label}
              </button>
            );
          })}
        </div>

        {tab === 'SCHEDULE' && (
          <div className="view-stack">
            <div className="emi-metrics">
              <div>
                <span className="metric-label">Remaining Principal</span>
                <span className="metric-value">
                  {formatCurrency(baseSchedule.totalPrincipal, currency)} ({principalSharePct}%)
                </span>
              </div>
              <div>
                <span className="metric-label">Remaining Interest</span>
                <span className="metric-value text-amber">
                  {formatCurrency(baseSchedule.totalInterest, currency)} ({interestSharePct}%)
                </span>
              </div>
              <div>
                <span className="metric-label">Projected Completion</span>
                <span className="metric-value highlight">{baseSchedule.completionDate}</span>
              </div>
            </div>

            <div className="funded-seg-bar" style={{ marginBottom: 0 }}>
              <div
                className="funded-seg-slice"
                style={{ width: `${principalSharePct}%`, backgroundColor: '#6366f1', color: '#fff' }}
              >
                Principal {principalSharePct}%
              </div>
              {interestSharePct > 0 && (
                <div
                  className="funded-seg-slice"
                  style={{ width: `${interestSharePct}%`, backgroundColor: '#f59e0b', color: '#fff' }}
                >
                  Interest {interestSharePct}%
                </div>
              )}
            </div>

            {baseSchedule.schedule.length === 0 ? (
              <p className="muted">This EMI is fully paid off.</p>
            ) : (
              <div className="table-wrap" style={{ maxHeight: '300px', overflowY: 'auto' }}>
                <table className="data-table compact-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Due Date</th>
                      <th className="num">EMI</th>
                      <th className="num">Principal</th>
                      <th className="num">Interest</th>
                      <th className="num">Ending Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {baseSchedule.schedule.map((row) => (
                      <tr key={row.month}>
                        <td className="muted">{row.month}</td>
                        <td className="nowrap">{row.dueDate}</td>
                        <td className="num strong">{formatCurrency(row.installment, currency)}</td>
                        <td className="num text-emerald">{formatCurrency(row.principal, currency)}</td>
                        <td className="num text-amber">{formatCurrency(row.interest, currency)}</td>
                        <td className="num">{formatCurrency(row.balance, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === 'SAVINGS' && (
          <div className="view-stack">
            <div className="form-grid">
              <label>
                <span>Extra Monthly Payment (Simulation)</span>
                <input
                  type="number"
                  min="0"
                  step="500"
                  placeholder="e.g., 2000"
                  value={extraMonthly}
                  onChange={(e) => setExtraMonthly(e.target.value)}
                />
              </label>
              <label>
                <span>One-Time Partial Prepayment</span>
                <input
                  type="number"
                  min="0"
                  max={baseSchedule.startingPrincipal}
                  step="500"
                  placeholder="e.g., 25000"
                  value={lumpSum}
                  onChange={(e) => setLumpSum(e.target.value)}
                />
              </label>
              <label>
                <span>Payment Mode (for recording prepayment)</span>
                <select value={prepayMode} onChange={(e) => setPrepayMode(e.target.value)}>
                  {PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="emi-metrics">
              <div>
                <span className="metric-label">Months Saved</span>
                <span className="metric-value highlight">
                  {pluralize(savings.monthsSaved, 'month')}
                </span>
              </div>
              <div>
                <span className="metric-label">Interest Saved</span>
                <span className="metric-value highlight">
                  {formatCurrency(savings.interestSaved, currency)}
                </span>
              </div>
              <div>
                <span className="metric-label">New Completion Date</span>
                <span className="metric-value text-indigo">{savings.newCompletionDate}</span>
              </div>
            </div>

            {Number(lumpSum) > 0 && emi.remainingTenure > 0 && (
              <div className="form-actions" style={{ marginTop: 0 }}>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy}
                  onClick={handleApplyLumpSum}
                >
                  <Sparkles size={15} />
                  Record {formatCurrency(Number(lumpSum), currency)} Partial Prepayment
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'FORECLOSURE' && (
          <div className="view-stack">
            <div className="form-grid">
              <label>
                <span>Foreclosure / Prepayment Charge (%)</span>
                <input
                  type="number"
                  min="0"
                  max="15"
                  step="0.25"
                  value={foreclosureFeePct}
                  onChange={(e) => setForeclosureFeePct(e.target.value)}
                />
              </label>
            </div>

            <div className="emi-metrics">
              <div>
                <span className="metric-label">Remaining Principal</span>
                <span className="metric-value">
                  {formatCurrency(foreclosure.remainingPrincipal, currency)}
                </span>
              </div>
              <div>
                <span className="metric-label">Foreclosure Fee ({foreclosureFeePct || 0}%)</span>
                <span className="metric-value text-amber">
                  {formatCurrency(foreclosure.foreclosureFee, currency)}
                </span>
              </div>
              <div>
                <span className="metric-label">Total Payable Today</span>
                <span className="metric-value text-indigo">
                  {formatCurrency(foreclosure.totalForeclosurePayable, currency)}
                </span>
              </div>
            </div>

            <div className="emi-form-preview" style={{ marginTop: 0 }}>
              <div>
                <span className="muted">Future Interest Avoided:</span>{' '}
                <strong>{formatCurrency(foreclosure.futureInterestAvoided, currency)}</strong>
              </div>
              <div>
                <span className="muted">Net Savings After Fee:</span>{' '}
                <strong className={foreclosure.netInterestSaved >= 0 ? 'text-emerald' : 'text-danger'}>
                  {formatCurrency(foreclosure.netInterestSaved, currency)}
                </strong>
              </div>
            </div>
          </div>
        )}

        {tab === 'HISTORY' && (
          <div className="view-stack">
            {paymentHistory.length === 0 ? (
              <div className="empty-state" style={{ padding: '2rem 1rem' }}>
                <CalendarClock size={24} className="muted" />
                <p>No payments recorded for this EMI yet.</p>
              </div>
            ) : (
              <div className="table-wrap" style={{ maxHeight: '300px', overflowY: 'auto' }}>
                <table className="data-table compact-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Description</th>
                      <th>Mode</th>
                      <th className="num">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paymentHistory.map((tx) => (
                      <tr key={tx.id}>
                        <td className="nowrap muted">{tx.date}</td>
                        <td className="cell-title">{tx.description}</td>
                        <td className="muted">{tx.paymentMode}</td>
                        <td className="num strong">{formatCurrency(tx.amount, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
