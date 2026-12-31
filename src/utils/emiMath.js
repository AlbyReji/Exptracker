import { clampDayToMonth, currentMonthISO, isEmiDueInMonth } from './format';

/**
 * Estimates current remaining principal from EMI amount, annual rate %, and remaining months
 * using the present value of an annuity formula:
 *   PV = EMI * (1 - (1 + r)^(-n)) / r   (or EMI * n when r = 0)
 */
export function estimateRemainingPrincipal(monthlyEmi, annualRatePct, remainingMonths) {
  const emi = Math.max(0, Number(monthlyEmi) || 0);
  const n = Math.max(0, parseInt(remainingMonths, 10) || 0);
  if (emi === 0 || n === 0) return 0;

  const r = Math.max(0, Number(annualRatePct) || 0) / 100 / 12;
  if (r === 0) {
    return Number((emi * n).toFixed(2));
  }
  const pv = (emi * (1 - Math.pow(1 + r, -n))) / r;
  return Number(pv.toFixed(2));
}

export function getProjectedCompletionDate(remainingMonths, referenceDate = new Date()) {
  const n = Math.max(0, parseInt(remainingMonths, 10) || 0);
  if (n === 0) return 'Completed';
  const d = new Date(referenceDate.getFullYear(), referenceDate.getMonth() + n, 1);
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

/**
 * Builds a month-by-month loan amortization schedule starting from the next installment.
 * Supports optional extra monthly repayment and/or one-time lump-sum prepayment today.
 */
export function buildAmortizationSchedule(
  emi,
  extraMonthly = 0,
  lumpSumPrepay = 0,
  referenceDate = new Date()
) {
  const monthlyEmi = Math.max(0, Number(emi.monthlyEmi) || 0);
  const remainingTenure = Math.max(0, parseInt(emi.remainingTenure, 10) || 0);
  const annualRate = Math.max(0, Number(emi.interestRate) || 0);
  const r = annualRate / 100 / 12;

  const startingPrincipal = estimateRemainingPrincipal(monthlyEmi, annualRate, remainingTenure);
  let balance = Math.max(0, Number((startingPrincipal - Math.max(0, Number(lumpSumPrepay) || 0)).toFixed(2)));
  const extra = Math.max(0, Number(extraMonthly) || 0);

  if (balance <= 0 || monthlyEmi <= 0) {
    return {
      startingPrincipal,
      schedule: [],
      totalInterest: 0,
      totalPrincipal: Number(startingPrincipal.toFixed(2)),
      totalPayment: Number(Math.min(startingPrincipal, Math.max(0, Number(lumpSumPrepay) || 0)).toFixed(2)),
      monthsToClose: 0,
      completionDate: 'Completed',
    };
  }

  const schedule = [];
  let totalInterest = 0;
  let totalPrincipal = 0;
  const maxMonths = Math.max(remainingTenure + 12, 360);

  for (let m = 1; m <= maxMonths && balance > 0.01; m++) {
    const interest = Number((balance * r).toFixed(2));
    const plannedPayment = monthlyEmi + extra;
    let principal = Number((plannedPayment - interest).toFixed(2));

    if (principal <= 0) {
      // Guard against negative amortization if EMI < monthly interest
      principal = Math.min(balance, monthlyEmi);
    }
    if (
      principal >= balance ||
      (extra === 0 &&
        (Number(lumpSumPrepay) || 0) === 0 &&
        m === remainingTenure &&
        Math.abs(balance - principal) < 5)
    ) {
      principal = Number(balance.toFixed(2));
    }

    const totalInstallment = Number((principal + interest).toFixed(2));
    balance = Math.max(0, Number((balance - principal).toFixed(2)));
    totalInterest = Number((totalInterest + interest).toFixed(2));
    totalPrincipal = Number((totalPrincipal + principal).toFixed(2));

    const dueDateObj = clampDayToMonth(
      referenceDate.getFullYear(),
      referenceDate.getMonth() + m,
      emi.dueDay || 5
    );
    const dueDate = dueDateObj.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

    schedule.push({
      month: m,
      dueDate,
      installment: totalInstallment,
      principal,
      interest,
      balance,
    });
  }

  return {
    startingPrincipal,
    schedule,
    totalInterest,
    totalPrincipal,
    totalPayment: Number((totalPrincipal + totalInterest).toFixed(2)),
    monthsToClose: schedule.length,
    completionDate: getProjectedCompletionDate(schedule.length, referenceDate),
  };
}

export function calculatePrepaymentSavings(
  emi,
  extraMonthly = 0,
  lumpSumPrepay = 0,
  referenceDate = new Date()
) {
  const base = buildAmortizationSchedule(emi, 0, 0, referenceDate);
  const accelerated = buildAmortizationSchedule(emi, extraMonthly, lumpSumPrepay, referenceDate);

  return {
    baseMonths: base.monthsToClose,
    newMonths: accelerated.monthsToClose,
    monthsSaved: Math.max(0, base.monthsToClose - accelerated.monthsToClose),
    baseInterest: base.totalInterest,
    newInterest: accelerated.totalInterest,
    interestSaved: Math.max(0, Number((base.totalInterest - accelerated.totalInterest).toFixed(2))),
    newCompletionDate: accelerated.completionDate,
  };
}

export function calculateForeclosure(emi, foreclosureFeePct = 0, referenceDate = new Date()) {
  const base = buildAmortizationSchedule(emi, 0, 0, referenceDate);
  const remainingPrincipal = base.startingPrincipal;
  const feePct = Math.max(0, Number(foreclosureFeePct) || 0);
  const foreclosureFee = Number(((remainingPrincipal * feePct) / 100).toFixed(2));
  const totalForeclosurePayable = Number((remainingPrincipal + foreclosureFee).toFixed(2));
  const netInterestSaved = Number((base.totalInterest - foreclosureFee).toFixed(2));

  return {
    remainingPrincipal,
    foreclosureFee,
    totalForeclosurePayable,
    futureInterestAvoided: base.totalInterest,
    netInterestSaved,
  };
}

/**
 * Returns active EMIs that are due in the current month, not paid this month,
 * and whose due day is strictly before today.
 */
export function getOverdueEmis(emis, referenceDate = new Date()) {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const todayDay = referenceDate.getDate();
  const thisMonth = currentMonthISO(referenceDate);

  return emis
    .filter((emi) => {
      if (emi.remainingTenure <= 0) return false;
      if (emi.lastPaidMonth === thisMonth) return false;
      if (!isEmiDueInMonth(emi, year, month)) return false;
      const dueInMonth = clampDayToMonth(year, month, emi.dueDay);
      return dueInMonth.getDate() < todayDay;
    })
    .map((emi) => {
      const dueInMonth = clampDayToMonth(year, month, emi.dueDay);
      return {
        ...emi,
        overdueDays: todayDay - dueInMonth.getDate(),
      };
    });
}
