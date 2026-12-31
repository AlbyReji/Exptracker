import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Cloud,
  CloudOff,
  CreditCard,
  Download,
  Landmark,
  LayoutDashboard,
  Menu,
  Settings,
  X,
} from 'lucide-react';
import ConfirmModal from './components/ConfirmModal';
import DashboardView from './components/DashboardView';
import DebtManagerView from './components/DebtManagerView';
import EmiView from './components/EmiView';
import MonthPicker from './components/MonthPicker';
import SettingsView from './components/SettingsView';
import Toaster from './components/Toaster';
import TransactionsView from './components/TransactionsView';
import {
  fetchSheetData,
  getSavedCurrency,
  getSavedScriptUrl,
  loadLocalData,
  remoteAddDebt,
  remoteAddEmi,
  remoteAddTransaction,
  remoteDeleteDebt,
  remoteDeleteEmi,
  remoteDeleteTransaction,
  remoteLogDebtPayment,
  remotePayEmiMonth,
  remoteSyncAll,
  remoteUpdateDebt,
  remoteUpdateEmi,
  remoteUpdateTransaction,
  resetLocalData,
  saveCurrency,
  saveLocalData,
  saveScriptUrl,
  testSheetConnection,
} from './services/sheetsApi';
import {
  normalizeDebt,
  normalizeEmi,
  normalizeTransaction,
  exportTransactionsToCsv,
  todayISO,
} from './utils/format';

export default function App() {
  const [transactions, setTransactions] = useState([]);
  const [emis, setEmis] = useState([]);
  const [debts, setDebts] = useState([]);

  const [scriptUrl, setScriptUrl] = useState(() => getSavedScriptUrl());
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
  const [busy, setBusy] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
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
    async (url, notify = false) => {
      setBusy(true);
      try {
        const data = await fetchSheetData(url);
        setTransactions(data.transactions);
        setEmis(data.emis);
        setDebts(data.debts);
        setSheetName(data.sheetName);
        saveLocalData(data.transactions, data.emis, data.debts);
        if (notify) {
          showToast(`Synced from ${data.sheetName || 'Google Sheet'}.`, 'success');
        }
      } catch (err) {
        const local = loadLocalData();
        setTransactions(local.transactions);
        setEmis(local.emis);
        setDebts(local.debts);
        showToast(`Sheet sync failed: ${err.message}. Showing cached data.`, 'error');
      } finally {
        setBusy(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (scriptUrl) {
      loadFromSheet(scriptUrl);
    } else {
      const local = loadLocalData();
      setTransactions(local.transactions);
      setEmis(local.emis);
      setDebts(local.debts);
    }
  }, [scriptUrl, loadFromSheet]);

  const handleCurrencyChange = (code) => {
    setCurrency(code);
    saveCurrency(code);
  };

  // --- Google Sheet Connection ---
  const handleConnectSheet = async (url) => {
    setBusy(true);
    try {
      const info = await testSheetConnection(url);
      saveScriptUrl(url);
      setScriptUrl(url);
      setSheetName(info.sheetName || 'Google Sheet');
      const data = await fetchSheetData(url);
      setTransactions(data.transactions);
      setEmis(data.emis);
      setDebts(data.debts);
      saveLocalData(data.transactions, data.emis, data.debts);
      showToast(`Connected to ${info.sheetName || 'Google Sheet'}`, 'success');
      return info.sheetName || 'Google Sheet';
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnectSheet = () => {
    saveScriptUrl('');
    setScriptUrl('');
    setSheetName('');
    showToast('Disconnected from Google Sheet. Using local storage.', 'info');
  };

  const handleSyncLocalToSheet = async () => {
    if (!scriptUrl) return;
    setBusy(true);
    try {
      await remoteSyncAll(scriptUrl, transactions, emis, debts);
      showToast('Pushed local data to Google Sheet.', 'success');
    } finally {
      setBusy(false);
    }
  };

  // --- Transactions CRUD ---
  const handleAddTransaction = async (raw) => {
    const item = normalizeTransaction(raw);
    setBusy(true);
    try {
      let saved = item;
      if (scriptUrl) {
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
    const item = normalizeTransaction(raw);
    setBusy(true);
    try {
      if (scriptUrl) {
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

  const handleDeleteTransaction = async (id) => {
    setBusy(true);
    try {
      if (scriptUrl) {
        await remoteDeleteTransaction(scriptUrl, id);
      }
      const next = transactions.filter((t) => t.id !== id);
      setTransactions(next);
      saveLocalData(next, emis, debts);
      showToast('Transaction deleted.', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  // --- EMI CRUD & Mark Paid ---
  const handleAddEmi = async (raw) => {
    const item = normalizeEmi(raw);
    setBusy(true);
    try {
      let saved = item;
      if (scriptUrl) {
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
      if (scriptUrl) {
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

  const handleDeleteEmi = async (id) => {
    setBusy(true);
    try {
      if (scriptUrl) {
        await remoteDeleteEmi(scriptUrl, id);
      }
      const next = emis.filter((e) => e.id !== id);
      setEmis(next);
      saveLocalData(transactions, next, debts);
      showToast('EMI deleted.', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkEmiPaid = async (id, options) => {
    const target = emis.find((e) => e.id === id);
    if (!target || target.remainingTenure <= 0) return;

    setBusy(true);
    try {
      let updatedEmi;
      let newTx;

      if (scriptUrl) {
        const res = await remotePayEmiMonth(scriptUrl, id, options);
        updatedEmi = normalizeEmi(res.emi);
        newTx = normalizeTransaction(res.transaction);
      } else {
        updatedEmi = normalizeEmi({
          ...target,
          remainingTenure: Math.max(0, target.remainingTenure - 1),
          paidTenure: (target.paidTenure || 0) + 1,
          lastPaidMonth: String(options.paymentDate || '').slice(0, 7),
        });
        newTx = normalizeTransaction({
          date: options.paymentDate,
          type: 'Expense',
          category: 'EMI Payment',
          description: `EMI: ${updatedEmi.name}${updatedEmi.lender ? ` (${updatedEmi.lender})` : ''}`,
          amount: updatedEmi.monthlyEmi,
          paymentMode: options.paymentMode || 'Bank Transfer',
        });
      }

      const nextEmis = emis.map((e) => (e.id === id ? updatedEmi : e));
      const nextTx = [newTx, ...transactions];
      setEmis(nextEmis);
      setTransactions(nextTx);
      saveLocalData(nextTx, nextEmis, debts);
      showToast(
        `Paid 1 month for ${updatedEmi.name}. ${updatedEmi.remainingTenure} months left.`,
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
      if (scriptUrl) {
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
      if (scriptUrl) {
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

  const handleDeleteDebt = async (id) => {
    setBusy(true);
    try {
      if (scriptUrl) {
        await remoteDeleteDebt(scriptUrl, id);
      }
      const next = debts.filter((d) => d.id !== id);
      setDebts(next);
      saveLocalData(transactions, emis, next);
      showToast('Debt deleted.', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLogDebtPayment = async (id, options) => {
    const target = debts.find((d) => d.id === id);
    if (!target || target.outstandingBalance <= 0) return;

    setBusy(true);
    try {
      let updatedDebt;
      let newTx;

      if (scriptUrl) {
        const res = await remoteLogDebtPayment(scriptUrl, id, options);
        updatedDebt = normalizeDebt(res.debt);
        newTx = normalizeTransaction(res.transaction);
      } else {
        const payAmount = Math.min(target.outstandingBalance, Math.max(0, Number(options.amount) || 0));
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

  // --- Reset All ---
  const handleResetAll = async () => {
    setBusy(true);
    try {
      if (scriptUrl) {
        await remoteSyncAll(scriptUrl, [], [], []);
      }
      resetLocalData();
      setTransactions([]);
      setEmis([]);
      setDebts([]);
      setResetConfirmOpen(false);
      showToast('All transactions, EMIs, and debts have been reset.', 'success');
    } catch (err) {
      showToast(`Reset failed: ${err.message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const activeEmiCount = emis.filter((e) => e.remainingTenure > 0).length;
  const activeDebtCount = debts.filter((d) => d.outstandingBalance > 0).length;

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'emis', label: 'EMI Tracker', icon: CreditCard, count: activeEmiCount },
    { id: 'debts', label: 'Debt Manager', icon: Landmark, count: activeDebtCount },
    { id: 'transactions', label: 'Income & Expenses', icon: ArrowLeftRight, count: transactions.length },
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

  const isAllEmpty = transactions.length === 0 && emis.length === 0 && debts.length === 0;

  return (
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
            {scriptUrl ? (
              <Cloud size={15} className="text-emerald" />
            ) : (
              <CloudOff size={15} className="muted" />
            )}
            <span>{scriptUrl ? sheetName || 'Sheet Connected' : 'Local Storage Mode'}</span>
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
              onNavigate={handleSelectNav}
              onMarkEmiPaid={handleMarkEmiPaid}
            />
          )}

          {activeTab === 'emis' && (
            <EmiView
              emis={emis}
              currency={currency}
              busy={busy}
              onAddEmi={handleAddEmi}
              onUpdateEmi={handleUpdateEmi}
              onDeleteEmi={handleDeleteEmi}
              onMarkEmiPaid={handleMarkEmiPaid}
            />
          )}

          {activeTab === 'debts' && (
            <DebtManagerView
              debts={debts}
              currency={currency}
              busy={busy}
              onAddDebt={handleAddDebt}
              onUpdateDebt={handleUpdateDebt}
              onDeleteDebt={handleDeleteDebt}
              onLogDebtPayment={handleLogDebtPayment}
            />
          )}

          {activeTab === 'transactions' && (
            <TransactionsView
              transactions={transactions}
              currency={currency}
              busy={busy}
              onAddTransaction={handleAddTransaction}
              onUpdateTransaction={handleUpdateTransaction}
              onDeleteTransaction={handleDeleteTransaction}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              theme={theme}
              onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              currency={currency}
              onChangeCurrency={handleCurrencyChange}
              scriptUrl={scriptUrl}
              sheetName={sheetName}
              onConnectSheet={handleConnectSheet}
              onDisconnectSheet={handleDisconnectSheet}
              onRefreshSheet={() => loadFromSheet(scriptUrl, true)}
              onSyncLocalToSheet={handleSyncLocalToSheet}
              onRequestReset={() => setResetConfirmOpen(true)}
              isAllEmpty={isAllEmpty}
              busy={busy}
            />
          )}
        </main>
      </div>

      <ConfirmModal
        isOpen={resetConfirmOpen}
        title="Reset All Data"
        message={
          scriptUrl
            ? 'This will permanently clear all transactions, EMIs, and debts from both local storage and your connected Google Sheet.'
            : 'This will permanently clear all stored transactions, EMIs, and debts.'
        }
        confirmLabel="Yes, Reset All"
        danger
        busy={busy}
        onConfirm={handleResetAll}
        onCancel={() => setResetConfirmOpen(false)}
      />

      <Toaster toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
