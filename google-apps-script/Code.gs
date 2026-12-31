/**
 * Google Apps Script backend for ExpManager (Transactions, EMIs, Debts)
 *
 * Setup:
 * 1. Open Google Sheets (https://sheets.new) and create a new spreadsheet.
 * 2. Go to Extensions -> Apps Script.
 * 3. Replace the default code with this entire file and save.
 * 4. Click Deploy -> New deployment -> Select type: Web app.
 * 5. Set "Execute as": Me, and "Who has access": Anyone.
 * 6. Click Deploy, authorize permissions, and copy the Web App URL.
 * 7. Paste the Web App URL into the React app's Google Sheet Settings.
 */

const TRANSACTIONS_SHEET = 'Transactions';
const EMIS_SHEET = 'EMIs';
const DEBTS_SHEET = 'Debts';

const TRANSACTION_HEADERS = [
  'id',
  'date',
  'type',
  'category',
  'description',
  'amount',
  'paymentMode',
  'isRecurring',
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
  return {
    id: String(tx.id || Utilities.getUuid()),
    date: String(tx.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
    type: tx.type === 'Income' ? 'Income' : 'Expense',
    category: String(tx.category || 'Other'),
    description: String(tx.description || ''),
    amount: Math.max(0, Number(tx.amount) || 0),
    paymentMode: String(tx.paymentMode || 'UPI'),
    isRecurring: tx.isRecurring === true || tx.isRecurring === 'true' || tx.isRecurring === 'TRUE',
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
  const outstandingBalance = Math.min(
    originalAmount > 0 ? originalAmount : Infinity,
    Math.max(0, Number(debt.outstandingBalance) || 0)
  );
  return {
    id: String(debt.id || Utilities.getUuid()),
    name: String(debt.name || ''),
    lender: String(debt.lender || ''),
    type: String(debt.type || 'Personal Loan'),
    originalAmount,
    outstandingBalance: isFinite(outstandingBalance) ? outstandingBalance : 0,
    interestRate: Math.max(0, Number(debt.interestRate) || 0),
    minMonthlyPayment: Math.max(0, Number(debt.minMonthlyPayment) || 0),
    dueDateNotes: String(debt.dueDateNotes || ''),
    createdAt: String(debt.createdAt || new Date().toISOString()),
  };
}

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || 'getAll';
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    const txSheet = getOrCreateSheet(ss, TRANSACTIONS_SHEET, TRANSACTION_HEADERS);
    const emiSheet = getOrCreateSheet(ss, EMIS_SHEET, EMI_HEADERS);
    const debtSheet = getOrCreateSheet(ss, DEBTS_SHEET, DEBT_HEADERS);

    if (action === 'ping') {
      return jsonResponse({
        ok: true,
        message: 'Connected to Google Sheet: ' + ss.getName(),
        sheetName: ss.getName(),
      });
    }

    const transactions = sheetToObjects(txSheet, TRANSACTION_HEADERS).map(normalizeTransaction);
    const emis = sheetToObjects(emiSheet, EMI_HEADERS).map(normalizeEmi);
    const debts = sheetToObjects(debtSheet, DEBT_HEADERS).map(normalizeDebt);

    return jsonResponse({
      ok: true,
      sheetName: ss.getName(),
      transactions,
      emis,
      debts,
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const action = body.action;
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    const txSheet = getOrCreateSheet(ss, TRANSACTIONS_SHEET, TRANSACTION_HEADERS);
    const emiSheet = getOrCreateSheet(ss, EMIS_SHEET, EMI_HEADERS);
    const debtSheet = getOrCreateSheet(ss, DEBTS_SHEET, DEBT_HEADERS);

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
      if (row !== -1) txSheet.deleteRow(row);
      return jsonResponse({ ok: true });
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
      const updated = normalizeEmi({
        ...existing,
        remainingTenure: Math.max(0, (parseInt(existing.remainingTenure, 10) || 0) - 1),
        paidTenure: (parseInt(existing.paidTenure, 10) || 0) + 1,
        lastPaidMonth: String(paymentDate).slice(0, 7),
      });
      emiSheet.getRange(row, 1, 1, EMI_HEADERS.length).setValues([
        EMI_HEADERS.map((h) => updated[h]),
      ]);

      const tx = normalizeTransaction({
        date: paymentDate,
        type: 'Expense',
        category: 'EMI Payment',
        description: 'EMI: ' + updated.name + (updated.lender ? ' (' + updated.lender + ')' : ''),
        amount: updated.monthlyEmi,
        paymentMode: body.paymentMode || 'Bank Transfer',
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
      const payAmount = Math.max(0, Number(body.amount) || 0);
      const paymentDate = body.paymentDate || new Date().toISOString().slice(0, 10);
      const updated = normalizeDebt({
        ...existing,
        outstandingBalance: Math.max(0, (Number(existing.outstandingBalance) || 0) - payAmount),
      });
      debtSheet.getRange(row, 1, 1, DEBT_HEADERS.length).setValues([
        DEBT_HEADERS.map((h) => updated[h]),
      ]);

      const tx = normalizeTransaction({
        date: paymentDate,
        type: 'Expense',
        category: 'Debt Payment',
        description: 'Debt Payment: ' + updated.name + (updated.lender ? ' (' + updated.lender + ')' : ''),
        amount: payAmount,
        paymentMode: body.paymentMode || 'Bank Transfer',
      });
      txSheet.appendRow(TRANSACTION_HEADERS.map((h) => tx[h]));

      return jsonResponse({ ok: true, debt: updated, transaction: tx });
    }

    if (action === 'syncAll') {
      const transactions = Array.isArray(body.transactions) ? body.transactions : [];
      const emis = Array.isArray(body.emis) ? body.emis : [];
      const debts = Array.isArray(body.debts) ? body.debts : [];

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

      return jsonResponse({ ok: true });
    }

    return jsonResponse({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}
