import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';

describe('ExpManager QA regression & integration tests', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('BUG-009 & BUG-010: Empty dashboard shows Neutral cash flow and clean empty chart state', () => {
    render(<App />);
    expect(screen.getByText('Neutral')).toBeInTheDocument();
    expect(screen.queryByText('Positive')).not.toBeInTheDocument();
    expect(
      screen.getByText('No cash flow data recorded for the last 6 months.')
    ).toBeInTheDocument();
  });

  it('BUG-001 & BUG-002 & BUG-006: EMI prevents duplicate monthly payment and deleting linked EMI tx reverses tenure atomically', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Navigate to EMI Tracker
    await user.click(screen.getByRole('button', { name: /EMI Tracker/i }));
    await user.click(screen.getByRole('button', { name: /Add EMI/i }));

    // Fill Add EMI form
    await user.type(screen.getByPlaceholderText('Car Loan EMI'), 'Test Loan');
    await user.type(screen.getByPlaceholderText('12500'), '1000');
    await user.click(screen.getByRole('button', { name: /Add EMI & Set Reminders/i }));

    // Verify singular pluralization (BUG-013)
    expect(screen.getByText('1 Active Loan')).toBeInTheDocument();

    // Pay Now once
    await user.click(screen.getByRole('button', { name: /Pay Now/i }));
    expect(screen.getByText('1 of 12 months paid (8%)')).toBeInTheDocument();

    // BUG-001: Pay Now is replaced by disabled Paid + explicit Advance Pay
    const paidBtn = screen.getByRole('button', { name: /^Paid$/i });
    expect(paidBtn).toBeDisabled();
    expect(screen.getByRole('button', { name: /Advance Pay/i })).toBeInTheDocument();

    // Navigate to Income & Expenses and delete the generated EMI expense
    await user.click(screen.getByRole('button', { name: /Income & Expenses/i }));
    expect(screen.getByText('EMI: Test Loan')).toBeInTheDocument();

    // BUG-006: Clicking Delete opens ConfirmModal mentioning EMI reversal
    await user.click(screen.getByTitle('Delete transaction'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/reverse the linked EMI installment/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /^Delete$/i }));

    // Return to EMI Tracker — BUG-002: tenure reversed back to 0 of 12 paid and Pay Now re-enabled
    await user.click(screen.getByRole('button', { name: /EMI Tracker/i }));
    expect(screen.getByText('0 of 12 months paid (0%)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pay Now/i })).toBeEnabled();
  });

  it('BUG-003 & BUG-007 & BUG-004: Debt preserves balance > original, moves paid-off debts out of Active, and Dashboard includes EMI principal', async () => {
    const user = userEvent.setup();
    render(<App />);

    // 1. Add an EMI of ₹12,000 (12 * 1000)
    await user.click(screen.getByRole('button', { name: /EMI Tracker/i }));
    await user.click(screen.getByRole('button', { name: /Add EMI/i }));
    await user.type(screen.getByPlaceholderText('Car Loan EMI'), 'Bike EMI');
    await user.type(screen.getByPlaceholderText('12500'), '1000');
    await user.click(screen.getByRole('button', { name: /Add EMI & Set Reminders/i }));

    // 2. Add a Debt with original 5000 and outstanding 7000
    await user.click(screen.getByRole('button', { name: /Debt Manager/i }));
    await user.click(screen.getByRole('button', { name: /Add Debt/i }));
    await user.type(screen.getByPlaceholderText(/HDFC Credit Card/i), 'Card Balance');
    await user.type(screen.getByPlaceholderText('e.g., 100000'), '5000');
    await user.type(screen.getByPlaceholderText('e.g., 65000'), '7000');

    // BUG-003: Inline warning shown when outstanding > original
    expect(screen.getByText(/Outstanding balance exceeds original amount/i)).toBeInTheDocument();
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Add Debt/i }));

    // Saved verbatim as ₹7,000
    expect(screen.getAllByText(/₹7,000/).length).toBeGreaterThan(0);

    // 3. Pay off the ₹7,000 debt in full
    await user.click(screen.getByRole('button', { name: /Log Payment/i }));
    const payDialog = screen.getByRole('dialog');
    await user.click(within(payDialog).getByRole('button', { name: /Confirm Payment/i }));

    // BUG-007: Paid-off debt is no longer under Active Debts (0), moves to Paid Off (1)
    expect(screen.getByText('Payoff Order & Active Debts (0)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Paid Off \(1\)/i })).toBeInTheDocument();

    // BUG-004: Dashboard Total Outstanding Debt still reflects ₹12,000 from active Bike EMI
    await user.click(screen.getByRole('button', { name: /Dashboard/i }));
    expect(screen.getByText('Total Outstanding Debt')).toBeInTheDocument();
    expect(screen.getByText('1 active EMI')).toBeInTheDocument();
    expect(screen.getByText(/Debts: ₹0 · EMIs: ₹12,000/)).toBeInTheDocument();
  });

  it('BUG-008: Modal disables background via aria-hidden/inert and dismisses on Escape', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /Income & Expenses/i }));
    await user.click(screen.getAllByRole('button', { name: /Add Transaction/i })[0]);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(document.querySelector('.app-layout')).toHaveAttribute('aria-hidden', 'true');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.querySelector('.app-layout')).not.toHaveAttribute('aria-hidden');
  });

  it('BUG-011 & UI-010: Dashboard empty-state Add Transaction opens form directly, and filtered empty month shows clear filter', async () => {
    const user = userEvent.setup();
    render(<App />);

    // UI-010: Clicking Add Transaction from Dashboard empty state opens the modal directly
    await user.click(screen.getByRole('button', { name: /Add Transaction/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // Create a transaction in the current month
    await user.type(screen.getByPlaceholderText('0.00'), '500');
    await user.type(screen.getByPlaceholderText(/Monthly Salary/i), 'Coffee');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Add Transaction/i }));

    // Go back to Dashboard and filter to a different month
    await user.click(screen.getByRole('button', { name: /Dashboard/i }));
    await user.click(screen.getByRole('button', { name: /Filter dashboard by month/i }));
    // Pick a different month (e.g., Feb)
    const febBtn = screen.getByRole('button', { name: 'Feb' });
    await user.click(febBtn);

    expect(screen.getByText('No transactions for the selected period.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Show All Months/i }));
    expect(screen.getByText('Coffee')).toBeInTheDocument();
  });

  it('SEC-001: Settings rejects Google Sheets connection without a 16+ char API Secret Token', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /Settings/i }));
    await user.type(
      screen.getByPlaceholderText(/script\.google\.com/i),
      'https://script.google.com/macros/s/test/exec'
    );
    await user.click(screen.getByRole('button', { name: /Connect Google Sheet/i }));

    expect(
      screen.getByText(/Please enter your API Secret Token \(minimum 16 characters/i)
    ).toBeInTheDocument();
  });

  it('Budget Management: sets category budget, tracks actual expense, and displays overspending alert', async () => {
    const user = userEvent.setup();
    render(<App />);

    // 1. Add a ₹2,500 Food & Dining expense in current month
    await user.click(screen.getByRole('button', { name: /Income & Expenses/i }));
    await user.click(screen.getAllByRole('button', { name: /Add Transaction/i })[0]);
    await user.type(screen.getByPlaceholderText('0.00'), '2500');
    await user.type(screen.getByPlaceholderText(/Monthly Salary/i), 'Team Lunch');
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /Add Transaction/i })
    );

    // 2. Navigate to Budgets and set a ₹2,000 Food & Dining budget
    await user.click(screen.getByRole('button', { name: /Budgets/i }));
    await user.click(screen.getAllByRole('button', { name: /Set Budget/i })[0]);
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByPlaceholderText('e.g., 10000'), '2000');
    await user.click(within(dialog).getByRole('button', { name: /Set Budget/i }));

    // 3. Verify Overspending Alert banner & Overspent badge
    expect(screen.getByRole('alert')).toHaveTextContent(
      /Overspending Alert:.*Food & Dining exceeded by ₹500/i
    );
    expect(screen.getByText('Overspent by ₹500')).toBeInTheDocument();
  });

  it('Savings Goals: creates goal, tracks contribution progress, and reverses on linked tx delete', async () => {
    const user = userEvent.setup();
    render(<App />);

    // 1. Navigate to Savings Goals and create a Car goal of ₹1,20,000
    await user.click(screen.getByRole('button', { name: /Savings Goals/i }));
    await user.click(screen.getAllByRole('button', { name: /Add Goal/i })[0]);
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByPlaceholderText(/6-Month Emergency Fund/i), 'Dream Car');
    await user.selectOptions(within(dialog).getByLabelText(/Category/i), 'Car');
    await user.type(within(dialog).getByPlaceholderText('e.g., 300000'), '120000');
    await user.click(within(dialog).getByRole('button', { name: /Create Goal/i }));

    expect(screen.getByText('Dream Car')).toBeInTheDocument();
    expect(screen.getByText('0% saved · ₹1,20,000 remaining')).toBeInTheDocument();

    // 2. Add a ₹30,000 contribution
    await user.click(screen.getByRole('button', { name: /Add Contribution/i }));
    const contribDialog = screen.getByRole('dialog');
    const amountInput = within(contribDialog).getByLabelText(/Contribution Amount/i);
    await user.clear(amountInput);
    await user.type(amountInput, '30000');
    await user.click(within(contribDialog).getByRole('button', { name: /Save Contribution/i }));

    expect(screen.getByText('25% saved · ₹90,000 remaining')).toBeInTheDocument();

    // 3. Delete the linked Goal Contribution transaction -> reverses savedAmount back to ₹0
    await user.click(screen.getByRole('button', { name: /Income & Expenses/i }));
    expect(screen.getByText('Goal Contribution: Dream Car')).toBeInTheDocument();
    await user.click(screen.getByTitle('Delete transaction'));
    const confirmDialog = screen.getByRole('dialog');
    expect(within(confirmDialog).getByText(/deduct the contribution/i)).toBeInTheDocument();
    await user.click(within(confirmDialog).getByRole('button', { name: /^Delete$/i }));

    await user.click(screen.getByRole('button', { name: /Savings Goals/i }));
    expect(screen.getByText('0% saved · ₹1,20,000 remaining')).toBeInTheDocument();
  });

  it('Subscription & Bill Tracker: tracks bills, monthly/yearly totals, and marks paid to advance schedule', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /Bills & Subscriptions/i }));
    await user.click(screen.getAllByRole('button', { name: /^Add$/i })[0]);

    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByPlaceholderText(/House Rent, Fiber Internet/i), 'Fiber Internet');
    await user.selectOptions(within(dialog).getByLabelText(/Category/i), 'Internet');
    await user.type(within(dialog).getByPlaceholderText('e.g., 1500'), '1000');
    await user.click(within(dialog).getByRole('button', { name: /Add Bill/i }));

    // Monthly & Yearly commitment banner updated
    expect(screen.getByText('1 active bill')).toBeInTheDocument();
    expect(screen.getByText(/₹12,000 \/ yr/)).toBeInTheDocument();

    // Mark Paid advances cycle and logs linked expense
    await user.click(screen.getByRole('button', { name: /Mark Paid & Advance Cycle/i }));
    expect(screen.getByText('x1')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Income & Expenses/i }));
    expect(screen.getByText('Internet: Fiber Internet')).toBeInTheDocument();
  });

  it('Advanced EMI: displays EMI-to-income ratio and opens Schedule, Interest Savings, Foreclosure & History modal', async () => {
    const user = userEvent.setup();
    render(<App />);

    // 1. Add ₹50,000 Income in current month
    await user.click(screen.getByRole('button', { name: /Income & Expenses/i }));
    await user.click(screen.getAllByRole('button', { name: /Add Transaction/i })[0]);
    const txDialog = screen.getByRole('dialog');
    await user.selectOptions(within(txDialog).getByLabelText(/Type/i), 'Income');
    await user.type(within(txDialog).getByPlaceholderText('0.00'), '50000');
    await user.click(within(txDialog).getByRole('button', { name: /Add Transaction/i }));

    // 2. Add a ₹10,000/mo EMI at 12% APR (20% of income)
    await user.click(screen.getByRole('button', { name: /EMI Tracker/i }));
    await user.click(screen.getByRole('button', { name: /Add EMI/i }));
    const emiDialog = screen.getByRole('dialog');
    await user.type(within(emiDialog).getByPlaceholderText('Car Loan EMI'), 'Auto Loan');
    await user.type(within(emiDialog).getByPlaceholderText('12500'), '10000');
    const rateInput = within(emiDialog).getByPlaceholderText('8.5');
    await user.clear(rateInput);
    await user.type(rateInput, '12');
    await user.click(within(emiDialog).getByRole('button', { name: /Add EMI & Set Reminders/i }));

    // Verify EMI-to-income ratio pill
    expect(screen.getByText('20% of income')).toBeInTheDocument();

    // 3. Open Schedule & Analytics modal
    await user.click(screen.getByRole('button', { name: /Schedule/i }));
    const detailDialog = screen.getByRole('dialog');
    expect(within(detailDialog).getByText(/Auto Loan — Schedule & Analytics/i)).toBeInTheDocument();
    expect(within(detailDialog).getByText(/Remaining Principal/i)).toBeInTheDocument();

    // Switch to Foreclosure Calculator tab
    await user.click(within(detailDialog).getByRole('button', { name: /Foreclosure Calculator/i }));
    expect(within(detailDialog).getByText(/Total Payable Today/i)).toBeInTheDocument();

    // Switch to Interest Savings & Prepay tab
    await user.click(within(detailDialog).getByRole('button', { name: /Interest Savings & Prepay/i }));
    expect(within(detailDialog).getByText(/Months Saved/i)).toBeInTheDocument();
  });

  it('Financial Simulator: runs loan calculation, saves/duplicates/deletes scenarios without mutating actual records', async () => {
    const user = userEvent.setup();
    render(<App />);

    // 1. Add ₹80,000 Income in Income & Expenses
    await user.click(screen.getByRole('button', { name: /Income & Expenses/i }));
    await user.click(screen.getAllByRole('button', { name: /Add Transaction/i })[0]);
    const txDialog = screen.getByRole('dialog');
    await user.selectOptions(within(txDialog).getByLabelText(/Type/i), 'Income');
    await user.type(within(txDialog).getByPlaceholderText('0.00'), '80000');
    await user.click(within(txDialog).getByRole('button', { name: /Add Transaction/i }));

    // 2. Navigate to Financial Simulator
    await user.click(screen.getByRole('button', { name: /Financial Simulator/i }));
    expect(screen.getByText(/Sandbox Planning Mode/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Monthly Income')).toHaveValue(80000);

    // 3. Apply calculated Loan EMI to simulation
    await user.click(screen.getByRole('button', { name: /Include .* EMI in Simulation/i }));
    expect(screen.getByLabelText('Proposed New EMI').value).not.toBe('0');

    // 4. Save Scenario
    await user.click(screen.getByRole('button', { name: /^Save Scenario$/i }));
    const saveDialog = screen.getByRole('dialog');
    const nameInput = within(saveDialog).getByPlaceholderText(/New Car Purchase 2027/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Car Plan 2027');
    await user.click(within(saveDialog).getByRole('button', { name: /^Save Scenario$/i }));

    expect(screen.getAllByText('Car Plan 2027').length).toBeGreaterThanOrEqual(2);

    // 5. Duplicate and Delete scenario with confirmation
    await user.click(screen.getByRole('button', { name: /Duplicate Car Plan 2027/i }));
    expect(screen.getByText('Car Plan 2027 (Copy)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Delete Car Plan 2027 \(Copy\)/i }));
    const delDialog = screen.getByRole('dialog');
    await user.click(within(delDialog).getByRole('button', { name: /Delete Scenario/i }));
    expect(screen.queryByText('Car Plan 2027 (Copy)')).not.toBeInTheDocument();

    // 6. Verify actual EMI Tracker still has 0 EMIs (simulation never mutated real records)
    await user.click(screen.getByRole('button', { name: /EMI Tracker/i }));
    expect(screen.getByText('0 Active Loans')).toBeInTheDocument();
  });
});
