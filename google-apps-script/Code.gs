/**
 * Google Apps Script backend for ExpManager (Transactions, EMIs, Debts)
 *
 * SECURITY SETUP (REQUIRED):
 * 1. Open Google Sheets (https://sheets.new) and create a new spreadsheet.
 * 2. Go to Extensions -> Apps Script.
 * 3. Replace the default code with this entire file and save.
 * 4. In Apps Script, open Project Settings (gear icon) -> Script Properties -> Add script property:
 *      Property: API_TOKEN
 *      Value:    <a strong random secret, e.g., 32+ characters>
 *    All requests without a matching token in the POST body are rejected (401).
 * 5. Click Deploy -> New deployment -> Select type: Web app.
 * 6. Set "Execute as": Me. Set "Who has access":
 *      - "Only myself" (if accessing via Google-authenticated proxy/session), OR
 *      - "Anyone" ONLY after setting a strong API_TOKEN in Script Properties.
 * 7. Copy the Web App URL and paste both the URL and your API_TOKEN into ExpManager -> Settings.
 */

const TRANSACTIONS_SHEET = 'Transactions';
const EMIS_SHEET = 'EMIs';
const DEBTS_SHEET = 'Debts';
const BUDGETS_SHEET = 'Budgets';
const GOALS_SHEET = 'Goals';
const BILLS_SHEET = 'Bills';

const TRANSACTION_HEADERS = [
  'id',
  'date',
  'type',
  'category',
  'description',
  'amount',
  'paymentMode',
  'isRecurring',
  'linkedEntityType',
  'linkedEntityId',
  'linkedMeta',
  'createdAt',
];

const EMI_HEADERS = [
  'id',
  'name',
  'lender',
  'category',
  'totalLoanAmount',
  'monthlyEmi',
  'interestRate',
  'remainingTenure',
  'paidTenure',
  'totalTenure',
  'dueDay',
  'startDate',
  'lastPaidMonth',
  'createdAt',
];

const DEBT_HEADERS = [
  'id',
  'name',
  'lender',
  'type',
  'originalAmount',
  'outstandingBalance',
  'interestRate',
  'minMonthlyPayment',
  'dueDateNotes',
  'createdAt',
];

const BUDGET_HEADERS = [
  'id',
  'category',
  'monthlyLimit',
  'rolloverEnabled',
  'createdAt',
];

const GOAL_HEADERS = [
  'id',
  'name',
  'category',
  'targetAmount',
  'savedAmount',
  'targetDate',
  'notes',
  'createdAt',
];

const BILL_HEADERS = [
  'id',
  'name',
  'category',
  'amount',
  'billingCycle',
  'startDate',
  'nextDueDate',
  'paymentMode',
  'paidCount',
  'ended',
  'notes',
  'createdAt',
];

function safeEqual(a, b) {
  const strA = String(a || '');
  const strB = String(b || '');
  if (!strA || !strB || strA.length !== strB.length) return false;
  let diff = 0;
  for (let i = 0; i < strA.length; i++) {
    diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
  }
  return diff === 0;
}

function verifyRequestToken(providedToken) {
  const expected = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
  if (!expected || expected.trim().length < 16) {
    return {
      ok: false,
      error:
        'Server API_TOKEN is not configured (must be at least 16 chars in Apps Script Properties).',
    };
  }
  if (!safeEqual(providedToken, expected.trim())) {
    return { ok: false, error: 'Unauthorized: invalid or missing API token.' };
  }
  return { ok: true };
}

function getOrCreateSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  } else if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  } else if (sheet.getLastColumn() < headers.length) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sheet;
}

function sheetToObjects(sheet, headers) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  const numCols = Math.min(sheet.getLastColumn(), headers.length);
  const values = sheet.getRange(2, 1, lastRow - 1, numCols).getValues();
  return values
    .filter((row) => row[0] !== '' && row[0] !== null)
    .map((row) => {
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = idx < row.length ? row[idx] : '';
      });
      return obj;
    });
}

function findRowById(sheet, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) {
      return i + 2;
    }
  }
  return -1;
}

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function normalizeTransaction(tx) {
  const amount = Number(tx.amount);
  if (!isFinite(amount) || amount < 0) {
    throw new Error('Invalid transaction amount.');
  }
  const linkedMetaStr =
    typeof tx.linkedMeta === 'string'
      ? tx.linkedMeta
      : tx.linkedMeta
      ? JSON.stringify(tx.linkedMeta)
      : '';
  return {
    id: String(tx.id || Utilities.getUuid()),
    date: String(tx.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
    type: tx.type === 'Income' ? 'Income' : 'Expense',
    category: String(tx.category || 'Other'),
    description: String(tx.description || ''),
    amount,
    paymentMode: String(tx.paymentMode || 'UPI'),
    isRecurring: tx.isRecurring === true || tx.isRecurring === 'true' || tx.isRecurring === 'TRUE',
    linkedEntityType: String(tx.linkedEntityType || ''),
    linkedEntityId: String(tx.linkedEntityId || ''),
    linkedMeta: linkedMetaStr,
    createdAt: String(tx.createdAt || new Date().toISOString()),
  };
}

function normalizeEmi(emi) {
  const monthlyEmi = Math.max(0, Number(emi.monthlyEmi) || 0);
  const remainingTenure = Math.max(0, parseInt(emi.remainingTenure, 10) || 0);
  const paidTenure = Math.max(0, parseInt(emi.paidTenure, 10) || 0);
  const totalTenure = Math.max(
    remainingTenure + paidTenure,
    parseInt(emi.totalTenure, 10) || remainingTenure + paidTenure || 1
  );
  return {
    id: String(emi.id || Utilities.getUuid()),
    name: String(emi.name || ''),
    lender: String(emi.lender || ''),
    category: String(emi.category || 'Personal Loan'),
    totalLoanAmount: Math.max(0, Number(emi.totalLoanAmount) || 0),
    monthlyEmi,
    interestRate: Math.max(0, Number(emi.interestRate) || 0),
    remainingTenure,
    paidTenure,
    totalTenure,
    dueDay: Math.min(31, Math.max(1, parseInt(emi.dueDay, 10) || 5)),
    startDate: String(emi.startDate || '').slice(0, 10),
    lastPaidMonth: String(emi.lastPaidMonth || ''),
    createdAt: String(emi.createdAt || new Date().toISOString()),
  };
}

function normalizeDebt(debt) {
  const originalAmount = Math.max(0, Number(debt.originalAmount) || 0);
  const outstandingBalance = Math.max(0, Number(debt.outstandingBalance) || 0);
  return {
    id: String(debt.id || Utilities.getUuid()),
    name: String(debt.name || ''),
    lender: String(debt.lender || ''),
    type: String(debt.type || 'Personal Loan'),
    originalAmount,
    outstandingBalance,
    interestRate: Math.max(0, Number(debt.interestRate) || 0),
    minMonthlyPayment: Math.max(0, Number(debt.minMonthlyPayment) || 0),
    dueDateNotes: String(debt.dueDateNotes || ''),
    createdAt: String(debt.createdAt || new Date().toISOString()),
  };
}

function normalizeBudget(b) {
  return {
    id: String(b.id || Utilities.getUuid()),
    category: String(b.category || 'Food & Dining'),
    monthlyLimit: Math.max(0, Number(b.monthlyLimit) || 0),
    rolloverEnabled:
      b.rolloverEnabled === true || b.rolloverEnabled === 'true' || b.rolloverEnabled === 'TRUE',
    createdAt: String(b.createdAt || new Date().toISOString()),
  };
}

function normalizeGoal(g) {
  return {
    id: String(g.id || Utilities.getUuid()),
    name: String(g.name || ''),
    category: String(g.category || 'Emergency Fund'),
    targetAmount: Math.max(0, Number(g.targetAmount) || 0),
    savedAmount: Math.max(0, Number(g.savedAmount) || 0),
    targetDate: String(g.targetDate || '').slice(0, 10),
    notes: String(g.notes || ''),
    createdAt: String(g.createdAt || new Date().toISOString()),
  };
}

function normalizeBill(b) {
  return {
    id: String(b.id || Utilities.getUuid()),
    name: String(b.name || ''),
    category: String(b.category || 'Subscription'),
    amount: Math.max(0, Number(b.amount) || 0),
    billingCycle: String(b.billingCycle || 'Monthly'),
    startDate: String(b.startDate || '').slice(0, 10),
    nextDueDate: String(b.nextDueDate || '').slice(0, 10),
    paymentMode: String(b.paymentMode || 'UPI'),
    paidCount: Math.max(0, parseInt(b.paidCount, 10) || 0),
    ended: b.ended === true || b.ended === 'true' || b.ended === 'TRUE',
    notes: String(b.notes || ''),
    createdAt: String(b.createdAt || new Date().toISOString()),
  };
}

/**
 * Unauthenticated GET requests are rejected. All authenticated operations use POST
 * so the API token is never exposed in URLs or query logs.
 */
function doGet() {
  return jsonResponse({
    ok: false,
    error: 'GET requests are disabled for security. Use authenticated POST requests.',
  });
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const auth = verifyRequestToken(body.token);
    if (!auth.ok) {
      return jsonResponse(auth);
    }

    const action = body.action;
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    const txSheet = getOrCreateSheet(ss, TRANSACTIONS_SHEET, TRANSACTION_HEADERS);
    const emiSheet = getOrCreateSheet(ss, EMIS_SHEET, EMI_HEADERS);
    const debtSheet = getOrCreateSheet(ss, DEBTS_SHEET, DEBT_HEADERS);
    const budgetSheet = getOrCreateSheet(ss, BUDGETS_SHEET, BUDGET_HEADERS);
    const goalSheet = getOrCreateSheet(ss, GOALS_SHEET, GOAL_HEADERS);
    const billSheet = getOrCreateSheet(ss, BILLS_SHEET, BILL_HEADERS);

    if (action === 'ping') {
      return jsonResponse({
        ok: true,
        message: 'Authenticated & connected to Google Sheet: ' + ss.getName(),
        sheetName: ss.getName(),
      });
    }

    if (action === 'getAll') {
      const transactions = sheetToObjects(txSheet, TRANSACTION_HEADERS).map(normalizeTransaction);
      const emis = sheetToObjects(emiSheet, EMI_HEADERS).map(normalizeEmi);
      const debts = sheetToObjects(debtSheet, DEBT_HEADERS).map(normalizeDebt);
      const budgets = sheetToObjects(budgetSheet, BUDGET_HEADERS).map(normalizeBudget);
      const goals = sheetToObjects(goalSheet, GOAL_HEADERS).map(normalizeGoal);
      const bills = sheetToObjects(billSheet, BILL_HEADERS).map(normalizeBill);

      return jsonResponse({
        ok: true,
        sheetName: ss.getName(),
        transactions,
        emis,
        debts,
        budgets,
        goals,
        bills,
      });
    }

    if (action === 'addTransaction') {
      const tx = normalizeTransaction(body.transaction || {});
      txSheet.appendRow(TRANSACTION_HEADERS.map((h) => tx[h]));
      return jsonResponse({ ok: true, transaction: tx });
    }

    if (action === 'updateTransaction') {
      const tx = normalizeTransaction(body.transaction || {});
      const row = findRowById(txSheet, tx.id);
      if (row === -1) return jsonResponse({ ok: false, error: 'Transaction not found' });
      txSheet.getRange(row, 1, 1, TRANSACTION_HEADERS.length).setValues([
        TRANSACTION_HEADERS.map((h) => tx[h]),
      ]);
      return jsonResponse({ ok: true, transaction: tx });
    }

    if (action === 'deleteTransaction') {
      const row = findRowById(txSheet, body.id);
      if (row === -1) return jsonResponse({ ok: true });

      const txValues = txSheet.getRange(row, 1, 1, TRANSACTION_HEADERS.length).getValues()[0];
      const txObj = {};
      TRANSACTION_HEADERS.forEach((h, idx) => {
        txObj[h] = txValues[idx];
      });

      let reversedEmi = null;
      let reversedDebt = null;

      if (txObj.linkedEntityType === 'emi' && txObj.linkedEntityId) {
        const emiRow = findRowById(emiSheet, txObj.linkedEntityId);
        if (emiRow !== -1) {
          const emiValues = emiSheet.getRange(emiRow, 1, 1, EMI_HEADERS.length).getValues()[0];
          const emiObj = {};
          EMI_HEADERS.forEach((h, idx) => {
            emiObj[h] = emiValues[idx];
          });
          let meta = {};
          try {
            meta = txObj.linkedMeta ? JSON.parse(txObj.linkedMeta) : {};
          } catch (err) {
            meta = {};
          }
          reversedEmi = normalizeEmi({
            ...emiObj,
            remainingTenure: (parseInt(emiObj.remainingTenure, 10) || 0) + 1,
            paidTenure: Math.max(0, (parseInt(emiObj.paidTenure, 10) || 0) - 1),
            lastPaidMonth: meta.isAdvance
              ? emiObj.lastPaidMonth
              : meta.previousLastPaidMonth || '',
          });
          emiSheet.getRange(emiRow, 1, 1, EMI_HEADERS.length).setValues([
            EMI_HEADERS.map((h) => reversedEmi[h]),
          ]);
        }
      } else if (txObj.linkedEntityType === 'debt' && txObj.linkedEntityId) {
        const debtRow = findRowById(debtSheet, txObj.linkedEntityId);
        if (debtRow !== -1) {
          const debtValues = debtSheet.getRange(debtRow, 1, 1, DEBT_HEADERS.length).getValues()[0];
          const debtObj = {};
          DEBT_HEADERS.forEach((h, idx) => {
            debtObj[h] = debtValues[idx];
          });
          reversedDebt = normalizeDebt({
            ...debtObj,
            outstandingBalance:
              (Number(debtObj.outstandingBalance) || 0) + (Number(txObj.amount) || 0),
          });
          debtSheet.getRange(debtRow, 1, 1, DEBT_HEADERS.length).setValues([
            DEBT_HEADERS.map((h) => reversedDebt[h]),
          ]);
        }
      }

      txSheet.deleteRow(row);
      return jsonResponse({ ok: true, reversedEmi, reversedDebt });
    }

    if (action === 'addEmi') {
      const emi = normalizeEmi(body.emi || {});
      emiSheet.appendRow(EMI_HEADERS.map((h) => emi[h]));
      return jsonResponse({ ok: true, emi });
    }

    if (action === 'updateEmi') {
      const emi = normalizeEmi(body.emi || {});
      const row = findRowById(emiSheet, emi.id);
      if (row === -1) return jsonResponse({ ok: false, error: 'EMI not found' });
      emiSheet.getRange(row, 1, 1, EMI_HEADERS.length).setValues([
        EMI_HEADERS.map((h) => emi[h]),
      ]);
      return jsonResponse({ ok: true, emi });
    }

    if (action === 'deleteEmi') {
      const row = findRowById(emiSheet, body.id);
      if (row !== -1) emiSheet.deleteRow(row);
      return jsonResponse({ ok: true });
    }

    if (action === 'payEmiMonth') {
      const row = findRowById(emiSheet, body.id);
      if (row === -1) return jsonResponse({ ok: false, error: 'EMI not found' });
      const values = emiSheet.getRange(row, 1, 1, EMI_HEADERS.length).getValues()[0];
      const existing = {};
      EMI_HEADERS.forEach((h, idx) => {
        existing[h] = values[idx];
      });

      const paymentDate = body.paymentDate || new Date().toISOString().slice(0, 10);
      const paymentMonth = String(paymentDate).slice(0, 7);
      const isAdvance = Boolean(body.isAdvance);

      if ((parseInt(existing.remainingTenure, 10) || 0) <= 0) {
        return jsonResponse({ ok: false, error: 'EMI is already fully paid.' });
      }
      if (!isAdvance && String(existing.lastPaidMonth || '') === paymentMonth) {
        return jsonResponse({
          ok: false,
          error: 'This EMI has already been paid for ' + paymentMonth + '. Use Advance Payment for extra installments.',
        });
      }

      const previousLastPaidMonth = String(existing.lastPaidMonth || '');
      const updated = normalizeEmi({
        ...existing,
        remainingTenure: Math.max(0, (parseInt(existing.remainingTenure, 10) || 0) - 1),
        paidTenure: (parseInt(existing.paidTenure, 10) || 0) + 1,
        lastPaidMonth: isAdvance ? previousLastPaidMonth || paymentMonth : paymentMonth,
      });
      emiSheet.getRange(row, 1, 1, EMI_HEADERS.length).setValues([
        EMI_HEADERS.map((h) => updated[h]),
      ]);

      const tx = normalizeTransaction({
        date: paymentDate,
        type: 'Expense',
        category: 'EMI Payment',
        description:
          (isAdvance ? 'EMI Advance: ' : 'EMI: ') +
          updated.name +
          (updated.lender ? ' (' + updated.lender + ')' : ''),
        amount: updated.monthlyEmi,
        paymentMode: body.paymentMode || 'Bank Transfer',
        linkedEntityType: 'emi',
        linkedEntityId: updated.id,
        linkedMeta: JSON.stringify({ previousLastPaidMonth, isAdvance }),
      });
      txSheet.appendRow(TRANSACTION_HEADERS.map((h) => tx[h]));

      return jsonResponse({ ok: true, emi: updated, transaction: tx });
    }

    if (action === 'addDebt') {
      const debt = normalizeDebt(body.debt || {});
      debtSheet.appendRow(DEBT_HEADERS.map((h) => debt[h]));
      return jsonResponse({ ok: true, debt });
    }

    if (action === 'updateDebt') {
      const debt = normalizeDebt(body.debt || {});
      const row = findRowById(debtSheet, debt.id);
      if (row === -1) return jsonResponse({ ok: false, error: 'Debt not found' });
      debtSheet.getRange(row, 1, 1, DEBT_HEADERS.length).setValues([
        DEBT_HEADERS.map((h) => debt[h]),
      ]);
      return jsonResponse({ ok: true, debt });
    }

    if (action === 'deleteDebt') {
      const row = findRowById(debtSheet, body.id);
      if (row !== -1) debtSheet.deleteRow(row);
      return jsonResponse({ ok: true });
    }

    if (action === 'logDebtPayment') {
      const row = findRowById(debtSheet, body.id);
      if (row === -1) return jsonResponse({ ok: false, error: 'Debt not found' });
      const values = debtSheet.getRange(row, 1, 1, DEBT_HEADERS.length).getValues()[0];
      const existing = {};
      DEBT_HEADERS.forEach((h, idx) => {
        existing[h] = values[idx];
      });
      const currentBal = Number(existing.outstandingBalance) || 0;
      const payAmount = Math.min(currentBal, Math.max(0, Number(body.amount) || 0));
      if (payAmount <= 0) {
        return jsonResponse({ ok: false, error: 'Invalid payment amount.' });
      }
      const paymentDate = body.paymentDate || new Date().toISOString().slice(0, 10);
      const updated = normalizeDebt({
        ...existing,
        outstandingBalance: Math.max(0, currentBal - payAmount),
      });
      debtSheet.getRange(row, 1, 1, DEBT_HEADERS.length).setValues([
        DEBT_HEADERS.map((h) => updated[h]),
      ]);

      const tx = normalizeTransaction({
        date: paymentDate,
        type: 'Expense',
        category: 'Debt Payment',
        description:
          'Debt Payment: ' + updated.name + (updated.lender ? ' (' + updated.lender + ')' : ''),
        amount: payAmount,
        paymentMode: body.paymentMode || 'Bank Transfer',
        linkedEntityType: 'debt',
        linkedEntityId: updated.id,
        linkedMeta: JSON.stringify({ amount: payAmount }),
      });
      txSheet.appendRow(TRANSACTION_HEADERS.map((h) => tx[h]));

      return jsonResponse({ ok: true, debt: updated, transaction: tx });
    }

    if (action === 'addBudget') {
      const budget = normalizeBudget(body.budget || {});
      budgetSheet.appendRow(BUDGET_HEADERS.map((h) => budget[h]));
      return jsonResponse({ ok: true, budget });
    }

    if (action === 'updateBudget') {
      const budget = normalizeBudget(body.budget || {});
      const row = findRowById(budgetSheet, budget.id);
      if (row === -1) return jsonResponse({ ok: false, error: 'Budget not found' });
      budgetSheet.getRange(row, 1, 1, BUDGET_HEADERS.length).setValues([
        BUDGET_HEADERS.map((h) => budget[h]),
      ]);
      return jsonResponse({ ok: true, budget });
    }

    if (action === 'deleteBudget') {
      const row = findRowById(budgetSheet, body.id);
      if (row !== -1) budgetSheet.deleteRow(row);
      return jsonResponse({ ok: true });
    }

    if (action === 'addGoal') {
      const goal = normalizeGoal(body.goal || {});
      goalSheet.appendRow(GOAL_HEADERS.map((h) => goal[h]));
      return jsonResponse({ ok: true, goal });
    }

    if (action === 'updateGoal') {
      const goal = normalizeGoal(body.goal || {});
      const row = findRowById(goalSheet, goal.id);
      if (row === -1) return jsonResponse({ ok: false, error: 'Goal not found' });
      goalSheet.getRange(row, 1, 1, GOAL_HEADERS.length).setValues([
        GOAL_HEADERS.map((h) => goal[h]),
      ]);
      return jsonResponse({ ok: true, goal });
    }

    if (action === 'deleteGoal') {
      const row = findRowById(goalSheet, body.id);
      if (row !== -1) goalSheet.deleteRow(row);
      return jsonResponse({ ok: true });
    }

    if (action === 'contributeGoal') {
      const row = findRowById(goalSheet, body.id);
      if (row === -1) return jsonResponse({ ok: false, error: 'Goal not found' });
      const values = goalSheet.getRange(row, 1, 1, GOAL_HEADERS.length).getValues()[0];
      const existing = {};
      GOAL_HEADERS.forEach((h, idx) => {
        existing[h] = values[idx];
      });
      const amount = Math.max(0, Number(body.amount) || 0);
      if (amount <= 0) return jsonResponse({ ok: false, error: 'Invalid contribution amount.' });
      const updated = normalizeGoal({
        ...existing,
        savedAmount: (Number(existing.savedAmount) || 0) + amount,
      });
      goalSheet.getRange(row, 1, 1, GOAL_HEADERS.length).setValues([
        GOAL_HEADERS.map((h) => updated[h]),
      ]);

      let tx = null;
      if (body.logExpense) {
        tx = normalizeTransaction({
          date: body.paymentDate || new Date().toISOString().slice(0, 10),
          type: 'Expense',
          category: 'Other',
          description: 'Goal Contribution: ' + updated.name,
          amount,
          paymentMode: body.paymentMode || 'Bank Transfer',
          linkedEntityType: 'goal',
          linkedEntityId: updated.id,
          linkedMeta: JSON.stringify({ amount }),
        });
        txSheet.appendRow(TRANSACTION_HEADERS.map((h) => tx[h]));
      }
      return jsonResponse({ ok: true, goal: updated, transaction: tx });
    }

    if (action === 'addBill') {
      const bill = normalizeBill(body.bill || {});
      billSheet.appendRow(BILL_HEADERS.map((h) => bill[h]));
      return jsonResponse({ ok: true, bill });
    }

    if (action === 'updateBill') {
      const bill = normalizeBill(body.bill || {});
      const row = findRowById(billSheet, bill.id);
      if (row === -1) return jsonResponse({ ok: false, error: 'Bill not found' });
      billSheet.getRange(row, 1, 1, BILL_HEADERS.length).setValues([
        BILL_HEADERS.map((h) => bill[h]),
      ]);
      return jsonResponse({ ok: true, bill });
    }

    if (action === 'deleteBill') {
      const row = findRowById(billSheet, body.id);
      if (row !== -1) billSheet.deleteRow(row);
      return jsonResponse({ ok: true });
    }

    if (action === 'syncAll') {
      const transactions = Array.isArray(body.transactions) ? body.transactions : [];
      const emis = Array.isArray(body.emis) ? body.emis : [];
      const debts = Array.isArray(body.debts) ? body.debts : [];
      const budgets = Array.isArray(body.budgets) ? body.budgets : [];
      const goals = Array.isArray(body.goals) ? body.goals : [];
      const bills = Array.isArray(body.bills) ? body.bills : [];

      if (txSheet.getLastRow() > 1) txSheet.deleteRows(2, txSheet.getLastRow() - 1);
      if (transactions.length > 0) {
        const rows = transactions.map((t) => {
          const item = normalizeTransaction(t);
          return TRANSACTION_HEADERS.map((h) => item[h]);
        });
        txSheet.getRange(2, 1, rows.length, TRANSACTION_HEADERS.length).setValues(rows);
      }

      if (emiSheet.getLastRow() > 1) emiSheet.deleteRows(2, emiSheet.getLastRow() - 1);
      if (emis.length > 0) {
        const rows = emis.map((item) => {
          const emi = normalizeEmi(item);
          return EMI_HEADERS.map((h) => emi[h]);
        });
        emiSheet.getRange(2, 1, rows.length, EMI_HEADERS.length).setValues(rows);
      }

      if (debtSheet.getLastRow() > 1) debtSheet.deleteRows(2, debtSheet.getLastRow() - 1);
      if (debts.length > 0) {
        const rows = debts.map((item) => {
          const d = normalizeDebt(item);
          return DEBT_HEADERS.map((h) => d[h]);
        });
        debtSheet.getRange(2, 1, rows.length, DEBT_HEADERS.length).setValues(rows);
      }

      if (budgetSheet.getLastRow() > 1) budgetSheet.deleteRows(2, budgetSheet.getLastRow() - 1);
      if (budgets.length > 0) {
        const rows = budgets.map((item) => {
          const b = normalizeBudget(item);
          return BUDGET_HEADERS.map((h) => b[h]);
        });
        budgetSheet.getRange(2, 1, rows.length, BUDGET_HEADERS.length).setValues(rows);
      }

      if (goalSheet.getLastRow() > 1) goalSheet.deleteRows(2, goalSheet.getLastRow() - 1);
      if (goals.length > 0) {
        const rows = goals.map((item) => {
          const g = normalizeGoal(item);
          return GOAL_HEADERS.map((h) => g[h]);
        });
        goalSheet.getRange(2, 1, rows.length, GOAL_HEADERS.length).setValues(rows);
      }

      if (billSheet.getLastRow() > 1) billSheet.deleteRows(2, billSheet.getLastRow() - 1);
      if (bills.length > 0) {
        const rows = bills.map((item) => {
          const b = normalizeBill(item);
          return BILL_HEADERS.map((h) => b[h]);
        });
        billSheet.getRange(2, 1, rows.length, BILL_HEADERS.length).setValues(rows);
      }

      return jsonResponse({ ok: true });
    }

    return jsonResponse({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}
