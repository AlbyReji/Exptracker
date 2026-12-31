export const INCOME_CATEGORIES = [
  'Salary',
  'Freelance / Business',
  'Investments',
  'Rental Income',
  'Gift / Bonus',
  'Other Income',
];

export const EXPENSE_CATEGORIES = [
  'Food & Dining',
  'Groceries',
  'Transport',
  'Bills & Utilities',
  'Shopping',
  'Health',
  'Entertainment',
  'EMI Payment',
  'Debt Payment',
  'Rent & Housing',
  'Other',
];

export const DEBT_TYPES = [
  'Home Loan',
  'Credit Card',
  'Personal Loan',
  'Vehicle Loan',
  'Education Loan',
  'Friends & Family',
  'Other',
];

export const PAYMENT_MODES = [
  'UPI',
  'Bank Transfer',
  'Credit Card',
  'Debit Card',
  'Cash',
];

export const CURRENCIES = [
  { code: 'INR', symbol: '₹', locale: 'en-IN', label: 'INR (₹)' },
  { code: 'USD', symbol: '$', locale: 'en-US', label: 'USD ($)' },
  { code: 'EUR', symbol: '€', locale: 'de-DE', label: 'EUR (€)' },
  { code: 'GBP', symbol: '£', locale: 'en-GB', label: 'GBP (£)' },
];

export function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${Math.abs(count) === 1 ? singular : plural}`;
}

export function formatCurrency(amount, currencyCode = 'INR') {
  const cfg = CURRENCIES.find((c) => c.code === currencyCode) || CURRENCIES[0];
  const value = Number(amount) || 0;
  return new Intl.NumberFormat(cfg.locale, {
    style: 'currency',
    currency: cfg.code,
    maximumFractionDigits: value % 1 === 0 ? 0 : 2,
  }).format(value);
}

export function todayISO(referenceDate = new Date()) {
  const yyyy = referenceDate.getFullYear();
  const mm = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const dd = String(referenceDate.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function currentMonthISO(referenceDate = new Date()) {
  return todayISO(referenceDate).slice(0, 7);
}

export function parseISODateLocal(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').slice(0, 10));
  if (!match) return null;
  return new Date(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10));
}

export function clampDayToMonth(year, monthIndex, dueDay) {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  const day = Math.min(lastDay, Math.max(1, parseInt(dueDay, 10) || 1));
  return new Date(year, monthIndex, day);
}

/**
 * Returns the first applicable EMI due date that falls on or after startDate.
 */
export function getFirstDueDate(startDate, dueDay) {
  const start = parseISODateLocal(startDate);
  if (!start) return null;
  const sameMonthDue = clampDayToMonth(start.getFullYear(), start.getMonth(), dueDay);
  if (sameMonthDue >= start) {
    return sameMonthDue;
  }
  return clampDayToMonth(start.getFullYear(), start.getMonth() + 1, dueDay);
}

/**
 * Returns true if an active EMI has an installment due in the given (year, monthIndex)
 * considering its startDate.
 */
export function isEmiDueInMonth(emi, year, monthIndex) {
  if (!emi || emi.remainingTenure <= 0) return false;
  const firstDue = getFirstDueDate(emi.startDate, emi.dueDay);
  const dueInMonth = clampDayToMonth(year, monthIndex, emi.dueDay);
  if (firstDue && dueInMonth < firstDue) {
    return false;
  }
  return true;
}

/**
 * Computes the next due date for an EMI respecting startDate and lastPaidMonth.
 */
export function getNextDueInfo(dueDay, startDate = '', lastPaidMonth = '', referenceDate = new Date()) {
  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const currentMonth = currentMonthISO(today);
  const firstDue = getFirstDueDate(startDate, dueDay);

  let candidate = clampDayToMonth(today.getFullYear(), today.getMonth(), dueDay);
  if (lastPaidMonth === currentMonth || candidate < today) {
    candidate = clampDayToMonth(today.getFullYear(), today.getMonth() + 1, dueDay);
  }
  if (firstDue && candidate < firstDue) {
    candidate = firstDue;
  }

  const diffDays = Math.round((candidate - today) / (1000 * 60 * 60 * 24));
  const label = candidate.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const shortLabel = candidate.toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
  const badge =
    diffDays === 0 ? 'Due Today' : diffDays === 1 ? 'Due in 1 Day' : `Due in ${diffDays} Days`;

  return { date: candidate, label, shortLabel, badge, diffDays };
}

function parseLinkedMeta(meta) {
  if (!meta) return null;
  if (typeof meta === 'object') return meta;
  if (typeof meta === 'string') {
    try {
      return JSON.parse(meta);
    } catch {
      return null;
    }
  }
  return null;
}

export function normalizeTransaction(raw) {
  return {
    id: String(raw.id || crypto.randomUUID()),
    date: String(raw.date || todayISO()).slice(0, 10),
    type: raw.type === 'Income' ? 'Income' : 'Expense',
    category: String(raw.category || (raw.type === 'Income' ? 'Salary' : 'Other')),
    description: String(raw.description || raw.title || '').trim(),
    amount: Math.max(0, Number(raw.amount) || 0),
    paymentMode: String(raw.paymentMode || raw.paymentMethod || 'UPI'),
    isRecurring:
      raw.isRecurring === true || raw.isRecurring === 'true' || raw.isRecurring === 'TRUE',
    linkedEntityType: raw.linkedEntityType ? String(raw.linkedEntityType) : '',
    linkedEntityId: raw.linkedEntityId ? String(raw.linkedEntityId) : '',
    linkedMeta: parseLinkedMeta(raw.linkedMeta),
    createdAt: String(raw.createdAt || new Date().toISOString()),
  };
}

export function normalizeEmi(raw) {
  const monthlyEmi = Math.max(0, Number(raw.monthlyEmi ?? raw.monthlyAmount) || 0);
  const remainingTenure = Math.max(
    0,
    parseInt(raw.remainingTenure ?? raw.pendingEmis, 10) || 0
  );
  const paidTenure = Math.max(0, parseInt(raw.paidTenure ?? raw.paidEmis, 10) || 0);
  const totalTenure = Math.max(
    remainingTenure + paidTenure,
    parseInt(raw.totalTenure ?? raw.totalEmis, 10) || remainingTenure + paidTenure || 1
  );
  const totalLoanAmount = Math.max(
    0,
    Number(raw.totalLoanAmount) || Number((monthlyEmi * totalTenure).toFixed(2))
  );

  return {
    id: String(raw.id || crypto.randomUUID()),
    name: String(raw.name || '').trim(),
    lender: String(raw.lender || '').trim(),
    category: String(raw.category || 'Personal Loan'),
    totalLoanAmount,
    monthlyEmi,
    interestRate: Math.max(0, Number(raw.interestRate) || 0),
    remainingTenure,
    paidTenure,
    totalTenure,
    dueDay: Math.min(31, Math.max(1, parseInt(raw.dueDay, 10) || 5)),
    startDate: String(raw.startDate || todayISO()).slice(0, 10),
    lastPaidMonth: String(raw.lastPaidMonth || '').slice(0, 7),
    createdAt: String(raw.createdAt || new Date().toISOString()),
  };
}

export function normalizeDebt(raw) {
  const originalAmount = Math.max(0, Number(raw.originalAmount) || 0);
  const outstandingBalance = Math.max(0, Number(raw.outstandingBalance) || 0);

  return {
    id: String(raw.id || crypto.randomUUID()),
    name: String(raw.name || '').trim(),
    lender: String(raw.lender || '').trim(),
    type: String(raw.type || 'Personal Loan'),
    originalAmount,
    outstandingBalance,
    interestRate: Math.max(0, Number(raw.interestRate) || 0),
    minMonthlyPayment: Math.max(0, Number(raw.minMonthlyPayment) || 0),
    dueDateNotes: String(raw.dueDateNotes || '').trim(),
    createdAt: String(raw.createdAt || new Date().toISOString()),
  };
}

export function exportTransactionsToCsv(transactions) {
  const headers = ['Date', 'Type', 'Category', 'Description', 'Amount', 'Payment Mode'];
  const escapeCell = (val) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const rows = transactions.map((t) =>
    [t.date, t.type, t.category, t.description, t.amount, t.paymentMode].map(escapeCell).join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

export function normalizeBudget(raw) {
  return {
    id: String(raw.id || crypto.randomUUID()),
    category: String(raw.category || 'Food & Dining'),
    monthlyLimit: Math.max(0, Number(raw.monthlyLimit) || 0),
    rolloverEnabled:
      raw.rolloverEnabled === true ||
      raw.rolloverEnabled === 'true' ||
      raw.rolloverEnabled === 'TRUE',
    createdAt: String(raw.createdAt || new Date().toISOString()),
  };
}

export function getPreviousMonthISO(monthISO) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthISO || ''));
  if (!match) return '';
  const year = parseInt(match[1], 10);
  const monthIdx = parseInt(match[2], 10) - 1;
  const d = new Date(year, monthIdx - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function computeMonthlyBudgets(budgets, transactions, monthISO) {
  const targetMonth = monthISO || currentMonthISO();
  const prevMonth = getPreviousMonthISO(targetMonth);

  const monthExpenses = transactions.filter(
    (t) => t.type === 'Expense' && (t.date || '').startsWith(targetMonth)
  );
  const prevMonthExpenses = transactions.filter(
    (t) => t.type === 'Expense' && prevMonth && (t.date || '').startsWith(prevMonth)
  );
  const hasPrevMonthActivity = prevMonthExpenses.length > 0;

  return budgets.map((b) => {
    const actualSpent = Number(
      monthExpenses
        .filter((t) => t.category === b.category)
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0)
        .toFixed(2)
    );
    const prevSpent = Number(
      prevMonthExpenses
        .filter((t) => t.category === b.category)
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0)
        .toFixed(2)
    );

    const createdDate = b.createdAt ? new Date(b.createdAt) : null;
    const createdMonth =
      createdDate && !Number.isNaN(createdDate.getTime()) ? currentMonthISO(createdDate) : '';
    const createdBeforeTarget = Boolean(createdMonth && createdMonth < targetMonth);
    const rolloverAmount =
      b.rolloverEnabled && (hasPrevMonthActivity || createdBeforeTarget)
        ? Math.max(0, Number((b.monthlyLimit - prevSpent).toFixed(2)))
        : 0;

    const effectiveBudget = Number((b.monthlyLimit + rolloverAmount).toFixed(2));
    const remaining = Number((effectiveBudget - actualSpent).toFixed(2));
    const usedPct =
      effectiveBudget > 0 ? Math.round((actualSpent / effectiveBudget) * 1000) / 10 : 0;
    const status =
      actualSpent > effectiveBudget ? 'overspent' : usedPct >= 80 ? 'warning' : 'healthy';

    return {
      ...b,
      actualSpent,
      prevSpent,
      rolloverAmount,
      effectiveBudget,
      remaining,
      usedPct,
      status,
    };
  });
}

export const GOAL_CATEGORIES = [
  'Emergency Fund',
  'Car',
  'Travel',
  'House',
  'Education',
  'Gadgets',
  'Wedding',
  'Other',
];

export function normalizeGoal(raw) {
  const targetAmount = Math.max(0, Number(raw.targetAmount) || 0);
  const savedAmount = Math.max(0, Number(raw.savedAmount) || 0);
  let contributions = [];
  if (Array.isArray(raw.contributions)) {
    contributions = raw.contributions;
  } else if (typeof raw.contributions === 'string' && raw.contributions) {
    try {
      const parsed = JSON.parse(raw.contributions);
      if (Array.isArray(parsed)) contributions = parsed;
    } catch {
      contributions = [];
    }
  }
  return {
    id: String(raw.id || crypto.randomUUID()),
    name: String(raw.name || '').trim(),
    category: String(raw.category || 'Emergency Fund'),
    targetAmount,
    savedAmount,
    targetDate: String(raw.targetDate || '').slice(0, 10),
    notes: String(raw.notes || '').trim(),
    contributions,
    createdAt: String(raw.createdAt || new Date().toISOString()),
  };
}

/**
 * Computes progress, remaining amount, months left, and required monthly savings for a goal.
 */
export function calculateGoalMetrics(goal, referenceDate = new Date()) {
  const targetAmount = Math.max(0, Number(goal.targetAmount) || 0);
  const savedAmount = Math.max(0, Number(goal.savedAmount) || 0);
  const remainingAmount = Math.max(0, Number((targetAmount - savedAmount).toFixed(2)));
  const progressPct =
    targetAmount > 0 ? Math.min(100, Math.round((savedAmount / targetAmount) * 1000) / 10) : 0;
  const isCompleted = targetAmount > 0 && savedAmount >= targetAmount;

  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const target = parseISODateLocal(goal.targetDate);

  let monthsLeft = 0;
  let isOverdue = false;
  if (target) {
    if (target < today) {
      isOverdue = !isCompleted;
      monthsLeft = 0;
    } else {
      const yearDiff = target.getFullYear() - today.getFullYear();
      const monthDiff = target.getMonth() - today.getMonth();
      const dayBonus = target.getDate() > today.getDate() ? 1 : 0;
      monthsLeft = Math.max(1, yearDiff * 12 + monthDiff + dayBonus);
    }
  }

  const requiredMonthlySavings = isCompleted
    ? 0
    : Number((remainingAmount / Math.max(1, monthsLeft)).toFixed(2));

  return {
    remainingAmount,
    progressPct,
    isCompleted,
    isOverdue,
    monthsLeft,
    requiredMonthlySavings,
  };
}

export const BILL_CATEGORIES = [
  'Subscription',
  'Rent',
  'Electricity',
  'Internet',
  'Water & Gas',
  'Phone',
  'Insurance',
  'Other',
];

export const BILLING_CYCLES = ['Monthly', 'Yearly', 'Quarterly', 'Weekly'];

export function advanceBillDate(isoDate, cycle = 'Monthly') {
  const d = parseISODateLocal(isoDate) || new Date();
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (cycle === 'Yearly') {
    next.setFullYear(next.getFullYear() + 1);
  } else if (cycle === 'Quarterly') {
    next.setMonth(next.getMonth() + 3);
  } else if (cycle === 'Weekly') {
    next.setDate(next.getDate() + 7);
  } else {
    next.setMonth(next.getMonth() + 1);
  }
  return todayISO(next);
}

export function getBillMonthlyEquivalent(bill) {
  const amt = Math.max(0, Number(bill.amount) || 0);
  if (bill.billingCycle === 'Yearly') return amt / 12;
  if (bill.billingCycle === 'Quarterly') return amt / 3;
  if (bill.billingCycle === 'Weekly') return (amt * 52) / 12;
  return amt;
}

export function getBillYearlyEquivalent(bill) {
  return getBillMonthlyEquivalent(bill) * 12;
}

export function normalizeBill(raw) {
  const startDate = String(raw.startDate || todayISO()).slice(0, 10);
  const billingCycle = BILLING_CYCLES.includes(raw.billingCycle) ? raw.billingCycle : 'Monthly';
  const nextDueDate = String(raw.nextDueDate || advanceBillDate(startDate, billingCycle)).slice(
    0,
    10
  );
  return {
    id: String(raw.id || crypto.randomUUID()),
    name: String(raw.name || '').trim(),
    category: String(raw.category || 'Subscription'),
    amount: Math.max(0, Number(raw.amount) || 0),
    billingCycle,
    startDate,
    nextDueDate,
    paymentMode: String(raw.paymentMode || 'UPI'),
    paidCount: Math.max(0, parseInt(raw.paidCount, 10) || 0),
    ended: raw.ended === true || raw.ended === 'true' || raw.ended === 'TRUE',
    notes: String(raw.notes || '').trim(),
    createdAt: String(raw.createdAt || new Date().toISOString()),
  };
}
