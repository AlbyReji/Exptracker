import { describe, expect, it } from 'vitest';
import {
  calculateLoanSimulation,
  deriveBaselineInputs,
  exportSimulationToCsv,
  generateSimulatorInsights,
  runFinancialSimulation,
} from '../utils/simulatorMath';
import { normalizeDebt, normalizeEmi, normalizeTransaction } from '../utils/format';

describe('Financial Planning Simulator engine', () => {
  it('deriveBaselineInputs excludes EMI Payment and Debt Payment transactions to prevent double counting', () => {
    const txs = [
      normalizeTransaction({
        date: '2027-01-01',
        type: 'Income',
        category: 'Salary',
        amount: 100000,
      }),
      normalizeTransaction({
        date: '2027-01-02',
        type: 'Expense',
        category: 'Rent & Housing',
        amount: 20000,
      }),
      normalizeTransaction({
        date: '2027-01-03',
        type: 'Expense',
        category: 'Food & Dining',
        amount: 12000,
      }),
      // These two MUST NOT be counted in fixed/variable expenses because EMIs/Debts are counted separately
      normalizeTransaction({
        date: '2027-01-05',
        type: 'Expense',
        category: 'EMI Payment',
        amount: 15000,
      }),
      normalizeTransaction({
        date: '2027-01-06',
        type: 'Expense',
        category: 'Debt Payment',
        amount: 5000,
      }),
    ];
    const emis = [
      normalizeEmi({
        name: 'Car EMI',
        monthlyEmi: 15000,
        remainingTenure: 12,
        totalTenure: 12,
      }),
    ];
    const debts = [
      normalizeDebt({
        name: 'Card',
        originalAmount: 50000,
        outstandingBalance: 40000,
        minMonthlyPayment: 5000,
      }),
    ];

    const base = deriveBaselineInputs({
      transactions: txs,
      emis,
      debts,
      referenceDate: new Date(2027, 0, 10),
    });

    expect(base.monthlyIncome).toBe(100000);
    expect(base.fixedExpenses).toBe(20000);
    expect(base.variableExpenses).toBe(12000);
    expect(base.existingEmis).toBe(15000);
    expect(base.existingDebtPayments).toBe(5000);
  });

  it('calculateLoanSimulation handles 0% interest, years tenure, and full down payment safely', () => {
    const zeroInterest = calculateLoanSimulation({
      loanAmount: 120000,
      annualRate: 0,
      tenureValue: 1,
      tenureUnit: 'years',
      downPayment: 0,
    });
    expect(zeroInterest.tenureMonths).toBe(12);
    expect(zeroInterest.monthlyEmi).toBe(10000);
    expect(zeroInterest.totalInterest).toBe(0);
    expect(zeroInterest.principalPct).toBe(100);

    const standard = calculateLoanSimulation({
      loanAmount: 500000,
      annualRate: 12,
      tenureValue: 24,
      tenureUnit: 'months',
      downPayment: 100000,
    });
    expect(standard.principal).toBe(400000);
    expect(standard.monthlyEmi).toBeGreaterThan(18000);
    expect(standard.totalInterest).toBeGreaterThan(0);

    const fullDown = calculateLoanSimulation({
      loanAmount: 50000,
      annualRate: 10,
      tenureValue: 12,
      tenureUnit: 'months',
      downPayment: 60000,
    });
    expect(fullDown.principal).toBe(0);
    expect(fullDown.monthlyEmi).toBe(0);
  });

  it('runFinancialSimulation prevents division-by-zero on zero income and handles negative balances', () => {
    const zeroIncomeSim = runFinancialSimulation({
      monthlyIncome: 0,
      fixedExpenses: 15000,
      availableSavings: 45000,
      durationMonths: 6,
    });

    expect(zeroIncomeSim.savingsRate).toBe(0);
    expect(zeroIncomeSim.emiToIncomeRatio).toBe(0);
    expect(zeroIncomeSim.debtToIncomeRatio).toBe(0);
    expect(zeroIncomeSim.remainingMonthlyBalance).toBe(-15000);
    expect(zeroIncomeSim.monthlySavings).toBe(0);
    expect(zeroIncomeSim.projectedEndSavings).toBe(-45000);
    expect(zeroIncomeSim.savingsProjection.length).toBe(7);

    const insights = generateSimulatorInsights(zeroIncomeSim, null);
    expect(insights.some((i) => i.id === 'zero-income')).toBe(true);
  });

  it('generateSimulatorInsights flags proposed EMI impact and savings target shortfall', () => {
    const base = runFinancialSimulation({
      monthlyIncome: 80000,
      fixedExpenses: 25000,
      variableExpenses: 15000,
      monthlySavingsTarget: 25000,
      durationMonths: 12,
    });
    const withNewEmi = runFinancialSimulation({
      ...base.inputs,
      proposedNewEmi: 20000,
    });

    const insights = generateSimulatorInsights(withNewEmi, base);
    expect(insights.some((i) => i.id === 'proposed-emi')).toBe(true);
    expect(insights.some((i) => i.id === 'target-shortfall')).toBe(true);
    expect(insights.some((i) => i.id === 'baseline-delta')).toBe(true);

    const csv = exportSimulationToCsv('Car Plan', withNewEmi);
    expect(csv).toContain('Scenario,Car Plan');
    expect(csv).toContain('Total Monthly Income,80000');
  });
});
