import { describe, expect, it } from 'vitest';
import {
  advanceBillDate,
  calculateGoalMetrics,
  clampDayToMonth,
  computeMonthlyBudgets,
  exportTransactionsToCsv,
  getBillMonthlyEquivalent,
  getBillYearlyEquivalent,
  getFirstDueDate,
  getNextDueInfo,
  isEmiDueInMonth,
  normalizeBill,
  normalizeBudget,
  normalizeDebt,
  normalizeEmi,
  normalizeGoal,
  normalizeTransaction,
  pluralize,
} from '../utils/format';
import {
  buildAmortizationSchedule,
  calculateForeclosure,
  calculatePrepaymentSavings,
  getOverdueEmis,
} from '../utils/emiMath';
import { simulatePayoff } from '../components/DebtManagerView';

describe('format utilities & financial calculations', () => {
  it('BUG-003: normalizeDebt preserves outstandingBalance greater than originalAmount without silent clamping', () => {
    const debt = normalizeDebt({
      name: 'Credit Card',
      originalAmount: 5000,
      outstandingBalance: 7000,
      interestRate: 12,
      minMonthlyPayment: 500,
    });
    expect(debt.originalAmount).toBe(5000);
    expect(debt.outstandingBalance).toBe(7000);
  });

  it('BUG-005: startDate prevents earlier same-month due dates from being scheduled', () => {
    const emi = normalizeEmi({
      name: 'Year-End Loan',
      monthlyEmi: 1000,
      totalTenure: 12,
      remainingTenure: 12,
      paidTenure: 0,
      dueDay: 5,
      startDate: '2026-12-31',
    });

    const firstDue = getFirstDueDate(emi.startDate, emi.dueDay);
    expect(firstDue.getFullYear()).toBe(2027);
    expect(firstDue.getMonth()).toBe(0); // January
    expect(firstDue.getDate()).toBe(5);

    // Not due in Dec 2026 (Dec 5 < Dec 31)
    expect(isEmiDueInMonth(emi, 2026, 11)).toBe(false);
    // Due in Jan 2027
    expect(isEmiDueInMonth(emi, 2027, 0)).toBe(true);

    const nextDue = getNextDueInfo(emi.dueDay, emi.startDate, '', new Date(2026, 11, 31));
    expect(nextDue.label).toBe('Jan 5, 2027');
    expect(nextDue.diffDays).toBe(5);
  });

  it('clamps month-end dueDay (31st) safely for February', () => {
    const febDate = clampDayToMonth(2027, 1, 31);
    expect(febDate.getMonth()).toBe(1);
    expect(febDate.getDate()).toBe(28);
  });

  it('BUG-013: pluralize formats singular and plural labels accurately', () => {
    expect(pluralize(0, 'entry', 'entries')).toBe('0 entries');
    expect(pluralize(1, 'entry', 'entries')).toBe('1 entry');
    expect(pluralize(2, 'entry', 'entries')).toBe('2 entries');
    expect(pluralize(1, 'Active Loan')).toBe('1 Active Loan');
    expect(pluralize(3, 'Active Loan')).toBe('3 Active Loans');
    expect(pluralize(1, 'active EMI')).toBe('1 active EMI');
    expect(pluralize(1, 'active liability', 'active liabilities')).toBe('1 active liability');
  });

  it('FT-005: exportTransactionsToCsv properly escapes commas and quotes and preserves decimals', () => {
    const tx = normalizeTransaction({
      date: '2026-12-31',
      type: 'Expense',
      category: 'Food & Dining',
      description: 'Dinner, "Cafe"',
      amount: 1250.5,
      paymentMode: 'UPI',
    });
    const csv = exportTransactionsToCsv([tx]);
    const lines = csv.split('\n');
    expect(lines[0]).toBe('Date,Type,Category,Description,Amount,Payment Mode');
    expect(lines[1]).toBe('2026-12-31,Expense,Food & Dining,"Dinner, ""Cafe""",1250.5,UPI');
  });

  it('FT-008: simulatePayoff computes payoff timeline for Avalanche vs Snowball', () => {
    const debts = [
      normalizeDebt({
        name: 'High APR Card',
        originalAmount: 20000,
        outstandingBalance: 20000,
        interestRate: 36,
        minMonthlyPayment: 2000,
      }),
      normalizeDebt({
        name: 'Low APR Loan',
        originalAmount: 10000,
        outstandingBalance: 10000,
        interestRate: 8,
        minMonthlyPayment: 1500,
      }),
    ];
    const av = simulatePayoff(debts, 'AVALANCHE');
    const sb = simulatePayoff(debts, 'SNOWBALL');
    expect(av.months).toBeGreaterThan(0);
    expect(sb.months).toBeGreaterThan(0);
    expect(av.timeline[av.timeline.length - 1].total).toBe(0);
  });

  it('Budget Management: computes monthly rollover, remaining budget, and overspending status', () => {
    const foodBudget = normalizeBudget({
      category: 'Food & Dining',
      monthlyLimit: 5000,
      rolloverEnabled: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    });
    const shoppingBudget = normalizeBudget({
      category: 'Shopping',
      monthlyLimit: 2000,
      rolloverEnabled: false,
      createdAt: '2026-12-01T00:00:00.000Z',
    });

    const txs = [
      normalizeTransaction({
        date: '2026-12-15',
        type: 'Expense',
        category: 'Food & Dining',
        amount: 3000,
      }),
      normalizeTransaction({
        date: '2027-01-10',
        type: 'Expense',
        category: 'Food & Dining',
        amount: 4500,
      }),
      normalizeTransaction({
        date: '2027-01-12',
        type: 'Expense',
        category: 'Shopping',
        amount: 2500,
      }),
    ];

    const result = computeMonthlyBudgets([foodBudget, shoppingBudget], txs, '2027-01');
    const food = result.find((b) => b.category === 'Food & Dining');
    const shopping = result.find((b) => b.category === 'Shopping');

    // Unused 2000 from Dec 2026 rolls over into Jan 2027 (5000 + 2000 = 7000)
    expect(food.rolloverAmount).toBe(2000);
    expect(food.effectiveBudget).toBe(7000);
    expect(food.actualSpent).toBe(4500);
    expect(food.remaining).toBe(2500);
    expect(food.status).toBe('healthy');

    // Shopping has rollover disabled and spent 2500 > 2000 -> overspent by 500
    expect(shopping.rolloverAmount).toBe(0);
    expect(shopping.effectiveBudget).toBe(2000);
    expect(shopping.remaining).toBe(-500);
    expect(shopping.status).toBe('overspent');
  });

  it('Savings Goals: calculates progress, remaining amount, months left, and required monthly savings', () => {
    const goal = normalizeGoal({
      name: 'New Car',
      category: 'Car',
      targetAmount: 120000,
      savedAmount: 20000,
      targetDate: '2027-11-01',
    });

    const m = calculateGoalMetrics(goal, new Date(2027, 0, 1)); // Jan 1, 2027 -> Nov 1, 2027 = 10 months
    expect(m.remainingAmount).toBe(100000);
    expect(m.monthsLeft).toBe(10);
    expect(m.requiredMonthlySavings).toBe(10000);
    expect(m.progressPct).toBe(16.7);
    expect(m.isCompleted).toBe(false);
    expect(m.isOverdue).toBe(false);
  });

  it('Subscription & Bill Tracker: computes monthly/yearly equivalents and advances billing cycles', () => {
    const monthlyRent = normalizeBill({
      name: 'House Rent',
      category: 'Rent',
      amount: 15000,
      billingCycle: 'Monthly',
      startDate: '2027-01-01',
      nextDueDate: '2027-01-05',
    });
    const yearlyPrime = normalizeBill({
      name: 'Amazon Prime',
      category: 'Subscription',
      amount: 1200,
      billingCycle: 'Yearly',
      startDate: '2027-01-01',
      nextDueDate: '2027-01-10',
    });

    expect(getBillMonthlyEquivalent(monthlyRent)).toBe(15000);
    expect(getBillYearlyEquivalent(monthlyRent)).toBe(180000);
    expect(getBillMonthlyEquivalent(yearlyPrime)).toBe(100);
    expect(getBillYearlyEquivalent(yearlyPrime)).toBe(1200);

    expect(advanceBillDate('2027-01-05', 'Monthly')).toBe('2027-02-05');
    expect(advanceBillDate('2027-01-05', 'Quarterly')).toBe('2027-04-05');
    expect(advanceBillDate('2027-01-05', 'Yearly')).toBe('2028-01-05');
  });

  it('Advanced EMI: builds amortization schedule, calculates prepayment savings, foreclosure, and overdue EMIs', () => {
    const emi = normalizeEmi({
      name: 'Home Loan',
      monthlyEmi: 10000,
      interestRate: 12,
      totalTenure: 24,
      remainingTenure: 24,
      paidTenure: 0,
      dueDay: 5,
      startDate: '2026-01-05',
    });

    const sched = buildAmortizationSchedule(emi, 0, 0, new Date(2027, 0, 1));
    expect(sched.schedule.length).toBe(24);
    expect(sched.totalInterest).toBeGreaterThan(0);
    expect(sched.schedule[sched.schedule.length - 1].balance).toBe(0);

    // Extra ₹2,000/mo saves months and interest
    const sav = calculatePrepaymentSavings(emi, 2000, 0, new Date(2027, 0, 1));
    expect(sav.monthsSaved).toBeGreaterThan(0);
    expect(sav.interestSaved).toBeGreaterThan(0);

    // Foreclosure with 2% fee
    const fc = calculateForeclosure(emi, 2, new Date(2027, 0, 1));
    expect(fc.foreclosureFee).toBeCloseTo(fc.remainingPrincipal * 0.02, 1);
    expect(fc.totalForeclosurePayable).toBeCloseTo(fc.remainingPrincipal + fc.foreclosureFee, 1);

    // Overdue detection on Jan 10, 2027 for dueDay 5
    const overdue = getOverdueEmis([emi], new Date(2027, 0, 10));
    expect(overdue.length).toBe(1);
    expect(overdue[0].overdueDays).toBe(5);
  });
});
