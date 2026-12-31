import {
  normalizeBill,
  normalizeBudget,
  normalizeDebt,
  normalizeEmi,
  normalizeGoal,
  normalizeTransaction,
} from '../utils/format';

const STORAGE_KEYS = {
  SCRIPT_URL: 'expmanager_google_script_url',
  API_TOKEN: 'expmanager_google_api_token',
  CURRENCY: 'expmanager_currency',
  TRANSACTIONS: 'expmanager_local_transactions',
  EMIS: 'expmanager_local_emis_v2',
  DEBTS: 'expmanager_local_debts',
  BUDGETS: 'expmanager_local_budgets',
  GOALS: 'expmanager_local_goals',
  BILLS: 'expmanager_local_bills',
  SCENARIOS: 'expmanager_local_scenarios',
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
    sessionStorage.removeItem(STORAGE_KEYS.API_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.API_TOKEN);
  }
  return cleaned;
}

export function getSavedApiToken() {
  return sessionStorage.getItem(STORAGE_KEYS.API_TOKEN) || '';
}

export function saveApiToken(token) {
  const cleaned = (token || '').trim();
  if (cleaned) {
    sessionStorage.setItem(STORAGE_KEYS.API_TOKEN, cleaned);
  } else {
    sessionStorage.removeItem(STORAGE_KEYS.API_TOKEN);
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
  let budgets = [];
  let goals = [];
  let bills = [];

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
  try {
    budgets = JSON.parse(localStorage.getItem(STORAGE_KEYS.BUDGETS) || '[]').map(normalizeBudget);
  } catch {
    budgets = [];
  }
  try {
    goals = JSON.parse(localStorage.getItem(STORAGE_KEYS.GOALS) || '[]').map(normalizeGoal);
  } catch {
    goals = [];
  }
  try {
    bills = JSON.parse(localStorage.getItem(STORAGE_KEYS.BILLS) || '[]').map(normalizeBill);
  } catch {
    bills = [];
  }

  return { transactions, emis, debts, budgets, goals, bills };
}

export function saveLocalData(transactions, emis, debts, budgets, goals, bills) {
  localStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(transactions));
  localStorage.setItem(STORAGE_KEYS.EMIS, JSON.stringify(emis));
  localStorage.setItem(STORAGE_KEYS.DEBTS, JSON.stringify(debts));
  if (budgets !== undefined) {
    localStorage.setItem(STORAGE_KEYS.BUDGETS, JSON.stringify(budgets));
  }
  if (goals !== undefined) {
    localStorage.setItem(STORAGE_KEYS.GOALS, JSON.stringify(goals));
  }
  if (bills !== undefined) {
    localStorage.setItem(STORAGE_KEYS.BILLS, JSON.stringify(bills));
  }
}

export function loadSavedScenarios() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.SCENARIOS) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function saveScenarios(scenarios) {
  localStorage.setItem(STORAGE_KEYS.SCENARIOS, JSON.stringify(scenarios));
}

export function resetLocalData() {
  localStorage.setItem(STORAGE_KEYS.TRANSACTIONS, '[]');
  localStorage.setItem(STORAGE_KEYS.EMIS, '[]');
  localStorage.setItem(STORAGE_KEYS.DEBTS, '[]');
  localStorage.setItem(STORAGE_KEYS.BUDGETS, '[]');
  localStorage.setItem(STORAGE_KEYS.GOALS, '[]');
  localStorage.setItem(STORAGE_KEYS.BILLS, '[]');
}

async function postToAppsScript(scriptUrl, payload, apiToken) {
  const token = (apiToken ?? getSavedApiToken()).trim();
  if (!token) {
    throw new Error('Missing API secret token. Enter your Apps Script API_TOKEN in Settings.');
  }

  const res = await fetch(scriptUrl.trim(), {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({ ...payload, token }),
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

export async function testSheetConnection(scriptUrl, apiToken) {
  return postToAppsScript(scriptUrl, { action: 'ping' }, apiToken);
}

export async function fetchSheetData(scriptUrl, apiToken) {
  const data = await postToAppsScript(scriptUrl, { action: 'getAll' }, apiToken);
  return {
    sheetName: data.sheetName || 'Google Sheet',
    transactions: (data.transactions || []).map(normalizeTransaction),
    emis: (data.emis || []).map(normalizeEmi),
    debts: (data.debts || []).map(normalizeDebt),
    budgets: (data.budgets || []).map(normalizeBudget),
    goals: (data.goals || []).map(normalizeGoal),
    bills: (data.bills || []).map(normalizeBill),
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

export async function remotePayEmiMonth(scriptUrl, id, { paymentDate, paymentMode, isAdvance }) {
  return postToAppsScript(scriptUrl, {
    action: 'payEmiMonth',
    id,
    paymentDate,
    paymentMode,
    isAdvance: Boolean(isAdvance),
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

export async function remoteAddBudget(scriptUrl, budget) {
  return postToAppsScript(scriptUrl, { action: 'addBudget', budget });
}

export async function remoteUpdateBudget(scriptUrl, budget) {
  return postToAppsScript(scriptUrl, { action: 'updateBudget', budget });
}

export async function remoteDeleteBudget(scriptUrl, id) {
  return postToAppsScript(scriptUrl, { action: 'deleteBudget', id });
}

export async function remoteAddGoal(scriptUrl, goal) {
  return postToAppsScript(scriptUrl, { action: 'addGoal', goal });
}

export async function remoteUpdateGoal(scriptUrl, goal) {
  return postToAppsScript(scriptUrl, { action: 'updateGoal', goal });
}

export async function remoteDeleteGoal(scriptUrl, id) {
  return postToAppsScript(scriptUrl, { action: 'deleteGoal', id });
}

export async function remoteContributeGoal(
  scriptUrl,
  id,
  { amount, paymentDate, paymentMode, logExpense }
) {
  return postToAppsScript(scriptUrl, {
    action: 'contributeGoal',
    id,
    amount,
    paymentDate,
    paymentMode,
    logExpense: Boolean(logExpense),
  });
}

export async function remoteAddBill(scriptUrl, bill) {
  return postToAppsScript(scriptUrl, { action: 'addBill', bill });
}

export async function remoteUpdateBill(scriptUrl, bill) {
  return postToAppsScript(scriptUrl, { action: 'updateBill', bill });
}

export async function remoteDeleteBill(scriptUrl, id) {
  return postToAppsScript(scriptUrl, { action: 'deleteBill', id });
}

export async function remoteSyncAll(
  scriptUrl,
  transactions,
  emis,
  debts,
  budgets = [],
  goals = [],
  bills = []
) {
  return postToAppsScript(scriptUrl, {
    action: 'syncAll',
    transactions,
    emis,
    debts,
    budgets,
    goals,
    bills,
  });
}
