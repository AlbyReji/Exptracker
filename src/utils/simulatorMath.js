import { currentMonthISO, getBillMonthlyEquivalent } from './format';
import { getProjectedCompletionDate } from './emiMath';

export const DEFAULT_SIM_INPUTS = {
  monthlyIncome: 0,
  additionalIncome: 0,
  existingEmis: 0,
  existingDebtPayments: 0,
  fixedExpenses: 0,
  variableExpenses: 0,
  proposedNewEmi: 0,
  additionalPlannedExpenses: 0,
  monthlySavingsTarget: 0,
  availableSavings: 0,
  durationMonths: 12,
};

const FIXED_EXPENSE_CATEGORIES = new Set(['Rent & Housing', 'Bills & Utilities']);
const DEBT_EXPENSE_CATEGORIES = new Set(['EMI Payment', 'Debt Payment']);

function safeNum(val, min = 0) {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, n);
}

function round2(val) {
  return Number((Number(val) || 0).toFixed(2));
}

/**
 * Auto-populates baseline monthly financial inputs from existing ExpManager data.
 * Strictly excludes 'EMI Payment' and 'Debt Payment' expense transactions from
 * fixed/variable expenses so EMI & debt commitments are never double-counted.
 */
export function deriveBaselineInputs({
  transactions = [],
  emis = [],
  debts = [],
  bills = [],
  goals = [],
  referenceDate = new Date(),
}) {
  const thisMonth = currentMonthISO(referenceDate);

  // 1. Monthly Income (current month income, or average monthly income if current month has none)
  const incomeTx = transactions.filter((t) => t.type === 'Income');
  const thisMonthIncome = incomeTx
    .filter((t) => (t.date || '').startsWith(thisMonth))
    .reduce((s, t) => s + safeNum(t.amount), 0);

  let monthlyIncome = thisMonthIncome;
  if (monthlyIncome === 0 && incomeTx.length > 0) {
    const months = new Set(incomeTx.map((t) => (t.date || '').slice(0, 7))).size || 1;
    monthlyIncome = incomeTx.reduce((s, t) => s + safeNum(t.amount), 0) / months;
  }

  // 2. Existing Monthly EMI payments (active EMIs)
  const existingEmis = emis
    .filter((e) => (e.remainingTenure || 0) > 0)
    .reduce((s, e) => s + safeNum(e.monthlyEmi), 0);

  // 3. Existing Monthly Debt repayments (active Debts minimum monthly payments)
  const existingDebtPayments = debts
    .filter((d) => (d.outstandingBalance || 0) > 0)
    .reduce((s, d) => s + safeNum(d.minMonthlyPayment), 0);

  // 4. Fixed & Variable Monthly Expenses (excluding EMI Payment & Debt Payment to prevent double counting)
  const nonDebtExpenses = transactions.filter(
    (t) => t.type === 'Expense' && !DEBT_EXPENSE_CATEGORIES.has(t.category)
  );
  const monthNonDebt = nonDebtExpenses.filter((t) => (t.date || '').startsWith(thisMonth));
  const useMonth = monthNonDebt.length > 0;
  const expenseScope = useMonth ? monthNonDebt : nonDebtExpenses;
  const expenseDivisor = useMonth
    ? 1
    : new Set(nonDebtExpenses.map((t) => (t.date || '').slice(0, 7))).size || 1;

  const fixedFromTx =
    expenseScope
      .filter((t) => FIXED_EXPENSE_CATEGORIES.has(t.category))
      .reduce((s, t) => s + safeNum(t.amount), 0) / expenseDivisor;

  const fixedFromBills = bills
    .filter((b) => !b.ended)
    .reduce((s, b) => s + getBillMonthlyEquivalent(b), 0);

  // Prefer the larger of logged fixed expenses or recurring bills to avoid double counting
  const fixedExpenses = Math.max(fixedFromTx, fixedFromBills);

  const variableExpenses =
    expenseScope
      .filter((t) => !FIXED_EXPENSE_CATEGORIES.has(t.category))
      .reduce((s, t) => s + safeNum(t.amount), 0) / expenseDivisor;

  // 5. Available Savings from Savings Goals
  const availableSavings = goals.reduce((s, g) => s + safeNum(g.savedAmount), 0);

  // 6. Suggested Monthly Savings Target (20% of income if no explicit target)
  const monthlySavingsTarget = monthlyIncome > 0 ? round2(monthlyIncome * 0.2) : 0;

  return {
    ...DEFAULT_SIM_INPUTS,
    monthlyIncome: round2(monthlyIncome),
    existingEmis: round2(existingEmis),
    existingDebtPayments: round2(existingDebtPayments),
    fixedExpenses: round2(fixedExpenses),
    variableExpenses: round2(variableExpenses),
    monthlySavingsTarget,
    availableSavings: round2(availableSavings),
    durationMonths: 12,
  };
}

/**
 * Calculates loan EMI, total interest, total repayment, principal/interest split,
 * and projected completion date. Safely handles 0% interest and down payments.
 */
export function calculateLoanSimulation(
  { loanAmount = 0, annualRate = 0, tenureValue = 12, tenureUnit = 'months', downPayment = 0 },
  referenceDate = new Date()
) {
  const gross = safeNum(loanAmount);
  const down = Math.min(gross, safeNum(downPayment));
  const principal = round2(Math.max(0, gross - down));
  const rate = safeNum(annualRate);
  const rawTenure = safeNum(tenureValue);
  const tenureMonths = Math.max(
    1,
    Math.round(tenureUnit === 'years' ? rawTenure * 12 : rawTenure) || 1
  );

  if (principal <= 0) {
    return {
      principal: 0,
      monthlyEmi: 0,
      totalInterest: 0,
      totalRepayment: 0,
      tenureMonths,
      completionDate: 'No loan needed',
      principalPct: 100,
      interestPct: 0,
    };
  }

  const r = rate / 100 / 12;
  let monthlyEmi;
  if (r === 0) {
    monthlyEmi = principal / tenureMonths;
  } else {
    const factor = Math.pow(1 + r, tenureMonths);
    monthlyEmi = (principal * r * factor) / (factor - 1);
  }

  monthlyEmi = round2(monthlyEmi);
  const totalRepayment = round2(monthlyEmi * tenureMonths);
  const totalInterest = round2(Math.max(0, totalRepayment - principal));
  const principalPct =
    totalRepayment > 0 ? Math.round((principal / totalRepayment) * 100) : 100;
  const interestPct = Math.max(0, 100 - principalPct);

  return {
    principal,
    monthlyEmi,
    totalInterest,
    totalRepayment,
    tenureMonths,
    completionDate: getProjectedCompletionDate(tenureMonths, referenceDate),
    principalPct,
    interestPct,
  };
}

/**
 * Runs the core monthly financial planning simulation and generates
 * projection series for savings and debt over durationMonths.
 */
export function runFinancialSimulation(rawInputs) {
  const inputs = {
    monthlyIncome: safeNum(rawInputs?.monthlyIncome),
    additionalIncome: safeNum(rawInputs?.additionalIncome),
    existingEmis: safeNum(rawInputs?.existingEmis),
    existingDebtPayments: safeNum(rawInputs?.existingDebtPayments),
    fixedExpenses: safeNum(rawInputs?.fixedExpenses),
    variableExpenses: safeNum(rawInputs?.variableExpenses),
    proposedNewEmi: safeNum(rawInputs?.proposedNewEmi),
    additionalPlannedExpenses: safeNum(rawInputs?.additionalPlannedExpenses),
    monthlySavingsTarget: safeNum(rawInputs?.monthlySavingsTarget),
    availableSavings: safeNum(rawInputs?.availableSavings),
    durationMonths: Math.min(120, Math.max(1, Math.round(safeNum(rawInputs?.durationMonths, 1)))),
  };

  const totalMonthlyIncome = round2(inputs.monthlyIncome + inputs.additionalIncome);
  const totalMonthlyExpenses = round2(
    inputs.fixedExpenses + inputs.variableExpenses + inputs.additionalPlannedExpenses
  );
  const totalMonthlyEmis = round2(inputs.existingEmis + inputs.proposedNewEmi);
  const totalMonthlyDebt = round2(totalMonthlyEmis + inputs.existingDebtPayments);
  const totalMonthlyOutflow = round2(totalMonthlyExpenses + totalMonthlyDebt);

  const remainingMonthlyBalance = round2(totalMonthlyIncome - totalMonthlyOutflow);
  const monthlySavings = round2(Math.max(0, remainingMonthlyBalance));

  const savingsRate =
    totalMonthlyIncome > 0
      ? Number(((remainingMonthlyBalance / totalMonthlyIncome) * 100).toFixed(1))
      : 0;

  const emiToIncomeRatio =
    totalMonthlyIncome > 0
      ? Number(((totalMonthlyEmis / totalMonthlyIncome) * 100).toFixed(1))
      : 0;

  const debtToIncomeRatio =
    totalMonthlyIncome > 0
      ? Number(((totalMonthlyDebt / totalMonthlyIncome) * 100).toFixed(1))
      : 0;

  const projectedEndSavings = round2(
    inputs.availableSavings + remainingMonthlyBalance * inputs.durationMonths
  );

  const savingsTargetDelta = round2(remainingMonthlyBalance - inputs.monthlySavingsTarget);

  // Month-by-month projection series
  const savingsProjection = [];
  const debtProjection = [];
  const totalDebtCommitmentHorizon = round2(totalMonthlyDebt * inputs.durationMonths);

  for (let m = 0; m <= inputs.durationMonths; m++) {
    savingsProjection.push({
      month: m,
      balance: round2(inputs.availableSavings + remainingMonthlyBalance * m),
      targetCumulative: round2(inputs.availableSavings + inputs.monthlySavingsTarget * m),
    });
    debtProjection.push({
      month: m,
      remainingCommitment: round2(Math.max(0, totalDebtCommitmentHorizon - totalMonthlyDebt * m)),
      cumulativePaid: round2(totalMonthlyDebt * m),
    });
  }

  return {
    inputs,
    totalMonthlyIncome,
    totalMonthlyExpenses,
    totalMonthlyEmis,
    totalMonthlyDebt,
    totalMonthlyOutflow,
    remainingMonthlyBalance,
    monthlySavings,
    savingsRate,
    emiToIncomeRatio,
    debtToIncomeRatio,
    projectedEndSavings,
    savingsTargetDelta,
    savingsProjection,
    debtProjection,
  };
}

/**
 * Generates transparent, rule-based financial insights comparing the simulated scenario
 * against the current baseline. Never presents projections as guaranteed outcomes.
 */
export function generateSimulatorInsights(sim, baselineSim) {
  const insights = [];

  if (sim.totalMonthlyIncome === 0 && sim.totalMonthlyOutflow > 0) {
    insights.push({
      id: 'zero-income',
      severity: 'danger',
      title: 'Zero monthly income with ongoing outflows',
      detail: `Monthly outflows total ${sim.totalMonthlyOutflow.toLocaleString()} with zero income. Available savings would cover approximately ${
        sim.inputs.availableSavings > 0
          ? Math.floor(sim.inputs.availableSavings / sim.totalMonthlyOutflow)
          : 0
      } month(s).`,
      assumption: 'Assumes constant monthly outflows and no emergency credit lines.',
    });
  } else if (sim.remainingMonthlyBalance < 0) {
    insights.push({
      id: 'deficit',
      severity: 'danger',
      title: 'Monthly income is insufficient to cover expenses and debt commitments',
      detail: `Monthly shortfall of ${Math.abs(sim.remainingMonthlyBalance).toLocaleString()} per month (Income ${sim.totalMonthlyIncome.toLocaleString()} vs. Outflows ${sim.totalMonthlyOutflow.toLocaleString()}).`,
      assumption: 'Calculated as Total Monthly Income − (Expenses + EMI + Debt Repayments).',
    });
  }

  if (sim.inputs.proposedNewEmi > 0) {
    insights.push({
      id: 'proposed-emi',
      severity: sim.emiToIncomeRatio > 40 ? 'danger' : 'warning',
      title: 'Proposed EMI reduces monthly savings capacity',
      detail: `Adding a ${sim.inputs.proposedNewEmi.toLocaleString()}/mo EMI brings your EMI-to-income ratio to ${sim.emiToIncomeRatio}% and reduces monthly cash flow by ${sim.inputs.proposedNewEmi.toLocaleString()}.`,
      assumption: 'Assumes fixed monthly EMI over the simulation duration with unchanged income.',
    });
  }

  if (sim.inputs.monthlySavingsTarget > 0) {
    if (sim.remainingMonthlyBalance < sim.inputs.monthlySavingsTarget) {
      const gap = round2(sim.inputs.monthlySavingsTarget - sim.remainingMonthlyBalance);
      insights.push({
        id: 'target-shortfall',
        severity: 'warning',
        title: 'Monthly savings target cannot be achieved under this scenario',
        detail: `You are short of your ${sim.inputs.monthlySavingsTarget.toLocaleString()}/mo target by ${gap.toLocaleString()}/mo.`,
        assumption: 'Compares remaining monthly balance directly against your Monthly Savings Target.',
      });
    } else {
      const annualTarget = sim.inputs.monthlySavingsTarget * sim.inputs.durationMonths;
      const monthsNeeded =
        sim.monthlySavings > 0 ? Math.ceil(annualTarget / sim.monthlySavings) : 0;
      insights.push({
        id: 'target-met',
        severity: 'success',
        title: 'Monthly savings target is achievable',
        detail: `Generates a monthly surplus of ${sim.savingsTargetDelta.toLocaleString()} above target. At ${sim.monthlySavings.toLocaleString()}/mo, you would accumulate ${annualTarget.toLocaleString()} in ~${monthsNeeded} month(s).`,
        assumption: `Assumes consistent monthly savings of ${sim.monthlySavings.toLocaleString()} with 0% investment return.`,
      });
    }
  }

  if (baselineSim) {
    const balanceDelta = round2(sim.remainingMonthlyBalance - baselineSim.remainingMonthlyBalance);
    if (Math.abs(balanceDelta) >= 1) {
      insights.push({
        id: 'baseline-delta',
        severity: balanceDelta > 0 ? 'success' : 'warning',
        title:
          balanceDelta > 0
            ? 'Monthly balance improves compared to your current situation'
            : 'Monthly balance decreases compared to your current situation',
        detail: `Remaining monthly balance changes by ${balanceDelta > 0 ? '+' : '−'}${Math.abs(
          balanceDelta
        ).toLocaleString()}/mo (${baselineSim.remainingMonthlyBalance.toLocaleString()} → ${sim.remainingMonthlyBalance.toLocaleString()}).`,
        assumption: 'Compares simulated net monthly balance against auto-populated baseline figures.',
      });
    }
  }

  if (insights.length === 0) {
    insights.push({
      id: 'balanced',
      severity: 'info',
      title: 'Adjust inputs or apply a preset to explore financial scenarios',
      detail: 'Modify income, expenses, or add a proposed EMI to see real-time impact analysis.',
      assumption: 'All calculations are deterministic estimates based solely on your entered values.',
    });
  }

  return insights;
}

export const SCENARIO_PRESETS = [
  {
    id: 'current',
    label: 'Current Situation',
    apply: (base) => ({ ...base }),
  },
  {
    id: 'vehicle',
    label: 'New Vehicle',
    apply: (base) => ({
      ...base,
      proposedNewEmi: 15000,
      additionalPlannedExpenses: 3000,
    }),
  },
  {
    id: 'personal-loan',
    label: 'Personal Loan',
    apply: (base) => ({
      ...base,
      proposedNewEmi: 10000,
    }),
  },
  {
    id: 'salary-hike',
    label: 'Salary Increment (+15%)',
    apply: (base) => ({
      ...base,
      monthlyIncome: round2(base.monthlyIncome * 1.15),
    }),
  },
  {
    id: 'income-drop',
    label: 'Income Reduction (-30%)',
    apply: (base) => ({
      ...base,
      monthlyIncome: round2(base.monthlyIncome * 0.7),
    }),
  },
  {
    id: 'higher-expenses',
    label: 'Increased Expenses (+20%)',
    apply: (base) => ({
      ...base,
      variableExpenses: round2(base.variableExpenses * 1.2),
      fixedExpenses: round2(base.fixedExpenses * 1.1),
    }),
  },
  {
    id: 'early-repay',
    label: 'Early Loan Repayment',
    apply: (base) => ({
      ...base,
      existingEmis: round2(base.existingEmis * 0.5),
      availableSavings: round2(Math.max(0, base.availableSavings - base.existingEmis * 6)),
    }),
  },
];

export function exportSimulationToCsv(scenarioName, sim) {
  const rows = [
    ['Metric', 'Value'],
    ['Scenario', scenarioName || 'Current Simulation'],
    ['Duration (Months)', sim.inputs.durationMonths],
    ['Total Monthly Income', sim.totalMonthlyIncome],
    ['Total Monthly Expenses', sim.totalMonthlyExpenses],
    ['Total Monthly Debt Commitments', sim.totalMonthlyDebt],
    ['Remaining Monthly Balance', sim.remainingMonthlyBalance],
    ['Monthly Savings', sim.monthlySavings],
    ['Savings Rate (%)', sim.savingsRate],
    ['EMI-to-Income Ratio (%)', sim.emiToIncomeRatio],
    ['Debt-to-Income Ratio (%)', sim.debtToIncomeRatio],
    ['Projected End Savings', sim.projectedEndSavings],
    ['Savings Target Surplus/Shortfall', sim.savingsTargetDelta],
  ];
  return rows
    .map((r) =>
      r
        .map((c) => {
          const s = String(c ?? '');
          return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(',')
    )
    .join('\n');
}
