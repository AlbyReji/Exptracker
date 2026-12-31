import { normalizeDebt, normalizeEmi, normalizeTransaction } from '../utils/format';

const STORAGE_KEYS = {
  SCRIPT_URL: 'expmanager_google_script_url',
  CURRENCY: 'expmanager_currency',
  TRANSACTIONS: 'expmanager_local_transactions',
  EMIS: 'expmanager_local_emis_v2',
  DEBTS: 'expmanager_local_debts',
};

export function getSavedScriptUrl() {
  return localStorage.getItem(STORAGE_KEYS.SCRIPT_URL) || '';
}

export function saveScriptUrl(url) {
  const cleaned = (url || '').trim();
  if (cleaned) {
    localStorage.setItem(STORAGE_KEYS.SCRIPT_URL, cleaned);
  } else {
    localStorage.removeItem(STORAGE_KEYS.SCRIPT_URL);
  }
  return cleaned;
}

export function getSavedCurrency() {
  return localStorage.getItem(STORAGE_KEYS.CURRENCY) || 'INR';
}

export function saveCurrency(code) {
  localStorage.setItem(STORAGE_KEYS.CURRENCY, code);
}

export function loadLocalData() {
  let transactions = [];
  let emis = [];
  let debts = [];

  try {
    transactions = JSON.parse(localStorage.getItem(STORAGE_KEYS.TRANSACTIONS) || '[]').map(
      normalizeTransaction
    );
  } catch {
    transactions = [];
  }
  try {
    emis = JSON.parse(localStorage.getItem(STORAGE_KEYS.EMIS) || '[]').map(normalizeEmi);
  } catch {
    emis = [];
  }
  try {
    debts = JSON.parse(localStorage.getItem(STORAGE_KEYS.DEBTS) || '[]').map(normalizeDebt);
  } catch {
    debts = [];
  }

  return { transactions, emis, debts };
}

export function saveLocalData(transactions, emis, debts) {
  localStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(transactions));
  localStorage.setItem(STORAGE_KEYS.EMIS, JSON.stringify(emis));
  localStorage.setItem(STORAGE_KEYS.DEBTS, JSON.stringify(debts));
}

export function resetLocalData() {
  localStorage.setItem(STORAGE_KEYS.TRANSACTIONS, '[]');
  localStorage.setItem(STORAGE_KEYS.EMIS, '[]');
  localStorage.setItem(STORAGE_KEYS.DEBTS, '[]');
}

async function postToAppsScript(scriptUrl, payload) {
  const res = await fetch(scriptUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`Google Sheet request failed (${res.status})`);
  }

  const data = await res.json();
  if (!data.ok) {
    throw new Error(data.error || 'Google Sheet returned an error');
  }
  return data;
}

export async function testSheetConnection(scriptUrl) {
  const url = new URL(scriptUrl.trim());
  url.searchParams.set('action', 'ping');
  const res = await fetch(url.toString());
  if (!res.ok) {
    throw new Error(`Connection failed (${res.status})`);
  }
  const data = await res.json();
  if (!data.ok) {
    throw new Error(data.error || 'Failed to connect to Google Sheet');
  }
  return data;
}

export async function fetchSheetData(scriptUrl) {
  const url = new URL(scriptUrl.trim());
  url.searchParams.set('action', 'getAll');
  const res = await fetch(url.toString());
  if (!res.ok) {
    throw new Error(`Failed to fetch data (${res.status})`);
  }
  const data = await res.json();
  if (!data.ok) {
    throw new Error(data.error || 'Failed to load Google Sheet data');
  }
  return {
    sheetName: data.sheetName || 'Google Sheet',
    transactions: (data.transactions || []).map(normalizeTransaction),
    emis: (data.emis || []).map(normalizeEmi),
    debts: (data.debts || []).map(normalizeDebt),
  };
}

export async function remoteAddTransaction(scriptUrl, transaction) {
  return postToAppsScript(scriptUrl, { action: 'addTransaction', transaction });
}

export async function remoteUpdateTransaction(scriptUrl, transaction) {
  return postToAppsScript(scriptUrl, { action: 'updateTransaction', transaction });
}

export async function remoteDeleteTransaction(scriptUrl, id) {
  return postToAppsScript(scriptUrl, { action: 'deleteTransaction', id });
}

export async function remoteAddEmi(scriptUrl, emi) {
  return postToAppsScript(scriptUrl, { action: 'addEmi', emi });
}

export async function remoteUpdateEmi(scriptUrl, emi) {
  return postToAppsScript(scriptUrl, { action: 'updateEmi', emi });
}

export async function remoteDeleteEmi(scriptUrl, id) {
  return postToAppsScript(scriptUrl, { action: 'deleteEmi', id });
}

export async function remotePayEmiMonth(scriptUrl, id, { paymentDate, paymentMode }) {
  return postToAppsScript(scriptUrl, {
    action: 'payEmiMonth',
    id,
    paymentDate,
    paymentMode,
  });
}

export async function remoteAddDebt(scriptUrl, debt) {
  return postToAppsScript(scriptUrl, { action: 'addDebt', debt });
}

export async function remoteUpdateDebt(scriptUrl, debt) {
  return postToAppsScript(scriptUrl, { action: 'updateDebt', debt });
}

export async function remoteDeleteDebt(scriptUrl, id) {
  return postToAppsScript(scriptUrl, { action: 'deleteDebt', id });
}

export async function remoteLogDebtPayment(scriptUrl, id, { amount, paymentDate, paymentMode }) {
  return postToAppsScript(scriptUrl, {
    action: 'logDebtPayment',
    id,
    amount,
    paymentDate,
    paymentMode,
  });
}

export async function remoteSyncAll(scriptUrl, transactions, emis, debts) {
  return postToAppsScript(scriptUrl, { action: 'syncAll', transactions, emis, debts });
}
