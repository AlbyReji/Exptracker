import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Copy,
  Download,
  Info,
  Pencil,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { BreakdownDoughnutChart } from './Charts';
import ConfirmModal from './ConfirmModal';
import Modal from './Modal';
import {
  CurrentVsSimulatedBarChart,
  DebtRepaymentProjectionChart,
  EmiRatioIndicator,
  SavingsProjectionLineChart,
} from './SimulatorCharts';
import { loadSavedScenarios, saveScenarios } from '../services/sheetsApi';
import { formatCurrency, todayISO } from '../utils/format';
import {
  SCENARIO_PRESETS,
  calculateLoanSimulation,
  deriveBaselineInputs,
  exportSimulationToCsv,
  generateSimulatorInsights,
  runFinancialSimulation,
} from '../utils/simulatorMath';

function SliderField({
  id,
  label,
  value,
  max,
  step = 500,
  min = 0,
  suffix = '',
  hint,
  onChange,
}) {
  const sliderMax = Math.max(max, Number(value) || 0, min + step);
  return (
    <div className="sim-field">
      <div className="sim-field-top">
        <label htmlFor={id} className="sim-field-label">
          {label}
        </label>
        <div className="sim-num-wrap">
          <input
            id={id}
            type="number"
            min={min}
            step={step === 1 ? 1 : 'any'}
            value={value}
            onChange={(e) => {
              const raw = e.target.value;
              onChange(raw === '' ? 0 : Math.max(min, Number(raw) || 0));
            }}
          />
          {suffix && <span className="field-suffix">{suffix}</span>}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={sliderMax}
        step={step}
        value={Math.min(sliderMax, Math.max(min, Number(value) || 0))}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={`${label} slider`}
        className="sim-slider"
      />
      {hint && <small className="field-hint">{hint}</small>}
    </div>
  );
}

export default function FinancialSimulatorView({
  transactions,
  emis,
  debts,
  bills,
  goals,
  currency,
  onNotify,
}) {
  const baselineInputs = useMemo(
    () => deriveBaselineInputs({ transactions, emis, debts, bills, goals }),
    [transactions, emis, debts, bills, goals]
  );

  const [inputs, setInputs] = useState(() => baselineInputs);
  const [activeScenarioName, setActiveScenarioName] = useState('Custom Simulation');
  const [editingScenarioId, setEditingScenarioId] = useState(null);
  const [scenarios, setScenarios] = useState(() => loadSavedScenarios());

  // Loan calculator state
  const [showLoanCalc, setShowLoanCalc] = useState(true);
  const [loanForm, setLoanForm] = useState({
    loanAmount: '500000',
    annualRate: '9.5',
    tenureValue: '36',
    tenureUnit: 'months',
    downPayment: '50000',
  });

  // Save Scenario Modal & Delete Confirm state
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [scenarioNameInput, setScenarioNameInput] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const baselineSim = useMemo(() => runFinancialSimulation(baselineInputs), [baselineInputs]);
  const sim = useMemo(() => runFinancialSimulation(inputs), [inputs]);
  const insights = useMemo(() => generateSimulatorInsights(sim, baselineSim), [sim, baselineSim]);

  const loanCalc = useMemo(
    () =>
      calculateLoanSimulation({
        loanAmount: Number(loanForm.loanAmount) || 0,
        annualRate: Number(loanForm.annualRate) || 0,
        tenureValue: Number(loanForm.tenureValue) || 1,
        tenureUnit: loanForm.tenureUnit,
        downPayment: Number(loanForm.downPayment) || 0,
      }),
    [loanForm]
  );

  const allocationEntries = useMemo(() => {
    const entries = [
      ['Fixed Expenses', sim.inputs.fixedExpenses],
      ['Variable & Planned', sim.inputs.variableExpenses + sim.inputs.additionalPlannedExpenses],
      ['EMIs & Debt', sim.totalMonthlyDebt],
      ['Monthly Savings', sim.monthlySavings],
    ].filter(([, val]) => val > 0);
    return {
      entries,
      total: entries.reduce((s, [, v]) => s + v, 0),
    };
  }, [sim]);

  const updateField = (field, val) => {
    setInputs((prev) => ({ ...prev, [field]: val }));
  };

  const handleResetToBaseline = () => {
    setInputs({ ...baselineInputs });
    setActiveScenarioName('Current Financial Situation');
    setEditingScenarioId(null);
    onNotify?.('Simulation inputs reset to your actual financial baseline.', 'info');
  };

  const handleApplyPreset = (preset) => {
    setInputs(preset.apply(baselineInputs));
    setActiveScenarioName(preset.label);
    setEditingScenarioId(null);
    onNotify?.(`Applied preset: ${preset.label}`, 'info');
  };

  const handleApplyLoanEmi = () => {
    if (loanCalc.monthlyEmi <= 0) return;
    setInputs((prev) => ({ ...prev, proposedNewEmi: loanCalc.monthlyEmi }));
    onNotify?.(
      `Applied calculated EMI (${formatCurrency(loanCalc.monthlyEmi, currency)}/mo) to simulation.`,
      'success'
    );
  };

  const openSaveModal = (asNew = false) => {
    if (asNew) {
      setEditingScenarioId(null);
      setScenarioNameInput(activeScenarioName === 'Custom Simulation' ? '' : activeScenarioName);
    } else {
      setScenarioNameInput(activeScenarioName);
    }
    setSaveModalOpen(true);
  };

  const handleSaveScenario = (e) => {
    e.preventDefault();
    const name = scenarioNameInput.trim();
    if (!name) return;

    let next;
    if (editingScenarioId) {
      next = scenarios.map((sc) =>
        sc.id === editingScenarioId
          ? { ...sc, name, inputs: { ...inputs }, updatedAt: new Date().toISOString() }
          : sc
      );
      onNotify?.(`Updated scenario "${name}".`, 'success');
    } else {
      const created = {
        id: crypto.randomUUID(),
        name,
        inputs: { ...inputs },
        createdAt: new Date().toISOString(),
      };
      next = [created, ...scenarios];
      setEditingScenarioId(created.id);
      onNotify?.(`Saved scenario "${name}".`, 'success');
    }
    setScenarios(next);
    saveScenarios(next);
    setActiveScenarioName(name);
    setSaveModalOpen(false);
  };

  const handleLoadScenario = (sc) => {
    setInputs({ ...sc.inputs });
    setActiveScenarioName(sc.name);
    setEditingScenarioId(sc.id);
    onNotify?.(`Loaded scenario "${sc.name}".`, 'info');
  };

  const handleDuplicateScenario = (sc) => {
    const copy = {
      id: crypto.randomUUID(),
      name: `${sc.name} (Copy)`,
      inputs: { ...sc.inputs },
      createdAt: new Date().toISOString(),
    };
    const next = [copy, ...scenarios];
    setScenarios(next);
    saveScenarios(next);
    onNotify?.(`Duplicated "${sc.name}".`, 'success');
  };

  const handleConfirmDeleteScenario = () => {
    if (!deleteTarget) return;
    const next = scenarios.filter((sc) => sc.id !== deleteTarget.id);
    setScenarios(next);
    saveScenarios(next);
    if (editingScenarioId === deleteTarget.id) {
      setEditingScenarioId(null);
    }
    setDeleteTarget(null);
    onNotify?.(`Deleted scenario "${deleteTarget.name}".`, 'info');
  };

  const handleExportCsv = () => {
    const csv = exportSimulationToCsv(activeScenarioName, sim);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `financial-simulation-${todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.('Exported simulation results to CSV.', 'success');
  };

  const renderDelta = (val, baseVal, invertGood = false) => {
    const diff = Number((val - baseVal).toFixed(2));
    if (Math.abs(diff) < 0.01) return <span className="muted">—</span>;
    const isGood = invertGood ? diff < 0 : diff > 0;
    return (
      <span className={isGood ? 'text-emerald strong' : 'text-danger strong'}>
        {diff > 0 ? '+' : '−'}
        {formatCurrency(Math.abs(diff), currency)}
      </span>
    );
  };

  return (
    <div className="view-stack">
      <div className="panel sim-sandbox-banner">
        <div className="debt-strategy-left">
          <SlidersHorizontal size={18} className="text-indigo" />
          <div>
            <div className="strong">
              Sandbox Planning Mode · <span className="text-indigo">{activeScenarioName}</span>
            </div>
            <div className="muted" style={{ fontSize: '0.8rem' }}>
              Auto-populated from your existing records (excluding EMI/Debt ledger duplicates).
              Changes here never alter your actual financial data.
            </div>
          </div>
        </div>
        <div className="toolbar-actions">
          <button type="button" className="btn-secondary btn-sm" onClick={handleResetToBaseline}>
            <RotateCcw size={14} />
            Reset
          </button>
          <button type="button" className="btn-secondary btn-sm" onClick={handleExportCsv}>
            <Download size={14} />
            Export CSV
          </button>
          <button type="button" className="btn-primary btn-sm" onClick={() => openSaveModal(false)}>
            <Save size={14} />
            {editingScenarioId ? 'Update Scenario' : 'Save Scenario'}
          </button>
        </div>
      </div>

      {/* Quick Scenario Presets */}
      <div className="sim-presets-bar" aria-label="Quick scenario presets">
        {SCENARIO_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`sim-preset-chip ${activeScenarioName === preset.label ? 'active' : ''}`}
            onClick={() => handleApplyPreset(preset)}
          >
            <Sparkles size={13} />
            {preset.label}
          </button>
        ))}
      </div>

      {/* Two-column main workspace */}
      <div className="sim-workspace-grid">
        {/* LEFT COLUMN: Inputs & Optional Loan Calculator */}
        <div className="view-stack">
          <section className="panel">
            <div className="panel-header" style={{ marginBottom: '0.85rem' }}>
              <div>
                <h3>Financial Inputs</h3>
                <p className="muted" style={{ fontSize: '0.8rem' }}>
                  Adjust fields or sliders to simulate cash flow in real time
                </p>
              </div>
            </div>

            <div className="sim-inputs-stack">
              <div className="form-section-title">INCOME</div>
              <SliderField
                id="sim-monthly-income"
                label="Monthly Income"
                value={inputs.monthlyIncome}
                max={Math.max(200000, baselineInputs.monthlyIncome * 2)}
                step={1000}
                onChange={(v) => updateField('monthlyIncome', v)}
              />
              <SliderField
                id="sim-additional-income"
                label="Additional Monthly Income"
                value={inputs.additionalIncome}
                max={100000}
                step={500}
                onChange={(v) => updateField('additionalIncome', v)}
              />

              <div className="form-section-title">EXPENSES (NON-DEBT)</div>
              <SliderField
                id="sim-fixed-expenses"
                label="Fixed Monthly Expenses"
                value={inputs.fixedExpenses}
                max={Math.max(100000, baselineInputs.fixedExpenses * 2)}
                step={500}
                hint="Rent, utilities, internet, insurance (excludes EMIs & debt)"
                onChange={(v) => updateField('fixedExpenses', v)}
              />
              <SliderField
                id="sim-variable-expenses"
                label="Variable Monthly Expenses"
                value={inputs.variableExpenses}
                max={Math.max(100000, baselineInputs.variableExpenses * 2)}
                step={500}
                onChange={(v) => updateField('variableExpenses', v)}
              />
              <SliderField
                id="sim-planned-expenses"
                label="Additional Planned Expenses"
                value={inputs.additionalPlannedExpenses}
                max={50000}
                step={500}
                onChange={(v) => updateField('additionalPlannedExpenses', v)}
              />

              <div className="form-section-title">EMI &amp; DEBT COMMITMENTS</div>
              <SliderField
                id="sim-existing-emis"
                label="Existing Monthly EMIs"
                value={inputs.existingEmis}
                max={Math.max(100000, baselineInputs.existingEmis * 2)}
                step={500}
                onChange={(v) => updateField('existingEmis', v)}
              />
              <SliderField
                id="sim-existing-debt"
                label="Existing Debt Repayments"
                value={inputs.existingDebtPayments}
                max={Math.max(50000, baselineInputs.existingDebtPayments * 2)}
                step={500}
                onChange={(v) => updateField('existingDebtPayments', v)}
              />
              <SliderField
                id="sim-proposed-emi"
                label="Proposed New EMI"
                value={inputs.proposedNewEmi}
                max={100000}
                step={500}
                onChange={(v) => updateField('proposedNewEmi', v)}
              />

              <div className="form-section-title">SAVINGS &amp; HORIZON</div>
              <SliderField
                id="sim-savings-target"
                label="Monthly Savings Target"
                value={inputs.monthlySavingsTarget}
                max={Math.max(100000, baselineInputs.monthlyIncome)}
                step={500}
                onChange={(v) => updateField('monthlySavingsTarget', v)}
              />
              <SliderField
                id="sim-available-savings"
                label="Available Savings"
                value={inputs.availableSavings}
                max={Math.max(1000000, baselineInputs.availableSavings * 2)}
                step={5000}
                onChange={(v) => updateField('availableSavings', v)}
              />
              <SliderField
                id="sim-duration"
                label="Simulation Duration"
                value={inputs.durationMonths}
                min={1}
                max={60}
                step={1}
                suffix="mo"
                onChange={(v) => updateField('durationMonths', Math.max(1, v))}
              />
            </div>
          </section>

          {/* Optional Loan Simulation Calculator */}
          <section className="panel">
            <div className="panel-header" style={{ marginBottom: showLoanCalc ? '0.85rem' : 0 }}>
              <div className="modal-title-group">
                <Calculator size={18} className="text-indigo" />
                <div>
                  <h3>Loan Simulator</h3>
                  <p className="muted" style={{ fontSize: '0.78rem' }}>
                    Calculate EMI and inject it into your scenario
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setShowLoanCalc((v) => !v)}
              >
                {showLoanCalc ? 'Hide' : 'Show'}
              </button>
            </div>

            {showLoanCalc && (
              <div className="view-stack">
                <div className="emi-grid-2">
                  <label className="sim-calc-label">
                    <span>Loan Amount</span>
                    <input
                      type="number"
                      min="0"
                      step="5000"
                      value={loanForm.loanAmount}
                      onChange={(e) => setLoanForm({ ...loanForm, loanAmount: e.target.value })}
                    />
                  </label>

                  <label className="sim-calc-label">
                    <span>Down Payment</span>
                    <input
                      type="number"
                      min="0"
                      step="5000"
                      value={loanForm.downPayment}
                      onChange={(e) => setLoanForm({ ...loanForm, downPayment: e.target.value })}
                    />
                  </label>

                  <label className="sim-calc-label">
                    <span>Annual Interest Rate (%)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={loanForm.annualRate}
                      onChange={(e) => setLoanForm({ ...loanForm, annualRate: e.target.value })}
                    />
                  </label>

                  <label className="sim-calc-label">
                    <span>Loan Tenure</span>
                    <div className="prepay-row">
                      <input
                        type="number"
                        min="1"
                        value={loanForm.tenureValue}
                        onChange={(e) => setLoanForm({ ...loanForm, tenureValue: e.target.value })}
                      />
                      <select
                        value={loanForm.tenureUnit}
                        onChange={(e) => setLoanForm({ ...loanForm, tenureUnit: e.target.value })}
                        aria-label="Loan tenure unit"
                      >
                        <option value="months">Months</option>
                        <option value="years">Years</option>
                      </select>
                    </div>
                  </label>
                </div>

                <div className="emi-metrics">
                  <div>
                    <span className="metric-label">Calculated EMI</span>
                    <span className="metric-value text-indigo">
                      {formatCurrency(loanCalc.monthlyEmi, currency)}/mo
                    </span>
                  </div>
                  <div>
                    <span className="metric-label">Total Interest</span>
                    <span className="metric-value text-amber">
                      {formatCurrency(loanCalc.totalInterest, currency)}
                    </span>
                  </div>
                  <div>
                    <span className="metric-label">Total Repayment</span>
                    <span className="metric-value">
                      {formatCurrency(loanCalc.totalRepayment, currency)}
                    </span>
                  </div>
                </div>

                <div className="funded-seg-bar" style={{ marginBottom: 0 }}>
                  <div
                    className="funded-seg-slice"
                    style={{
                      width: `${loanCalc.principalPct}%`,
                      backgroundColor: '#6366f1',
                      color: '#fff',
                    }}
                  >
                    Principal {loanCalc.principalPct}%
                  </div>
                  {loanCalc.interestPct > 0 && (
                    <div
                      className="funded-seg-slice"
                      style={{
                        width: `${loanCalc.interestPct}%`,
                        backgroundColor: '#f59e0b',
                        color: '#fff',
                      }}
                    >
                      Interest {loanCalc.interestPct}%
                    </div>
                  )}
                </div>

                <div className="emi-progress-meta" style={{ marginTop: 0 }}>
                  <span>Financed Principal: {formatCurrency(loanCalc.principal, currency)}</span>
                  <span>Est. Completion: {loanCalc.completionDate}</span>
                </div>

                <button
                  type="button"
                  className="btn-primary"
                  disabled={loanCalc.monthlyEmi <= 0}
                  onClick={handleApplyLoanEmi}
                >
                  <Calculator size={15} />
                  Include {formatCurrency(loanCalc.monthlyEmi, currency)}/mo EMI in Simulation
                </button>
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: 10 KPI Cards, Charts & Insights */}
        <div className="view-stack">
          <section className="sim-kpi-grid" aria-label="Simulation KPI results">
            <div className="kpi-card">
              <span className="kpi-label">Total Monthly Income</span>
              <div className="kpi-value text-emerald">
                {formatCurrency(sim.totalMonthlyIncome, currency)}
              </div>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Total Monthly Expenses</span>
              <div className="kpi-value">{formatCurrency(sim.totalMonthlyExpenses, currency)}</div>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Monthly Debt Commitments</span>
              <div className="kpi-value text-amber">
                {formatCurrency(sim.totalMonthlyDebt, currency)}
              </div>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Remaining Monthly Balance</span>
              <div
                className={`kpi-value ${
                  sim.remainingMonthlyBalance < 0
                    ? 'text-danger'
                    : sim.remainingMonthlyBalance > 0
                    ? 'text-emerald'
                    : ''
                }`}
              >
                {formatCurrency(sim.remainingMonthlyBalance, currency)}
              </div>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Monthly Savings</span>
              <div className="kpi-value text-indigo">
                {formatCurrency(sim.monthlySavings, currency)}
              </div>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Savings Rate</span>
              <div className="kpi-value">{sim.savingsRate}%</div>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">EMI-to-Income Ratio</span>
              <div
                className={`kpi-value ${
                  sim.emiToIncomeRatio > 45 ? 'text-danger' : sim.emiToIncomeRatio > 30 ? 'text-amber' : ''
                }`}
              >
                {sim.emiToIncomeRatio}%
              </div>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Debt-to-Income Ratio</span>
              <div className="kpi-value">{sim.debtToIncomeRatio}%</div>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">
                Projected Savings ({sim.inputs.durationMonths} mo)
              </span>
              <div
                className={`kpi-value ${sim.projectedEndSavings < 0 ? 'text-danger' : 'text-emerald'}`}
              >
                {formatCurrency(sim.projectedEndSavings, currency)}
              </div>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Savings Target Surplus / Shortfall</span>
              <div
                className={`kpi-value ${
                  sim.savingsTargetDelta < 0 ? 'text-danger' : 'text-emerald'
                }`}
              >
                {sim.savingsTargetDelta > 0 ? '+' : ''}
                {formatCurrency(sim.savingsTargetDelta, currency)}
              </div>
            </div>
          </section>

          <section className="panel">
            <EmiRatioIndicator
              emiRatio={sim.emiToIncomeRatio}
              debtRatio={sim.debtToIncomeRatio}
            />
          </section>

          <div className="sim-charts-grid">
            <section className="panel">
              <div className="panel-header" style={{ marginBottom: '0.6rem' }}>
                <h3>Monthly Income Allocation</h3>
              </div>
              <BreakdownDoughnutChart
                entries={allocationEntries.entries}
                total={allocationEntries.total}
                centerLabel="Allocated"
                currency={currency}
                emptyText="Enter income or expenses to view allocation."
              />
            </section>

            <section className="panel">
              <div className="panel-header" style={{ marginBottom: '0.6rem' }}>
                <div>
                  <h3>Current vs. Simulated Cash Flow</h3>
                  <p className="muted" style={{ fontSize: '0.76rem' }}>
                    Gray: Current · Indigo: Simulated
                  </p>
                </div>
              </div>
              <CurrentVsSimulatedBarChart
                baseline={baselineSim}
                simulated={sim}
                currency={currency}
              />
            </section>

            <section className="panel">
              <div className="panel-header" style={{ marginBottom: '0.6rem' }}>
                <div>
                  <h3>Monthly Savings Projection</h3>
                  <p className="muted" style={{ fontSize: '0.76rem' }}>
                    Solid: Projected · Dashed: Target pace
                  </p>
                </div>
              </div>
              <SavingsProjectionLineChart projection={sim.savingsProjection} currency={currency} />
            </section>

            <section className="panel">
              <div className="panel-header" style={{ marginBottom: '0.6rem' }}>
                <div>
                  <h3>Debt Repayment Projection</h3>
                  <p className="muted" style={{ fontSize: '0.76rem' }}>
                    Cumulative debt &amp; EMI commitment over {sim.inputs.durationMonths} mo
                  </p>
                </div>
              </div>
              <DebtRepaymentProjectionChart projection={sim.debtProjection} currency={currency} />
            </section>
          </div>

          {/* Rule-Based Financial Insights */}
          <section className="panel">
            <div className="panel-header" style={{ marginBottom: '0.75rem' }}>
              <div>
                <h3>Rule-Based Financial Insights</h3>
                <p className="muted" style={{ fontSize: '0.78rem' }}>
                  Deterministic estimates based on your inputs — not personalized financial advice.
                </p>
              </div>
            </div>
            <div className="sim-insights-list">
              {insights.map((ins) => (
                <div key={ins.id} className={`sim-insight-item sev-${ins.severity}`}>
                  <div className="sim-insight-head">
                    {ins.severity === 'danger' || ins.severity === 'warning' ? (
                      <AlertTriangle size={16} />
                    ) : ins.severity === 'success' ? (
                      <CheckCircle2 size={16} />
                    ) : (
                      <Info size={16} />
                    )}
                    <strong>{ins.title}</strong>
                  </div>
                  <p>{ins.detail}</p>
                  <small className="muted">Assumption: {ins.assumption}</small>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* Scenario Management & Side-by-Side Comparison */}
      <section className="panel">
        <div className="panel-header" style={{ flexWrap: 'wrap' }}>
          <div>
            <h3>Saved Scenarios &amp; Side-by-Side Comparison</h3>
            <p className="muted" style={{ fontSize: '0.8rem' }}>
              Compare saved scenarios against your current baseline without altering real records
            </p>
          </div>
          <button type="button" className="btn-primary btn-sm" onClick={() => openSaveModal(true)}>
            <Save size={14} />
            Save as New Scenario
          </button>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Scenario</th>
                <th className="num">Income</th>
                <th className="num">Expenses</th>
                <th className="num">EMI &amp; Debt</th>
                <th className="num">Monthly Savings</th>
                <th className="num">Balance vs. Current</th>
                <th className="actions-col">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <div className="cell-title">Current Situation (Baseline)</div>
                  <div className="cell-sub">Auto-populated from actual data</div>
                </td>
                <td className="num">{formatCurrency(baselineSim.totalMonthlyIncome, currency)}</td>
                <td className="num">{formatCurrency(baselineSim.totalMonthlyExpenses, currency)}</td>
                <td className="num">{formatCurrency(baselineSim.totalMonthlyDebt, currency)}</td>
                <td className="num strong">
                  {formatCurrency(baselineSim.monthlySavings, currency)}
                </td>
                <td className="num muted">Baseline</td>
                <td className="actions-col">
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={handleResetToBaseline}
                  >
                    Load
                  </button>
                </td>
              </tr>

              {scenarios.map((sc) => {
                const scSim = runFinancialSimulation(sc.inputs);
                return (
                  <tr key={sc.id}>
                    <td>
                      <div className="cell-title">{sc.name}</div>
                      <div className="cell-sub">
                        {scSim.inputs.durationMonths} mo · EMI Ratio {scSim.emiToIncomeRatio}%
                      </div>
                    </td>
                    <td className="num">{formatCurrency(scSim.totalMonthlyIncome, currency)}</td>
                    <td className="num">{formatCurrency(scSim.totalMonthlyExpenses, currency)}</td>
                    <td className="num">{formatCurrency(scSim.totalMonthlyDebt, currency)}</td>
                    <td className="num strong">
                      {formatCurrency(scSim.monthlySavings, currency)}
                    </td>
                    <td className="num">
                      {renderDelta(
                        scSim.remainingMonthlyBalance,
                        baselineSim.remainingMonthlyBalance
                      )}
                    </td>
                    <td className="actions-col">
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        style={{ marginRight: '0.3rem' }}
                        onClick={() => handleLoadScenario(sc)}
                      >
                        <Pencil size={13} />
                        Load
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => handleDuplicateScenario(sc)}
                        title={`Duplicate ${sc.name}`}
                        aria-label={`Duplicate ${sc.name}`}
                      >
                        <Copy size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon danger"
                        onClick={() => setDeleteTarget(sc)}
                        title={`Delete ${sc.name}`}
                        aria-label={`Delete ${sc.name}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        isOpen={saveModalOpen}
        onClose={() => setSaveModalOpen(false)}
        labelledBy="save-scenario-title"
        size="sm"
      >
        <div className="modal-header">
          <div className="modal-title-group">
            <Save size={18} className="text-indigo" />
            <h2 id="save-scenario-title">
              {editingScenarioId ? 'Update Scenario' : 'Save Financial Scenario'}
            </h2>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={() => setSaveModalOpen(false)}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        <form className="modal-body" onSubmit={handleSaveScenario}>
          <div className="form-grid">
            <label className="span-2">
              <span>Scenario Name *</span>
              <input
                type="text"
                required
                placeholder="e.g., New Car Purchase 2027"
                value={scenarioNameInput}
                onChange={(e) => setScenarioNameInput(e.target.value)}
              />
            </label>
          </div>
          <div className="form-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setSaveModalOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Save Scenario
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Saved Scenario"
        message={
          deleteTarget
            ? `Delete scenario "${deleteTarget.name}"? Your actual financial records will not be affected.`
            : ''
        }
        confirmLabel="Delete Scenario"
        danger
        onConfirm={handleConfirmDeleteScenario}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
