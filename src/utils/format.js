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

export function formatCurrency(amount, currencyCode = 'INR') {
  const cfg = CURRENCIES.find((c) => c.code === currencyCode) || CURRENCIES[0];
  const value = Number(amount) || 0;
  return new Intl.NumberFormat(cfg.locale, {
    style: 'currency',
    currency: cfg.code,
    maximumFractionDigits: value % 1 === 0 ? 0 : 2,
  }).format(value);
}

export function todayISO() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function currentMonthISO() {
  return todayISO().slice(0, 7);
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
    isRecurring: raw.isRecurring === true || raw.isRecurring === 'true' || raw.isRecurring === 'TRUE',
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
    outstandingBalance:
      originalAmount > 0 ? Math.min(originalAmount, outstandingBalance) : outstandingBalance,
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
