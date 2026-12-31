import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  CalendarDays,
  Cloud,
  CloudOff,
  CreditCard,
  Download,
  Landmark,
  LayoutDashboard,
  Menu,
  PieChart,
  Settings,
  SlidersHorizontal,
  Target,
  X,
} from 'lucide-react';
import BillsView from './components/BillsView';
import BudgetsView from './components/BudgetsView';
import ConfirmModal from './components/ConfirmModal';
import DashboardView from './components/DashboardView';
import DebtManagerView from './components/DebtManagerView';
import EmiView from './components/EmiView';
import FinancialSimulatorView from './components/FinancialSimulatorView';
import MonthPicker from './components/MonthPicker';
import SavingsGoalsView from './components/SavingsGoalsView';
import SettingsView from './components/SettingsView';
import Toaster from './components/Toaster';
import TransactionsView from './components/TransactionsView';
import {
  fetchSheetData,
  getSavedApiToken,
  getSavedCurrency,
  getSavedScriptUrl,
  loadLocalData,
  remoteAddBill,
  remoteAddBudget,
  remoteAddDebt,
  remoteAddEmi,
  remoteAddGoal,
  remoteAddTransaction,
  remoteContributeGoal,
  remoteDeleteBill,
  remoteDeleteBudget,
  remoteDeleteDebt,
  remoteDeleteEmi,
  remoteDeleteGoal,
  remoteDeleteTransaction,
  remoteLogDebtPayment,
  remotePayEmiMonth,
  remoteSyncAll,
  remoteUpdateBill,
  remoteUpdateBudget,
  remoteUpdateDebt,
  remoteUpdateEmi,
  remoteUpdateGoal,
  remoteUpdateTransaction,
  resetLocalData,
  saveApiToken,
  saveCurrency,
  saveLocalData,
  saveScriptUrl,
  testSheetConnection,
} from './services/sheetsApi';
import {
  advanceBillDate,
  exportTransactionsToCsv,
  formatCurrency,
  normalizeBill,
  normalizeBudget,
  normalizeDebt,
  normalizeEmi,
  normalizeGoal,
  normalizeTransaction,
  todayISO,
} from './utils/format';

export default function App() {
  const [transactions, setTransactions] = useState([]);
  const [emis, setEmis] = useState([]);
  const [debts, setDebts] = useState([]);
  const [budgets, setBudgets] = useState([]);
  const [goals, setGoals] = useState([]);
  const [bills, setBills] = useState([]);

  const [scriptUrl, setScriptUrl] = useState(() => getSavedScriptUrl());
  const [apiToken, setApiToken] = useState(() => getSavedApiToken());
  const [sheetName, setSheetName] = useState('');
  const [currency, setCurrency] = useState(() => getSavedCurrency());
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('expmanager_theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState('');
  const [autoOpenAddTx, setAutoOpenAddTx] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmState, setConfirmState] = useState(null);
  const [toasts, setToasts] = useState([]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((text, type = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('expmanager_theme', theme);
  }, [theme]);

  const loadFromSheet = useCallback(
    async (url, token, notify = false) => {
      if (!token) {
        const local = loadLocalData();
        setTransactions(local.transactions);
        setEmis(local.emis);
        setDebts(local.debts);
        setBudgets(local.budgets);
        setGoals(local.goals);
        setBills(local.bills);
        return;
      }
      setBusy(true);
      try {
        const data = await fetchSheetData(url, token);
        setTransactions(data.transactions);
        setEmis(data.emis);
        setDebts(data.debts);
        setBudgets(data.budgets || []);
        setGoals(data.goals || []);
        setBills(data.bills || []);
        setSheetName(data.sheetName);
        saveLocalData(
          data.transactions,
          data.emis,
          data.debts,
          data.budgets || [],
          data.goals || [],
          data.bills || []
        );
        if (notify) {
          showToast(`Synced from ${data.sheetName || 'Google Sheet'}.`, 'success');
        }
      } catch (err) {
        const local = loadLocalData();
        setTransactions(local.transactions);
        setEmis(local.emis);
        setDebts(local.debts);
        setBudgets(local.budgets);
        setGoals(local.goals);
        setBills(local.bills);
        showToast(`Sheet sync failed: ${err.message}. Showing cached data.`, 'error');
      } finally {
        setBusy(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (scriptUrl && apiToken) {
      loadFromSheet(scriptUrl, apiToken);
    } else {
      const local = loadLocalData();
      setTransactions(local.transactions);
      setEmis(local.emis);
      setDebts(local.debts);
      setBudgets(local.budgets);
      setGoals(local.goals);
      setBills(local.bills);
    }
  }, [scriptUrl, apiToken, loadFromSheet]);

  const handleCurrencyChange = (code) => {
    setCurrency(code);
    saveCurrency(code);
  };

  // --- Google Sheet Connection ---
  const handleConnectSheet = async (url, token) => {
    setBusy(true);
    try {
      const info = await testSheetConnection(url, token);
      saveScriptUrl(url);
      saveApiToken(token);
      setScriptUrl(url);
      setApiToken(token);
      setSheetName(info.sheetName || 'Google Sheet');
      const data = await fetchSheetData(url, token);
      setTransactions(data.transactions);
      setEmis(data.emis);
      setDebts(data.debts);
      setBudgets(data.budgets || []);
      setGoals(data.goals || []);
      setBills(data.bills || []);
      saveLocalData(
        data.transactions,
        data.emis,
        data.debts,
        data.budgets || [],
        data.goals || [],
        data.bills || []
      );
      showToast(`Connected to ${info.sheetName || 'Google Sheet'}`, 'success');
      return info.sheetName || 'Google Sheet';
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnectSheet = () => {
    saveScriptUrl('');
    saveApiToken('');
    setScriptUrl('');
    setApiToken('');
    setSheetName('');
    showToast('Disconnected from Google Sheet. Using local storage.', 'info');
  };

  const handleSyncLocalToSheet = async () => {
    if (!scriptUrl) return;
    setBusy(true);
    try {
      await remoteSyncAll(scriptUrl, transactions, emis, debts, budgets, goals, bills);
      showToast('Pushed local data to Google Sheet.', 'success');
    } finally {
      setBusy(false);
    }
  };

  const isSheetConnected = Boolean(scriptUrl && apiToken);

  // --- Transactions CRUD ---
  const handleAddTransaction = async (raw) => {
    const item = normalizeTransaction(raw);
    setBusy(true);
    try {
      let saved = item;
      if (isSheetConnected) {
        const res = await remoteAddTransaction(scriptUrl, item);
        saved = normalizeTransaction(res.transaction || item);
      }
      setTransactions((prev) => {
        const next = [saved, ...prev];
        saveLocalData(next, emis, debts);
        return next;
      });
      showToast(`${saved.type} added.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateTransaction = async (raw) => {
    const existing = transactions.find((t) => t.id === raw.id);
    const item = normalizeTransaction({
      ...raw,
      linkedEntityType: existing?.linkedEntityType || raw.linkedEntityType || '',
      linkedEntityId: existing?.linkedEntityId || raw.linkedEntityId || '',
      linkedMeta: existing?.linkedMeta || raw.linkedMeta || null,
    });
    setBusy(true);
    try {
      if (isSheetConnected) {
        await remoteUpdateTransaction(scriptUrl, item);
      }
      const next = transactions.map((t) => (t.id === item.id ? item : t));
      setTransactions(next);
      saveLocalData(next, emis, debts);
      showToast('Transaction updated.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const executeDeleteTransaction = async (tx) => {
    setBusy(true);
    try {
      let nextEmis = emis;
      let nextDebts = debts;
      let nextGoals = goals;

      if (isSheetConnected) {
        const res = await remoteDeleteTransaction(scriptUrl, tx.id);
        if (res.reversedEmi) {
          const revEmi = normalizeEmi(res.reversedEmi);
          nextEmis = emis.map((e) => (e.id === revEmi.id ? revEmi : e));
        }
        if (res.reversedDebt) {
          const revDebt = normalizeDebt(res.reversedDebt);
          nextDebts = debts.map((d) => (d.id === revDebt.id ? revDebt : d));
        }
      } else {
        if (tx.linkedEntityType === 'emi' && tx.linkedEntityId) {
          const targetEmi = emis.find((e) => e.id === tx.linkedEntityId);
          if (targetEmi) {
            const meta = tx.linkedMeta || {};
            const reversed = normalizeEmi({
              ...targetEmi,
              remainingTenure: targetEmi.remainingTenure + 1,
              paidTenure: Math.max(0, (targetEmi.paidTenure || 0) - 1),
              lastPaidMonth: meta.isAdvance
                ? targetEmi.lastPaidMonth
                : meta.previousLastPaidMonth || '',
            });
            nextEmis = emis.map((e) => (e.id === reversed.id ? reversed : e));
          }
        } else if (tx.linkedEntityType === 'debt' && tx.linkedEntityId) {
          const targetDebt = debts.find((d) => d.id === tx.linkedEntityId);
          if (targetDebt) {
            const reversed = normalizeDebt({
              ...targetDebt,
              outstandingBalance: targetDebt.outstandingBalance + (Number(tx.amount) || 0),
            });
            nextDebts = debts.map((d) => (d.id === reversed.id ? reversed : d));
          }
        } else if (tx.linkedEntityType === 'goal' && tx.linkedEntityId) {
          const targetGoal = goals.find((g) => g.id === tx.linkedEntityId);
          if (targetGoal) {
            const reversed = normalizeGoal({
              ...targetGoal,
              savedAmount: Math.max(0, targetGoal.savedAmount - (Number(tx.amount) || 0)),
            });
            nextGoals = goals.map((g) => (g.id === reversed.id ? reversed : g));
          }
        }
      }

      const nextTx = transactions.filter((t) => t.id !== tx.id);
      setTransactions(nextTx);
      setEmis(nextEmis);
      setDebts(nextDebts);
      setGoals(nextGoals);
      saveLocalData(nextTx, nextEmis, nextDebts, budgets, nextGoals);
      setConfirmState(null);
      showToast(
        tx.linkedEntityType === 'emi'
          ? 'Transaction deleted and linked EMI repayment reversed.'
          : tx.linkedEntityType === 'debt'
          ? 'Transaction deleted and linked debt balance restored.'
          : tx.linkedEntityType === 'goal'
          ? 'Transaction deleted and linked goal contribution reversed.'
          : 'Transaction deleted.',
        'info'
      );
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const requestDeleteTransaction = (id) => {
    const tx = transactions.find((t) => t.id === id);
    if (!tx) return;

    let extraNote = '';
    if (tx.linkedEntityType === 'emi') {
      extraNote = ' This will also reverse the linked EMI installment and restore its remaining tenure.';
    } else if (tx.linkedEntityType === 'debt') {
      extraNote = ' This will also restore the paid amount back to the linked debt balance.';
    } else if (tx.linkedEntityType === 'goal') {
      extraNote = ' This will also deduct the contribution from the linked savings goal.';
    }

    setConfirmState({
      title: 'Delete Transaction',
      message: `Delete "${tx.description || tx.category}" (${formatCurrency(tx.amount, currency)})?${extraNote}`,
      confirmLabel: 'Delete',
      danger: true,
      onConfirm: () => executeDeleteTransaction(tx),
    });
  };

  // --- EMI CRUD & Mark Paid ---
  const handleAddEmi = async (raw) => {
    const item = normalizeEmi(raw);
    setBusy(true);
    try {
      let saved = item;
      if (isSheetConnected) {
        const res = await remoteAddEmi(scriptUrl, item);
        saved = normalizeEmi(res.emi || item);
      }
      const next = [saved, ...emis];
      setEmis(next);
      saveLocalData(transactions, next, debts);
      showToast('EMI added.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateEmi = async (raw) => {
    const item = normalizeEmi(raw);
    setBusy(true);
    try {
      if (isSheetConnected) {
        await remoteUpdateEmi(scriptUrl, item);
      }
      const next = emis.map((e) => (e.id === item.id ? item : e));
      setEmis(next);
      saveLocalData(transactions, next, debts);
      showToast('EMI updated.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const executeDeleteEmi = async (emi) => {
    setBusy(true);
    try {
      if (isSheetConnected) {
        await remoteDeleteEmi(scriptUrl, emi.id);
      }
      const next = emis.filter((e) => e.id !== emi.id);
      setEmis(next);
      saveLocalData(transactions, next, debts);
      setConfirmState(null);
      showToast('EMI deleted.', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const requestDeleteEmi = (id) => {
    const emi = emis.find((e) => e.id === id);
    if (!emi) return;
    setConfirmState({
      title: 'Delete EMI',
      message: `Delete "${emi.name}"? Existing transaction history will remain intact.`,
      confirmLabel: 'Delete EMI',
      danger: true,
      onConfirm: () => executeDeleteEmi(emi),
    });
  };

  const handleMarkEmiPaid = async (id, options) => {
    const target = emis.find((e) => e.id === id);
    if (!target || target.remainingTenure <= 0) return;

    const paymentDate = options.paymentDate || todayISO();
    const paymentMonth = String(paymentDate).slice(0, 7);
    const isAdvance = Boolean(options.isAdvance);

    if (!isAdvance && target.lastPaidMonth === paymentMonth) {
      showToast(
        `${target.name} is already paid for this month. Use Advance Pay for an extra installment.`,
        'info'
      );
      return;
    }

    setBusy(true);
    try {
      let updatedEmi;
      let newTx;

      if (isSheetConnected) {
        const res = await remotePayEmiMonth(scriptUrl, id, {
          ...options,
          paymentDate,
          isAdvance,
        });
        updatedEmi = normalizeEmi(res.emi);
        newTx = normalizeTransaction(res.transaction);
      } else {
        const previousLastPaidMonth = target.lastPaidMonth || '';
        updatedEmi = normalizeEmi({
          ...target,
          remainingTenure: Math.max(0, target.remainingTenure - 1),
          paidTenure: (target.paidTenure || 0) + 1,
          lastPaidMonth: isAdvance ? previousLastPaidMonth || paymentMonth : paymentMonth,
        });
        newTx = normalizeTransaction({
          date: paymentDate,
          type: 'Expense',
          category: 'EMI Payment',
          description: `${isAdvance ? 'EMI Advance: ' : 'EMI: '}${updatedEmi.name}${
            updatedEmi.lender ? ` (${updatedEmi.lender})` : ''
          }`,
          amount: updatedEmi.monthlyEmi,
          paymentMode: options.paymentMode || 'Bank Transfer',
          linkedEntityType: 'emi',
          linkedEntityId: updatedEmi.id,
          linkedMeta: { previousLastPaidMonth, isAdvance },
        });
      }

      const nextEmis = emis.map((e) => (e.id === id ? updatedEmi : e));
      const nextTx = [newTx, ...transactions];
      setEmis(nextEmis);
      setTransactions(nextTx);
      saveLocalData(nextTx, nextEmis, debts);
      setConfirmState(null);
      showToast(
        `${isAdvance ? 'Advance installment recorded' : 'Paid 1 month'} for ${updatedEmi.name}. ${
          updatedEmi.remainingTenure
        } ${updatedEmi.remainingTenure === 1 ? 'month' : 'months'} left.`,
        'success'
      );
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const requestAdvancePayEmi = (emi) => {
    setConfirmState({
      title: 'Confirm Advance EMI Payment',
      message: `${emi.name} is already paid for this month. Record an additional advance installment of ${formatCurrency(
        emi.monthlyEmi,
        currency
      )}?`,
      confirmLabel: 'Record Advance Payment',
      danger: false,
      onConfirm: () =>
        handleMarkEmiPaid(emi.id, {
          paymentDate: todayISO(),
          paymentMode: 'Bank Transfer',
          isAdvance: true,
        }),
    });
  };

  const handlePrepayEmi = async (id, { amount, newRemainingTenure, paymentDate, paymentMode }) => {
    const target = emis.find((e) => e.id === id);
    if (!target || target.remainingTenure <= 0) return;
    const prepayAmt = Math.max(0, Number(amount) || 0);
    if (prepayAmt <= 0) return;

    setBusy(true);
    try {
      const nextRem = Math.min(target.remainingTenure, Math.max(0, parseInt(newRemainingTenure, 10) || 0));
      const monthsReduced = Math.max(0, target.remainingTenure - nextRem);
      const updatedEmi = normalizeEmi({
        ...target,
        remainingTenure: nextRem,
        paidTenure: (target.paidTenure || 0) + monthsReduced,
      });
      const newTx = normalizeTransaction({
        date: paymentDate || todayISO(),
        type: 'Expense',
        category: 'EMI Payment',
        description: `EMI Prepayment: ${updatedEmi.name}${
          updatedEmi.lender ? ` (${updatedEmi.lender})` : ''
        }`,
        amount: prepayAmt,
        paymentMode: paymentMode || 'Bank Transfer',
        linkedEntityType: 'emi',
        linkedEntityId: updatedEmi.id,
        linkedMeta: { previousLastPaidMonth: target.lastPaidMonth || '', isAdvance: true },
      });

      if (isSheetConnected) {
        await remoteUpdateEmi(scriptUrl, updatedEmi);
        await remoteAddTransaction(scriptUrl, newTx);
      }

      const nextEmis = emis.map((e) => (e.id === id ? updatedEmi : e));
      const nextTx = [newTx, ...transactions];
      setEmis(nextEmis);
      setTransactions(nextTx);
      saveLocalData(nextTx, nextEmis, debts, budgets, goals, bills);
      showToast(
        `Recorded ${formatCurrency(prepayAmt, currency)} prepayment for ${updatedEmi.name}.`,
        'success'
      );
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  // --- Debt CRUD & Log Payment ---
  const handleAddDebt = async (raw) => {
    const item = normalizeDebt(raw);
    setBusy(true);
    try {
      let saved = item;
      if (isSheetConnected) {
        const res = await remoteAddDebt(scriptUrl, item);
        saved = normalizeDebt(res.debt || item);
      }
      const next = [saved, ...debts];
      setDebts(next);
      saveLocalData(transactions, emis, next);
      showToast('Debt added.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateDebt = async (raw) => {
    const item = normalizeDebt(raw);
    setBusy(true);
    try {
      if (isSheetConnected) {
        await remoteUpdateDebt(scriptUrl, item);
      }
      const next = debts.map((d) => (d.id === item.id ? item : d));
      setDebts(next);
      saveLocalData(transactions, emis, next);
      showToast('Debt updated.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const executeDeleteDebt = async (debt) => {
    setBusy(true);
    try {
      if (isSheetConnected) {
        await remoteDeleteDebt(scriptUrl, debt.id);
      }
      const next = debts.filter((d) => d.id !== debt.id);
      setDebts(next);
      saveLocalData(transactions, emis, next);
      setConfirmState(null);
      showToast('Debt deleted.', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const requestDeleteDebt = (id) => {
    const debt = debts.find((d) => d.id === id);
    if (!debt) return;
    setConfirmState({
      title: 'Delete Debt',
      message: `Delete "${debt.name}"? Existing transaction history will remain intact.`,
      confirmLabel: 'Delete Debt',
      danger: true,
      onConfirm: () => executeDeleteDebt(debt),
    });
  };

  const handleLogDebtPayment = async (id, options) => {
    const target = debts.find((d) => d.id === id);
    if (!target || target.outstandingBalance <= 0) return;

    setBusy(true);
    try {
      let updatedDebt;
      let newTx;

      if (isSheetConnected) {
        const res = await remoteLogDebtPayment(scriptUrl, id, options);
        updatedDebt = normalizeDebt(res.debt);
        newTx = normalizeTransaction(res.transaction);
      } else {
        const payAmount = Math.min(
          target.outstandingBalance,
          Math.max(0, Number(options.amount) || 0)
        );
        updatedDebt = normalizeDebt({
          ...target,
          outstandingBalance: Math.max(0, target.outstandingBalance - payAmount),
        });
        newTx = normalizeTransaction({
          date: options.paymentDate,
          type: 'Expense',
          category: 'Debt Payment',
          description: `Debt Payment: ${updatedDebt.name}${
            updatedDebt.lender ? ` (${updatedDebt.lender})` : ''
          }`,
          amount: payAmount,
          paymentMode: options.paymentMode || 'Bank Transfer',
          linkedEntityType: 'debt',
          linkedEntityId: updatedDebt.id,
          linkedMeta: { amount: payAmount },
        });
      }

      const nextDebts = debts.map((d) => (d.id === id ? updatedDebt : d));
      const nextTx = [newTx, ...transactions];
      setDebts(nextDebts);
      setTransactions(nextTx);
      saveLocalData(nextTx, emis, nextDebts);
      showToast(`Logged payment for ${updatedDebt.name}.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  // --- Budget CRUD ---
  const handleAddBudget = async (raw) => {
    const item = normalizeBudget(raw);
    setBusy(true);
    try {
      let saved = item;
      if (isSheetConnected) {
        const res = await remoteAddBudget(scriptUrl, item);
        saved = normalizeBudget(res.budget || item);
      }
      const next = [...budgets, saved];
      setBudgets(next);
      saveLocalData(transactions, emis, debts, next);
      showToast(`Budget set for ${saved.category}.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateBudget = async (raw) => {
    const existing = budgets.find((b) => b.id === raw.id);
    const item = normalizeBudget({
      ...existing,
      ...raw,
      createdAt: existing?.createdAt || raw.createdAt,
    });
    setBusy(true);
    try {
      if (isSheetConnected) {
        await remoteUpdateBudget(scriptUrl, item);
      }
      const next = budgets.map((b) => (b.id === item.id ? item : b));
      setBudgets(next);
      saveLocalData(transactions, emis, debts, next);
      showToast(`Budget updated for ${item.category}.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const executeDeleteBudget = async (budget) => {
    setBusy(true);
    try {
      if (isSheetConnected) {
        await remoteDeleteBudget(scriptUrl, budget.id);
      }
      const next = budgets.filter((b) => b.id !== budget.id);
      setBudgets(next);
      saveLocalData(transactions, emis, debts, next);
      setConfirmState(null);
      showToast(`Budget removed for ${budget.category}.`, 'info');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const requestDeleteBudget = (id) => {
    const budget = budgets.find((b) => b.id === id);
    if (!budget) return;
    setConfirmState({
      title: 'Delete Category Budget',
      message: `Remove monthly budget for "${budget.category}"? Existing transactions will remain intact.`,
      confirmLabel: 'Delete Budget',
      danger: true,
      onConfirm: () => executeDeleteBudget(budget),
    });
  };

  // --- Savings Goals CRUD ---
  const handleAddGoal = async (raw) => {
    const item = normalizeGoal(raw);
    setBusy(true);
    try {
      let saved = item;
      if (isSheetConnected) {
        const res = await remoteAddGoal(scriptUrl, item);
        saved = normalizeGoal(res.goal || item);
      }
      const next = [...goals, saved];
      setGoals(next);
      saveLocalData(transactions, emis, debts, budgets, next);
      showToast(`Goal "${saved.name}" created.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateGoal = async (raw) => {
    const existing = goals.find((g) => g.id === raw.id);
    const item = normalizeGoal({
      ...existing,
      ...raw,
      createdAt: existing?.createdAt || raw.createdAt,
    });
    setBusy(true);
    try {
      if (isSheetConnected) {
        await remoteUpdateGoal(scriptUrl, item);
      }
      const next = goals.map((g) => (g.id === item.id ? item : g));
      setGoals(next);
      saveLocalData(transactions, emis, debts, budgets, next);
      showToast(`Goal "${item.name}" updated.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const executeDeleteGoal = async (goal) => {
    setBusy(true);
    try {
      if (isSheetConnected) {
        await remoteDeleteGoal(scriptUrl, goal.id);
      }
      const next = goals.filter((g) => g.id !== goal.id);
      setGoals(next);
      saveLocalData(transactions, emis, debts, budgets, next);
      setConfirmState(null);
      showToast(`Goal "${goal.name}" deleted.`, 'info');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const requestDeleteGoal = (id) => {
    const goal = goals.find((g) => g.id === id);
    if (!goal) return;
    setConfirmState({
      title: 'Delete Savings Goal',
      message: `Delete "${goal.name}"? Existing transaction history will remain intact.`,
      confirmLabel: 'Delete Goal',
      danger: true,
      onConfirm: () => executeDeleteGoal(goal),
    });
  };

  const handleContributeGoal = async (id, options) => {
    const target = goals.find((g) => g.id === id);
    if (!target) return;
    const isWithdraw = options.actionType === 'Withdrawn';
    const rawAmount = Math.max(0, Number(options.amount) || 0);
    const amount = isWithdraw ? Math.min(target.savedAmount, rawAmount) : rawAmount;
    if (amount <= 0) return;

    setBusy(true);
    try {
      let updatedGoal;
      let newTx = null;
      const entry = {
        id: crypto.randomUUID(),
        date: options.paymentDate || todayISO(),
        amount,
        type: isWithdraw ? 'Withdrawn' : 'Contributed',
        paymentMode: options.paymentMode || 'Bank Transfer',
      };

      if (isSheetConnected && !isWithdraw) {
        const res = await remoteContributeGoal(scriptUrl, id, options);
        updatedGoal = normalizeGoal({
          ...res.goal,
          contributions: [entry, ...(target.contributions || [])],
        });
        if (res.transaction) newTx = normalizeTransaction(res.transaction);
      } else {
        updatedGoal = normalizeGoal({
          ...target,
          savedAmount: isWithdraw
            ? Math.max(0, target.savedAmount - amount)
            : target.savedAmount + amount,
          contributions: [entry, ...(target.contributions || [])],
        });
        if (isSheetConnected && isWithdraw) {
          await remoteUpdateGoal(scriptUrl, updatedGoal);
        }
        if (options.logExpense && !isWithdraw) {
          newTx = normalizeTransaction({
            date: entry.date,
            type: 'Expense',
            category: 'Other',
            description: `Goal Contribution: ${updatedGoal.name}`,
            amount,
            paymentMode: entry.paymentMode,
            linkedEntityType: 'goal',
            linkedEntityId: updatedGoal.id,
            linkedMeta: { amount },
          });
        }
      }

      const nextGoals = goals.map((g) => (g.id === id ? updatedGoal : g));
      const nextTx = newTx ? [newTx, ...transactions] : transactions;
      setGoals(nextGoals);
      setTransactions(nextTx);
      saveLocalData(nextTx, emis, debts, budgets, nextGoals);
      showToast(
        isWithdraw
          ? `Withdrew ${formatCurrency(amount, currency)} from ${updatedGoal.name}.`
          : `Added ${formatCurrency(amount, currency)} toward ${updatedGoal.name}.`,
        'success'
      );
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  // --- Bills & Subscriptions CRUD ---
  const handleAddBill = async (raw) => {
    const item = normalizeBill(raw);
    setBusy(true);
    try {
      let saved = item;
      if (isSheetConnected) {
        const res = await remoteAddBill(scriptUrl, item);
        saved = normalizeBill(res.bill || item);
      }
      const next = [...bills, saved];
      setBills(next);
      saveLocalData(transactions, emis, debts, budgets, goals, next);
      showToast(`Added "${saved.name}".`, 'success');
      return saved;
    } catch (err) {
      showToast(err.message, 'error');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateBill = async (raw) => {
    const existing = bills.find((b) => b.id === raw.id);
    const item = normalizeBill({
      ...existing,
      ...raw,
      createdAt: existing?.createdAt || raw.createdAt,
    });
    setBusy(true);
    try {
      if (isSheetConnected) {
        await remoteUpdateBill(scriptUrl, item);
      }
      const next = bills.map((b) => (b.id === item.id ? item : b));
      setBills(next);
      saveLocalData(transactions, emis, debts, budgets, goals, next);
      showToast(`Updated "${item.name}".`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const executeDeleteBill = async (bill) => {
    setBusy(true);
    try {
      if (isSheetConnected) {
        await remoteDeleteBill(scriptUrl, bill.id);
      }
      const next = bills.filter((b) => b.id !== bill.id);
      setBills(next);
      saveLocalData(transactions, emis, debts, budgets, goals, next);
      setConfirmState(null);
      showToast(`Deleted "${bill.name}".`, 'info');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const requestDeleteBill = (id) => {
    const bill = bills.find((b) => b.id === id);
    if (!bill) return;
    setConfirmState({
      title: 'Delete Bill / Subscription',
      message: `Delete "${bill.name}"? Existing transaction history will remain intact.`,
      confirmLabel: 'Delete',
      danger: true,
      onConfirm: () => executeDeleteBill(bill),
    });
  };

  const handlePayBill = async (id) => {
    const target = bills.find((b) => b.id === id);
    if (!target || target.ended) return;

    setBusy(true);
    try {
      const previousNextDueDate = target.nextDueDate;
      const updatedBill = normalizeBill({
        ...target,
        paidCount: (target.paidCount || 0) + 1,
        nextDueDate: advanceBillDate(target.nextDueDate || todayISO(), target.billingCycle),
      });
      const txCategory =
        target.category === 'Rent'
          ? 'Rent & Housing'
          : target.category === 'Subscription'
          ? 'Entertainment'
          : 'Bills & Utilities';
      const newTx = normalizeTransaction({
        date: todayISO(),
        type: 'Expense',
        category: txCategory,
        description: `${target.category}: ${target.name}`,
        amount: target.amount,
        paymentMode: target.paymentMode || 'UPI',
        linkedEntityType: 'bill',
        linkedEntityId: updatedBill.id,
        linkedMeta: { previousNextDueDate },
      });

      if (isSheetConnected) {
        await remoteUpdateBill(scriptUrl, updatedBill);
        await remoteAddTransaction(scriptUrl, newTx);
      }

      const nextBills = bills.map((b) => (b.id === id ? updatedBill : b));
      const nextTx = [newTx, ...transactions];
      setBills(nextBills);
      setTransactions(nextTx);
      saveLocalData(nextTx, emis, debts, budgets, goals, nextBills);
      showToast(`Marked "${updatedBill.name}" paid & logged expense.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  // --- Reset All ---
  const executeResetAll = async () => {
    setBusy(true);
    try {
      if (isSheetConnected) {
        await remoteSyncAll(scriptUrl, [], [], [], [], [], []);
      }
      resetLocalData();
      setTransactions([]);
      setEmis([]);
      setDebts([]);
      setBudgets([]);
      setGoals([]);
      setBills([]);
      setConfirmState(null);
      showToast('All data has been reset.', 'success');
    } catch (err) {
      showToast(`Reset failed: ${err.message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const requestResetAll = () => {
    setConfirmState({
      title: 'Reset All Data',
      message: isSheetConnected
        ? 'This will permanently clear all transactions, EMIs, debts, budgets, goals, and bills from both local storage and your connected Google Sheet.'
        : 'This will permanently clear all stored transactions, EMIs, debts, budgets, goals, and bills.',
      confirmLabel: 'Yes, Reset All',
      danger: true,
      onConfirm: executeResetAll,
    });
  };

  const activeEmiCount = emis.filter((e) => e.remainingTenure > 0).length;
  const activeDebtCount = debts.filter((d) => d.outstandingBalance > 0).length;
  const activeGoalCount = goals.filter((g) => g.savedAmount < g.targetAmount).length;
  const activeBillCount = bills.filter((b) => !b.ended).length;

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'budgets', label: 'Budgets', icon: PieChart, count: budgets.length },
    { id: 'goals', label: 'Savings Goals', icon: Target, count: activeGoalCount },
    { id: 'bills', label: 'Bills & Subscriptions', icon: CalendarDays, count: activeBillCount },
    { id: 'simulator', label: 'Financial Simulator', icon: SlidersHorizontal },
    { id: 'emis', label: 'EMI Tracker', icon: CreditCard, count: activeEmiCount },
    { id: 'debts', label: 'Debt Manager', icon: Landmark, count: activeDebtCount },
    {
      id: 'transactions',
      label: 'Income & Expenses',
      icon: ArrowLeftRight,
      count: transactions.length,
    },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const activeTitle =
    activeTab === 'dashboard'
      ? 'Overview'
      : navItems.find((item) => item.id === activeTab)?.label || 'Overview';

  const handleSelectNav = (id) => {
    setActiveTab(id);
    setSidebarOpen(false);
  };

  const handleOpenAddTransactionFromDashboard = () => {
    setAutoOpenAddTx(true);
    setActiveTab('transactions');
  };

  const handleExportReport = () => {
    if (transactions.length === 0) {
      showToast('No transactions to export yet.', 'info');
      return;
    }
    const csv = exportTransactionsToCsv(transactions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `expmanager-report-${todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported CSV report.', 'success');
  };

  const isAllEmpty =
    transactions.length === 0 &&
    emis.length === 0 &&
    debts.length === 0 &&
    budgets.length === 0 &&
    goals.length === 0 &&
    bills.length === 0;

  return (
    <>
      <div className="app-layout">
        {sidebarOpen && (
          <div
            className="sidebar-backdrop"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`} aria-label="Sidebar navigation">
          <div className="sidebar-header">
            <div className="brand">
              <div className="brand-mark">₹</div>
              <div>
                <h1>ExpManager</h1>
                <p className="muted">Google Sheets</p>
              </div>
            </div>
            <button
              type="button"
              className="btn-icon mobile-only"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close sidebar"
            >
              <X size={18} />
            </button>
          </div>

          <nav className="sidebar-nav">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`sidebar-link ${activeTab === item.id ? 'active' : ''}`}
                  onClick={() => handleSelectNav(item.id)}
                >
                  <Icon size={18} />
                  <span className="sidebar-link-label">{item.label}</span>
                  {typeof item.count === 'number' && (
                    <span className="tab-count">{item.count}</span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="sidebar-footer">
            <button
              type="button"
              className="btn-secondary sidebar-export-btn"
              onClick={handleExportReport}
            >
              <Download size={15} />
              Export Report
            </button>
            <div className="sidebar-status">
              {isSheetConnected ? (
                <Cloud size={15} className="text-emerald" />
              ) : (
                <CloudOff size={15} className="muted" />
              )}
              <span>{isSheetConnected ? sheetName || 'Sheet Connected' : 'Local Storage Mode'}</span>
            </div>
          </div>
        </aside>

        <div className="app-shell">
          <header className="topbar">
            <div className="topbar-inner">
              <div className="topbar-left">
                <button
                  type="button"
                  className="btn-icon mobile-only"
                  onClick={() => setSidebarOpen(true)}
                  aria-label="Open menu"
                >
                  <Menu size={20} />
                </button>
                <div>
                  <h2 className="page-title">{activeTitle}</h2>
                  {activeTab === 'dashboard' && (
                    <p className="muted" style={{ fontSize: '0.8rem' }}>
                      Here&apos;s your financial summary.
                    </p>
                  )}
                </div>
              </div>

              {activeTab === 'dashboard' && (
                <div className="topbar-actions">
                  <MonthPicker
                    value={selectedMonth}
                    onChange={setSelectedMonth}
                    ariaLabel="Filter dashboard by month"
                  />
                </div>
              )}
            </div>
          </header>

          <main className="main-content">
            {activeTab === 'dashboard' && (
              <DashboardView
                transactions={transactions}
                emis={emis}
                debts={debts}
                currency={currency}
                busy={busy}
                selectedMonth={selectedMonth}
                onClearMonthFilter={() => setSelectedMonth('')}
                onNavigate={handleSelectNav}
                onOpenAddTransaction={handleOpenAddTransactionFromDashboard}
                onMarkEmiPaid={handleMarkEmiPaid}
              />
            )}

            {activeTab === 'budgets' && (
              <BudgetsView
                budgets={budgets}
                transactions={transactions}
                currency={currency}
                busy={busy}
                onAddBudget={handleAddBudget}
                onUpdateBudget={handleUpdateBudget}
                onDeleteBudget={requestDeleteBudget}
              />
            )}

            {activeTab === 'goals' && (
              <SavingsGoalsView
                goals={goals}
                currency={currency}
                busy={busy}
                onAddGoal={handleAddGoal}
                onUpdateGoal={handleUpdateGoal}
                onDeleteGoal={requestDeleteGoal}
                onContributeGoal={handleContributeGoal}
              />
            )}

            {activeTab === 'bills' && (
              <BillsView
                bills={bills}
                currency={currency}
                busy={busy}
                onAddBill={handleAddBill}
                onUpdateBill={handleUpdateBill}
                onDeleteBill={requestDeleteBill}
                onPayBill={handlePayBill}
              />
            )}

            {activeTab === 'simulator' && (
              <FinancialSimulatorView
                transactions={transactions}
                emis={emis}
                debts={debts}
                bills={bills}
                goals={goals}
                currency={currency}
                onNotify={showToast}
              />
            )}

            {activeTab === 'emis' && (
              <EmiView
                emis={emis}
                transactions={transactions}
                currency={currency}
                busy={busy}
                onAddEmi={handleAddEmi}
                onUpdateEmi={handleUpdateEmi}
                onDeleteEmi={requestDeleteEmi}
                onMarkEmiPaid={handleMarkEmiPaid}
                onRequestAdvancePay={requestAdvancePayEmi}
                onPrepayEmi={handlePrepayEmi}
              />
            )}

            {activeTab === 'debts' && (
              <DebtManagerView
                debts={debts}
                currency={currency}
                busy={busy}
                onAddDebt={handleAddDebt}
                onUpdateDebt={handleUpdateDebt}
                onDeleteDebt={requestDeleteDebt}
                onLogDebtPayment={handleLogDebtPayment}
              />
            )}

            {activeTab === 'transactions' && (
              <TransactionsView
                transactions={transactions}
                currency={currency}
                busy={busy}
                autoOpenAdd={autoOpenAddTx}
                onAutoOpenHandled={() => setAutoOpenAddTx(false)}
                onAddTransaction={handleAddTransaction}
                onUpdateTransaction={handleUpdateTransaction}
                onDeleteTransaction={requestDeleteTransaction}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                theme={theme}
                onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                currency={currency}
                onChangeCurrency={handleCurrencyChange}
                scriptUrl={scriptUrl}
                apiToken={apiToken}
                sheetName={sheetName}
                onConnectSheet={handleConnectSheet}
                onDisconnectSheet={handleDisconnectSheet}
                onRefreshSheet={() => loadFromSheet(scriptUrl, apiToken, true)}
                onSyncLocalToSheet={handleSyncLocalToSheet}
                onRequestReset={requestResetAll}
                isAllEmpty={isAllEmpty}
                busy={busy}
              />
            )}
          </main>
        </div>
      </div>

      <ConfirmModal
        isOpen={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        danger={Boolean(confirmState?.danger)}
        busy={busy}
        onConfirm={() => confirmState?.onConfirm?.()}
        onCancel={() => setConfirmState(null)}
      />

      <Toaster toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
