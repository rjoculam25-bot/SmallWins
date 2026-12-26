const PageMoney = (() => {
  const CATEGORIES = ['Food', 'Transport', 'Bills', 'Shopping', 'Health', 'Entertainment', 'Salary', 'Freelance', 'Other'];
  let range = 'month';
  const ICON = { Food: 'utensils', Transport: 'bus', Bills: 'receipt', Shopping: 'shopping-bag', Health: 'heart-pulse', Entertainment: 'film', Salary: 'briefcase', Freelance: 'laptop', Other: 'package' };
  const icon = (c) => Icons.get(ICON[c] || ICON.Other);

  async function render(el) {
    const date = AppState.date;
    const [{ expenses, budget }, summary, cashflow, savingsFunds, recurringIncome] = await Promise.all([
      Api.get(`/money?date=${date}`),
      Api.get(`/money/summary?date=${date}&range=${range}`),
      Api.get(`/money/cashflow?date=${date}`),
      Api.get('/savings'),
      Api.get('/recurring-income').catch(() => ({ income: [] })),
    ]);

    el.innerHTML = template(date, expenses, budget, summary, cashflow, savingsFunds, recurringIncome.income || []);
    wire(el, date);
  }

  function template(date, expenses, budget, summary, cashflow, savingsFunds, recurringIncome = []) {
    const spent = Number(summary.expenses || 0);
    const income = Number(summary.income || 0);
    const net = Number(summary.net || 0);
    const scopeTotals = {
      personal: { income: 0, expense: 0 },
      business: { income: 0, expense: 0 },
    };
    (summary.transactions || []).forEach((transaction) => {
      const scope = transaction.scope === 'business' ? 'business' : 'personal';
      const kind = transaction.kind === 'income' ? 'income' : 'expense';
      scopeTotals[scope][kind] += Number(transaction.amount || 0);
    });
    const allowance = cashflow.allowance ? Number(cashflow.allowance.amount) : null;
    const monthIncome = Number(cashflow.income || 0);
    const monthSpent = Number(cashflow.expenses || 0);
    const reservedBills = Number(cashflow.reserved || 0);
    const monthRemaining = cashflow.balance;
    const monthKey = `${date.slice(0, 7)}-01`;
    const limit = budget ? Number(budget.daily_limit) : null;
    const pct = limit ? Math.min(100, Math.round((expenses.filter((e) => e.kind === 'expense').reduce((s, e) => s + Number(e.amount), 0) / limit) * 100)) : 0;
    const overBudget = limit != null && expenses.filter((e) => e.kind === 'expense').reduce((s, e) => s + Number(e.amount), 0) > limit;

    const daySpent = expenses.filter((e) => e.kind === 'expense').reduce((sum, e) => sum + Number(e.amount), 0);
    const ringColor = overBudget ? 'var(--needs-work)' : pct > 80 ? 'var(--fair)' : 'var(--money)';
    const transactionSuggestions = [
      ...expenses.map((expense) => expense.title),
      ...(cashflow.bills || []).map((bill) => bill.title),
      'Coffee',
      'Groceries',
      'Public transport',
    ];
    const billSuggestions = [
      ...(cashflow.bills || []).map((bill) => bill.title),
      'Rent',
      'Electricity',
      'Internet',
    ];
    const incomeSuggestions = [
      ...expenses.filter((entry) => entry.kind === 'income').map((entry) => entry.title),
      'Freelance work',
      'Extra shift',
      'Sold an item',
    ];
    const heroHtml = limit ? `
      <div class="panel money-hero">
        <div class="score-ring animated" data-pct="${pct}" style="--c:${ringColor}; --p:0"><div class="ring-num"><span class="pct">${pct}</span><span class="pct-sym">%</span></div></div>
        <div>
          <p class="rating-sub" style="margin:0">${overBudget ? 'Over budget by' : 'Left to spend'}</p>
          <p class="hero-amount" style="color:${overBudget ? 'var(--needs-work)' : 'var(--text)'}">₱${formatMoney(Math.abs(limit - daySpent))}</p>
          <p class="rating-sub" style="margin:0">₱${formatMoney(daySpent)} of ₱${formatMoney(limit)} today</p>
        </div>
      </div>` : `
      <div class="panel money-hero">
        <div class="score-ring" style="background:conic-gradient(var(--nodata) 0 100%)"><div class="ring-num"><span class="pct">—</span></div></div>
        <div>
          <p class="hero-amount" style="font-size:20px">Set a daily limit</p>
          <p class="rating-sub" style="margin:2px 0 8px">Use a limit as a guide for today’s spending, not a judgment.</p>
          <button class="btn btn-primary btn-sm" type="button" data-open-budget>Set limit</button>
        </div>
      </div>`;
    const catTotal = (summary.categories || []).reduce((sum, c) => sum + Number(c.total || 0), 0) || 1;

    return `
      <div class="week-host"></div>

      ${heroHtml}
      <div class="money-cards-host"></div>

      <div class="panel panel-accent cashflow-panel" style="--accent:var(--money)">
        <div class="panel-title">
          <h3>Monthly allowance</h3>
          <span class="count">${DateUtil.label(monthKey)}</span>
        </div>
        <p class="meta">Your estimate of money available this month. This guide carries forward until you change it.</p>
        ${allowance == null ? `
          <p class="cashflow-notice">No monthly allowance set yet. You can still log expenses and income; add an allowance to see how much you have left.</p>
        ` : `
          <div class="cashflow-balance ${monthRemaining < 0 ? 'is-over' : ''}">
            <span>${monthRemaining < 0 ? 'Over allowance by' : 'Available balance'}</span>
            <strong>₱${formatMoney(Math.abs(monthRemaining))}</strong>
          </div>
        `}
        <div class="cashflow-stats">
          <span>Allowance <strong>${allowance == null ? 'Not set' : `₱${formatMoney(allowance)}`}</strong></span>
          <span>Income <strong>+₱${formatMoney(monthIncome)}</strong></span>
          <span>Spent <strong>-₱${formatMoney(monthSpent)}</strong></span>
          <span>Unpaid bills reserved <strong>-₱${formatMoney(reservedBills)}</strong></span>
        </div>
        <button class="btn btn-primary btn-sm" type="button" data-open-allowance>${allowance == null ? 'Set monthly allowance' : 'Update monthly allowance'}</button>
        <form class="add-form" id="allowance-form" hidden>
          <section data-form-step>
            <label for="allowance-input">How much for this month?</label>
            ${UI.suggestionButtons('allowance-input', 'Allowance', ['5000', '10000', '15000', '20000', '30000'])}
            <input type="number" id="allowance-input" placeholder="Or type an amount" min="0" max="9999999999.99" step="0.01" value="${allowance ?? ''}" aria-label="Monthly allowance">
            <button type="submit" class="btn btn-primary btn-sm">${allowance == null ? 'Set allowance' : 'Update'}</button>
          </section>
        </form>
      </div>

      ${savingsHtml(savingsFunds, date)}

      <div class="money-reports">
      ${monthlyReviewHtml(cashflow, allowance, monthIncome)}
      <div class="tabs money-tabs">
        ${['day', 'week', 'month', 'year'].map((period) => `<div class="tab ${period === range ? 'active' : ''}" data-range="${period}">${period === 'day' ? 'Daily' : period === 'week' ? 'Weekly' : period === 'month' ? 'Monthly' : 'Yearly'}</div>`).join('')}
      </div>

      <div class="finance-shell">
        <div class="finance-summary-grid">
          <div class="finance-card finance-income">
            <span class="finance-label">Income</span>
            <strong>₱${formatMoney(income)}</strong>
          </div>
          <div class="finance-card finance-spend">
            <span class="finance-label">Spent</span>
            <strong>₱${formatMoney(spent)}</strong>
          </div>
          <div class="finance-card finance-net">
            <span class="finance-label">Net</span>
            <strong>₱${formatMoney(net)}</strong>
          </div>
          <div class="finance-card finance-rate">
            <span class="finance-label">Savings rate</span>
            <strong>${summary.savingsRate ?? 0}%</strong>
          </div>
        </div>
        <div class="money-scope-summary" aria-label="Personal and business totals">
          ${['personal', 'business'].map((scope) => `
            <div class="money-scope-card">
              <strong>${scope === 'personal' ? 'Personal' : 'Business'}</strong>
              <span>Spent ₱${formatMoney(scopeTotals[scope].expense)}</span>
              <span>Income ₱${formatMoney(scopeTotals[scope].income)}</span>
            </div>
          `).join('')}
        </div>

        <div class="panel panel-accent" style="--accent:var(--money)">
          <div class="panel-title">
            <h3>${labelForRange(range)} snapshot</h3>
            <span class="count">Avg/day ₱${formatMoney(summary.averageDailySpend || 0)}</span>
          </div>
          <div class="money-trend">
            ${(summary.trend || []).slice(-7).map((point) => {
              const max = Math.max(1, ...((summary.trend || []).map((p) => Math.max(Number(p.expense || 0), Number(p.income || 0)))));
              const height = Math.max(12, (Math.max(Number(point.expense || 0), Number(point.income || 0)) / max) * 100);
              const label = point.date.slice(5).replace('-', '/');
              return `
                <div class="money-trend-item">
                  <div class="money-bar-group">
                    <span class="money-bar income" style="height:${Math.max(18, (Number(point.income || 0) / max) * 100)}%"></span>
                    <span class="money-bar expense" style="height:${Math.max(18, (Number(point.expense || 0) / max) * 100)}%"></span>
                  </div>
                  <small>${label}</small>
                </div>
              `;
            }).join('') || '<p class="empty-state">No entries recorded for this period yet. Add them whenever you want a clearer picture.</p>'}
          </div>
        </div>

        <div class="panel panel-accent" style="--accent:var(--money)">
          <div class="panel-title">
            <h3>Category breakdown</h3>
            <span class="count">${(summary.categories || []).length} categories</span>
          </div>
          ${(summary.categories || []).length ? summary.categories.map((cat) => `
            <div class="category-row">
              <div class="grow">
                <div class="title">${icon(cat.category)} ${escapeHtml(cat.category)} <small class="cat-share">${Math.round((Number(cat.total) / catTotal) * 100)}%</small></div>
                <div class="mini-progress-track" style="margin-top:6px"><div class="mini-progress-fill" style="width:${Math.round((Number(cat.total) / catTotal) * 100)}%; background:var(--money)"></div></div>
              </div>
              <span class="pts-chip" style="color:var(--needs-work)">₱${formatMoney(cat.total)}</span>
            </div>
          `).join('') : '<p class="empty-state">Your categories will appear here as you log transactions.</p>'}
        </div>

      </div>
      </div>
        <div class="panel panel-accent transactions-panel" style="--accent:var(--money)">
          <div class="panel-title">
            <h3>Transactions</h3>
            <span class="count">${expenses.length} entries</span>
          </div>
          ${expenses.length ? expenses.map(expenseRow).join('') : '<p class="empty-state">No transactions recorded for this day. Add an entry whenever it’s useful.</p>'}
          <button type="button" class="btn btn-primary btn-sm" data-open-transaction>Add transaction</button>
          <form class="add-form" id="expense-form" hidden>
            <section data-form-step>
              <label for="exp-kind">Money out or in?</label>
              <select id="exp-kind" aria-label="Entry type">
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
              <label for="exp-scope">Personal or business?</label>
              <select id="exp-scope" aria-label="Transaction use"><option value="personal">Personal</option><option value="business">Business</option></select>
            </section>
            <section data-form-step>
              <label for="exp-category">Choose a category</label>
              <select id="exp-category" aria-label="Transaction category">${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select>
            </section>
            <section data-form-step>
              <label for="exp-title">What was it?</label>
              <input type="text" id="exp-title" list="suggestions-exp-title" placeholder="Type your own" aria-label="Transaction name" required maxlength="140">
              ${UI.suggestions('exp-title', 'Transaction name', transactionSuggestions)}
            </section>
            <section data-form-step>
              <label for="exp-amount">How much?</label>
              <input type="number" id="exp-amount" placeholder="Amount in ₱" aria-label="Amount in Philippine pesos" min="0" step="0.01" required>
              ${UI.suggestionButtons('exp-amount', 'Amount', ['50', '100', '200', '500', '1000'])}
              <button type="submit" class="btn btn-primary btn-sm">Save transaction</button>
            </section>
          </form>
        </div>
        <div class="panel panel-accent guard-panel card-source" style="--accent:var(--money)">
          <div class="panel-title">
            <h3>Spending guard</h3>
            <span class="count">${limit ? `Budget: ₱${formatMoney(limit)}` : 'No budget set'}</span>
          </div>
          <p class="meta">A daily spending guide. It does not change your monthly allowance or stop you from logging a purchase.</p>
          ${limit == null ? '' : '<button class="btn btn-primary btn-sm" type="button" data-open-budget>Update daily limit</button>'}
          <form class="add-form" id="budget-form" hidden>
            <section data-form-step>
              <label for="budget-input">Spending limit for today</label>
              ${UI.suggestionButtons('budget-input', 'Daily limit', ['100', '200', '300', '500', '1000'])}
              <input type="number" id="budget-input" placeholder="Or type an amount" min="0" step="0.01" value="${limit ?? ''}">
              <button type="submit" class="btn btn-primary btn-sm">Save</button>
            </section>
          </form>
        </div>

        <div class="panel panel-accent recurring-income-panel" style="--accent:var(--excellent)">
          <div class="panel-title">
            <h3>Recurring income</h3>
            <span class="count">${recurringIncome.length} saved</span>
          </div>
          <p class="rating-sub" style="margin:0 0 10px">Plan expected income; it becomes spending cash only when you record it as an actual income transaction.</p>
          ${recurringIncome.length ? recurringIncome.map((item) => `
            <div class="list-item" data-recurring-income="${item.id}">
              <div class="grow">
                <div class="title">${escapeHtml(item.title)}</div>
                <div class="meta">Day ${item.due_day} · ${escapeHtml(item.category)} · ${item.status}</div>
              </div>
              <strong>₱${formatMoney(item.amount)}</strong>
              <button type="button" class="icon-x" data-delete-recurring-income="${item.id}" aria-label="Delete recurring income: ${escapeHtml(item.title)}">✕</button>
            </div>`).join('') : '<p class="empty-state">No recurring income is planned yet.</p>'}
          <button type="button" class="btn btn-primary btn-sm" id="open-recurring-income">Add recurring income</button>
          <form class="add-form" id="recurring-income-form" hidden>
            <section data-form-step>
              <label for="recurring-income-title">Income source</label>
              <input type="text" id="recurring-income-title" maxlength="140" required placeholder="Salary, freelance, allowance">
            </section>
            <section data-form-step>
              <label for="recurring-income-amount">Expected amount</label>
              <input type="number" id="recurring-income-amount" min="0.01" step="0.01" required>
            </section>
            <section data-form-step>
              <label for="recurring-income-day">Which day is it usually received?</label>
              <input type="number" id="recurring-income-day" min="1" max="31" step="1" required>
              <button type="submit" class="btn btn-primary btn-sm">Save recurring income</button>
            </section>
          </form>
        </div>

        <div class="panel panel-accent bills-panel" style="--accent:var(--money)">
          <div class="panel-title">
            <h3>Recurring monthly bills</h3>
            <span class="count">${cashflow.bills.length} saved</span>
          </div>
          <p class="rating-sub" style="margin:0 0 10px">Bills are forecasts until you mark them paid. Only marked payments become expenses. Inactive or finished bills stop generating future due items; past payments remain in your history.</p>
          ${cashflow.bills.length ? cashflow.bills.map(billRow).join('') : '<p class="empty-state">Add bills like Wi-Fi, utilities, or subscriptions to plan for them.</p>'}
          <div class="bill-occurrences">
            <div class="section-label">This month’s bills</div>
            ${cashflow.occurrences.length ? cashflow.occurrences.map(billOccurrenceRow).join('') : '<p class="empty-state">No bill payments are scheduled for this month.</p>'}
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-open-bill>Add monthly bill</button>
          <form class="add-form" id="bill-form" hidden>
            <input type="hidden" id="bill-id">
            <section data-form-step>
              <label for="bill-title">Which bill?</label>
              <input type="text" id="bill-title" list="suggestions-bill-title" placeholder="Type your own" aria-label="Bill name" required maxlength="140">
              ${UI.suggestions('bill-title', 'Bill name', billSuggestions)}
            </section>
            <section data-form-step>
              <label for="bill-amount">How much each month?</label>
              <input type="number" id="bill-amount" placeholder="₱ amount" aria-label="Bill amount in Philippine pesos" min="0.01" max="9999999999.99" step="0.01" required>
              ${UI.suggestionButtons('bill-amount', 'Bill amount', ['200', '500', '1000', '1500', '3000'])}
            </section>
            <section data-form-step>
              <label for="bill-due-day">Which day of the month is it due?</label>
              ${UI.suggestionButtons('bill-due-day', 'Due day', ['1', '5', '10', '15', '30'])}
              <input type="number" id="bill-due-day" placeholder="Due day (1–31)" aria-label="Day of the month the bill is due" min="1" max="31" step="1" required>
            </section>
            <section data-form-step>
              <label for="bill-category">Category</label>
              <select id="bill-category" aria-label="Bill category">${CATEGORIES.filter((category) => !['Salary', 'Freelance'].includes(category)).map((category) => `<option ${category === 'Bills' ? 'selected' : ''}>${category}</option>`).join('')}</select>
            </section>
            <section data-form-step>
              <label for="bill-scope">Use for</label>
              <select id="bill-scope" aria-label="Bill use"><option value="personal">Personal</option><option value="business">Business</option></select>
              <label for="bill-status">Status</label>
              <select id="bill-status" aria-label="Bill status">
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="finished">Finished</option>
              </select>
              <div class="row">
                <button type="submit" class="btn btn-primary btn-sm" id="bill-save">Save bill</button>
                <button type="button" class="btn btn-ghost btn-sm hidden" id="bill-cancel">Cancel</button>
              </div>
            </section>
          </form>
        </div>

        <div class="panel panel-accent side-income-panel card-source" style="--accent:var(--excellent)">
          <div class="panel-title"><h3>Side-hustle income</h3></div>
          <p class="rating-sub" style="margin:0 0 10px">Log a one-time earning on the day you receive it. It adds to that month’s available cash.</p>
          <button type="button" class="btn btn-primary btn-sm" data-open-side-income>Log income</button>
          <form class="add-form" id="side-income-form" hidden>
            <section data-form-step>
              <label for="side-income-title">What did you earn from?</label>
              <input type="text" id="side-income-title" list="suggestions-side-income-title" placeholder="Type your own" aria-label="Income source" required maxlength="140">
              ${UI.suggestions('side-income-title', 'Income source', incomeSuggestions)}
            </section>
            <section data-form-step>
              <label for="side-income-amount">How much?</label>
              <input type="number" id="side-income-amount" placeholder="₱ amount" aria-label="Income amount in Philippine pesos" min="0.01" max="9999999999.99" step="0.01" required>
              ${UI.suggestionButtons('side-income-amount', 'Income amount', ['100', '500', '1000', '2000', '5000'])}
            </section>
            <section data-form-step>
              <label for="side-income-scope">Income for</label>
              <select id="side-income-scope" aria-label="Income use"><option value="personal">Personal</option><option value="business">Business</option></select>
              <label for="side-income-date">When?</label>
              <input type="date" id="side-income-date" value="${date}" required aria-label="Earning date">
              <button type="submit" class="btn btn-primary btn-sm">Add earning</button>
            </section>
          </form>
        </div>

    `;
  }

  function expenseRow(e) {
    const isIncome = e.kind === 'income';
    return `
      <div class="list-item">
        <div class="grow" data-edit="${e.id}" data-title="${escapeHtml(e.title)}" data-amount="${e.amount}" data-kind="${e.kind}">
          <div class="title">${icon(e.category)} ${escapeHtml(e.title)}</div>
          <div class="meta">${escapeHtml(e.category || 'Other')} · ${e.scope === 'business' ? 'Business' : 'Personal'} · ${DateUtil.label(String(e.expense_date || AppState.date).slice(0, 10))}</div>
        </div>
        <span class="pts-chip" style="color:${isIncome ? 'var(--excellent)' : 'var(--needs-work)'}">
          ${isIncome ? '+' : '-'}₱${Number(e.amount).toFixed(2)}
        </span>
        <button class="icon-x" data-del="${e.id}">✕</button>
      </div>
    `;
  }

  function billRow(bill) {
    return `
      <div class="bill-row">
        <div class="grow">
          <div class="title">${escapeHtml(bill.title)} <span class="pts-chip">₱${formatMoney(bill.amount)}/mo</span></div>
          <div class="meta">${escapeHtml(bill.category)} · ${bill.scope === 'business' ? 'Business' : 'Personal'} · Due day ${bill.due_day} · Starts ${DateUtil.label(bill.start_month)}</div>
        </div>
        <select data-bill-status="${bill.id}" aria-label="${escapeHtml(bill.title)} status">
          ${['active', 'inactive', 'finished'].map((status) => `<option value="${status}" ${bill.status === status ? 'selected' : ''}>${status[0].toUpperCase() + status.slice(1)}</option>`).join('')}
        </select>
        <button type="button" class="btn btn-ghost btn-sm" data-bill-edit="${bill.id}" data-title="${escapeHtml(bill.title)}" data-category="${escapeHtml(bill.category)}" data-scope="${escapeHtml(bill.scope || 'personal')}" data-amount="${bill.amount}" data-due-day="${bill.due_day}" data-status="${bill.status}" aria-label="Edit ${escapeHtml(bill.title)}">Edit</button>
      </div>
    `;
  }

  function billOccurrenceRow(occurrence) {
    const paid = occurrence.status === 'paid';
    return `
      <div class="bill-occurrence-row">
        <div class="grow">
          <div class="title">${escapeHtml(occurrence.title)} <span class="pts-chip">${paid ? 'Paid' : 'Unpaid'}</span></div>
          <div class="meta">${occurrence.scope === 'business' ? 'Business' : 'Personal'} · Due ${DateUtil.label(occurrence.due_date)} · ${paid ? `Paid ${DateUtil.label(String(occurrence.paid_at).slice(0, 10))}` : 'Reserved from available balance'}</div>
        </div>
        <strong class="bill-occurrence-amount">₱${formatMoney(occurrence.amount)}</strong>
        <button type="button" class="btn btn-ghost btn-sm" data-bill-payment="${occurrence.bill_id}" data-bill-month="${occurrence.bill_month}" data-paid="${paid}">
          ${paid ? 'Undo payment' : 'Mark paid'}
        </button>
      </div>
    `;
  }

  function monthlyReviewHtml(cashflow, allowance, income) {
    const breakdown = cashflow.breakdown || [];
    const topCategories = breakdown.slice(0, 3);
    const available = allowance === null ? null : allowance + income;
    const projectionText = available === null
      ? 'Set an allowance to compare this spending pace with your monthly funds.'
      : cashflow.projectedRemaining < 0
        ? `At this pace, month-end spending may exceed allowance and income by ₱${formatMoney(Math.abs(cashflow.projectedRemaining))}.`
        : `At this pace, about ₱${formatMoney(cashflow.projectedRemaining)} may remain after bills and savings set aside.`;
    return `
      <div class="panel monthly-review-panel">
        <div class="panel-title">
          <h3>Monthly money review</h3>
          <span class="count">As of ${DateUtil.label(cashflow.through)}</span>
        </div>
        <p class="rating-sub" style="margin:0 0 10px">A gentle estimate from spending so far, not a judgment or a guarantee.</p>
        <div class="cashflow-stats">
          <span>Everyday spending <strong>₱${formatMoney(cashflow.variableExpenses)}</strong></span>
          <span>Bills paid <strong>₱${formatMoney(cashflow.paidBills)}</strong></span>
          <span>Bills unpaid <strong>₱${formatMoney(cashflow.reserved)}</strong></span>
          <span>Added to savings <strong>₱${formatMoney(cashflow.savingsContributions || 0)}</strong></span>
          <span>Withdrawn from savings <strong>₱${formatMoney(cashflow.savingsWithdrawals || 0)}</strong></span>
        </div>
        <div class="weekly-suggestion"><strong>At your current pace</strong><p>${escapeHtml(projectionText)}</p></div>
        ${topCategories.length ? `<div class="monthly-review-categories"><span class="meta">Top spending categories</span>${topCategories.map((item) => `
          <div class="review-highlight"><span>${escapeHtml(item.category || 'Other')}</span><strong>₱${formatMoney(item.total)}</strong></div>
        `).join('')}</div>` : '<p class="empty-state">Log a few expenses to see spending patterns here.</p>'}
      </div>
    `;
  }

  function savingsHtml(funds, date) {
    const suggestions = [
      ...funds.map((fund) => fund.title),
      'Emergency fund',
      'Travel fund',
      'New computer',
    ];
    return `
      <div class="panel panel-accent savings-panel" style="--accent:var(--excellent)">
        <div class="panel-title">
          <h3>Savings goals &amp; sinking funds</h3>
          <span class="count">${funds.length} saved</span>
        </div>
        <p class="rating-sub" style="margin:0 0 10px">Set aside money for goals and irregular expenses. Contributions reduce this month’s available cash without being counted as spending; withdrawals return to available cash.</p>
        ${funds.length ? funds.map(savingsFundRow).join('') : '<p class="empty-state">Create a fund for an emergency cushion, travel, annual fees, or another goal.</p>'}
        <button type="button" class="btn btn-primary btn-sm" data-open-savings-fund>Create savings fund</button>
        <form class="add-form" id="savings-fund-form" hidden>
          <section data-form-step>
            <label for="savings-fund-title">What are you saving for?</label>
            <input id="savings-fund-title" type="text" list="suggestions-savings-fund-title" required maxlength="140" placeholder="Type your own" aria-label="Savings goal name">
            ${UI.suggestions('savings-fund-title', 'Savings goal name', suggestions)}
          </section>
          <section data-form-step>
            <label for="savings-fund-target">Target amount</label>
            <input id="savings-fund-target" type="number" min="0.01" max="9999999999.99" step="0.01" required placeholder="Target amount" aria-label="Savings target in Philippine pesos">
            ${UI.suggestionButtons('savings-fund-target', 'Target', ['1000', '5000', '10000', '25000', '50000'])}
            <button type="submit" class="btn btn-primary btn-sm">Save savings fund</button>
          </section>
        </form>
        <p class="meta">Fund activity uses the selected date: ${DateUtil.label(date)}.</p>
      </div>
    `;
  }

  function savingsFundRow(fund) {
    const saved = Number(fund.saved_amount || 0);
    const target = Number(fund.target_amount);
    const percent = target > 0 ? Math.min(100, Math.round(saved / target * 100)) : 0;
    return `
      <div class="savings-fund-row">
        <div class="savings-fund-heading">
          <div class="grow">
            <div class="title">${escapeHtml(fund.title)} <span class="pts-chip">${escapeHtml(fund.status)}</span></div>
            <div class="meta">₱${formatMoney(saved)} of ₱${formatMoney(target)} · ${percent}%</div>
          </div>
          <select data-savings-status="${fund.id}" aria-label="${escapeHtml(fund.title)} status">
            ${['active', 'paused', 'completed'].map((status) => `<option value="${status}" ${fund.status === status ? 'selected' : ''}>${status[0].toUpperCase() + status.slice(1)}</option>`).join('')}
          </select>
          <button type="button" class="btn btn-ghost btn-sm" data-savings-edit="${fund.id}" data-title="${escapeHtml(fund.title)}" data-target="${fund.target_amount}">Edit</button>
        </div>
        <div class="mini-progress-track"><div class="mini-progress-fill" style="width:${percent}%; background:var(--excellent)"></div></div>
        <div class="row savings-fund-actions">
          <button type="button" class="btn btn-primary btn-sm" data-savings-action="save" data-fund-id="${fund.id}" ${fund.status === 'active' ? '' : 'disabled'}>Set aside</button>
          <button type="button" class="btn btn-ghost btn-sm" data-savings-action="withdraw" data-fund-id="${fund.id}" ${saved > 0 ? '' : 'disabled'}>Withdraw</button>
        </div>
      </div>
    `;
  }

  function wire(el, date) {
    WeekStrip.attach(el.querySelector('.week-host'), 'money', date, null, (next) => {
      AppState.date = next;
      render(el);
    });

    el.querySelectorAll('[data-range]').forEach((tab) => {
      tab.addEventListener('click', () => {
        range = tab.dataset.range;
        render(el);
      });
    });

    const recurringIncomeForm = el.querySelector('#recurring-income-form');
    const openRecurringIncome = el.querySelector('#open-recurring-income');
    let recurringIncomeDialog;
    if (openRecurringIncome && recurringIncomeForm) {
      openRecurringIncome.addEventListener('click', () => {
        recurringIncomeDialog = UI.showForm(recurringIncomeForm, 'Add recurring income');
      });
      recurringIncomeForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const title = recurringIncomeForm.querySelector('#recurring-income-title').value.trim();
        const amount = Number(recurringIncomeForm.querySelector('#recurring-income-amount').value);
        const dueDay = Number(recurringIncomeForm.querySelector('#recurring-income-day').value);
        try {
          await Api.post('/recurring-income', { title, amount, due_day: dueDay, status: 'active' });
          recurringIncomeDialog?.close();
          UI.toast('Recurring income saved.', { kind: 'win' });
          render(el);
        } catch (error) {
          UI.alert(error.message);
        }
      });
    }
    el.querySelectorAll('[data-delete-recurring-income]').forEach((button) => {
      button.addEventListener('click', async () => {
        if (!await UI.confirm('Delete this recurring income? Past income transactions will remain.')) return;
        await Api.del(`/recurring-income/${button.dataset.deleteRecurringIncome}`);
        render(el);
      });
    });

    const budgetForm = el.querySelector('#budget-form');
    let budgetDialog;
    el.querySelectorAll('[data-open-budget]').forEach((button) => {
      button.addEventListener('click', () => {
        budgetDialog = UI.showForm(budgetForm, 'Set daily spending limit');
      });
    });
    budgetForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const val = budgetForm.querySelector('#budget-input').value;
      if (val === '') {
        UI.toast('Enter a daily spending limit.');
        return;
      }
      try {
        await Api.put('/money/budget', { budget_date: date, daily_limit: Number(val) });
        budgetDialog?.close();
        render(el);
      } catch (error) {
        UI.toast(error.message);
      }
    });

    const allowanceForm = el.querySelector('#allowance-form');
    let allowanceDialog;
    el.querySelector('[data-open-allowance]').addEventListener('click', () => {
      allowanceDialog = UI.showForm(allowanceForm, 'Set monthly allowance');
    });
    allowanceForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = allowanceForm.querySelector('#allowance-input');
      if (input.value === '') {
        UI.toast('Enter a monthly allowance amount.');
        return;
      }
      try {
        await Api.put('/money/allowance', { allowance_month: `${date.slice(0, 7)}-01`, amount: Number(input.value) });
        allowanceDialog?.close();
        render(el);
      } catch (error) {
        UI.toast(error.message);
      }
    });

    const savingsFundForm = el.querySelector('#savings-fund-form');
    let savingsFundDialog;
    el.querySelector('[data-open-savings-fund]').addEventListener('click', () => {
      savingsFundDialog = UI.showForm(savingsFundForm, 'Create savings fund');
    });
    savingsFundForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = savingsFundForm.querySelector('#savings-fund-title').value.trim();
      const target = Number(savingsFundForm.querySelector('#savings-fund-target').value);
      try {
        await Api.post('/savings', { title, target_amount: target });
        savingsFundDialog?.close();
        render(el);
      } catch (error) {
        UI.toast(error.message);
      }
    });
    el.querySelectorAll('[data-savings-edit]').forEach((button) => {
      button.addEventListener('click', async () => {
        try {
          const title = await UI.prompt('Edit savings fund name:', button.dataset.title);
          if (title === null || !title.trim()) return;
          const target = await UI.prompt('Edit target amount:', button.dataset.target);
          if (target === null || !Number.isFinite(Number(target)) || Number(target) <= 0) return;
          await Api.patch(`/savings/${button.dataset.savingsEdit}`, {
            title: title.trim(),
            target_amount: Number(target),
          });
          render(el);
        } catch (error) {
          UI.toast(error.message);
        }
      });
    });
    el.querySelectorAll('[data-savings-status]').forEach((select) => {
      select.addEventListener('change', async () => {
        try {
          await Api.patch(`/savings/${select.dataset.savingsStatus}`, { status: select.value });
          render(el);
        } catch (error) {
          UI.toast(error.message);
          render(el);
        }
      });
    });
    el.querySelectorAll('[data-savings-action]').forEach((button) => {
      button.addEventListener('click', async () => {
        const kind = button.dataset.savingsAction;
        try {
          const amount = await UI.prompt(`${kind === 'save' ? 'How much would you like to set aside?' : 'How much would you like to withdraw?'}`, '', ['100', '500', '1000', '2000']);
          if (amount === null) return;
          const value = Number(amount);
          if (!Number.isFinite(value) || value <= 0) {
            UI.toast('Enter a positive amount.');
            return;
          }
          await Api.post(`/savings/${button.dataset.fundId}/entries`, {
            entry_date: date,
            kind,
            amount: value,
          });
          render(el);
        } catch (error) {
          UI.toast(error.message);
        }
      });
    });

    const billForm = el.querySelector('#bill-form');
    let billDialog;
    const resetBillForm = () => {
      billForm.reset();
      billForm.querySelector('#bill-id').value = '';
      billForm.querySelector('#bill-scope').value = 'personal';
      billForm.querySelector('#bill-status').value = 'active';
      billForm.querySelector('#bill-save').textContent = 'Save bill';
      billForm.querySelector('#bill-cancel').classList.add('hidden');
    };
    el.querySelector('[data-open-bill]').addEventListener('click', () => {
      resetBillForm();
      billDialog = UI.showForm(billForm, 'Add monthly bill');
    });
    billForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const billId = billForm.querySelector('#bill-id').value;
      const body = {
        title: billForm.querySelector('#bill-title').value.trim(),
        category: billForm.querySelector('#bill-category').value,
        scope: billForm.querySelector('#bill-scope').value,
        amount: Number(billForm.querySelector('#bill-amount').value),
        due_day: Number(billForm.querySelector('#bill-due-day').value),
        status: billForm.querySelector('#bill-status').value,
      };
      try {
        if (billId) await Api.patch(`/money/bills/${billId}`, body);
        else await Api.post('/money/bills', body);
        billDialog?.close();
        resetBillForm();
        render(el);
      } catch (error) {
        UI.toast(error.message);
      }
    });
    billForm.querySelector('#bill-cancel').addEventListener('click', () => {
      resetBillForm();
      billDialog?.close();
    });
    el.querySelectorAll('[data-bill-edit]').forEach((button) => {
      button.addEventListener('click', () => {
        billForm.querySelector('#bill-id').value = button.dataset.billEdit;
        billForm.querySelector('#bill-title').value = button.dataset.title;
        billForm.querySelector('#bill-category').value = button.dataset.category;
        billForm.querySelector('#bill-scope').value = button.dataset.scope || 'personal';
        billForm.querySelector('#bill-amount').value = button.dataset.amount;
        billForm.querySelector('#bill-due-day').value = button.dataset.dueDay;
        billForm.querySelector('#bill-status').value = button.dataset.status;
        billForm.querySelector('#bill-save').textContent = 'Save bill changes';
        billForm.querySelector('#bill-cancel').classList.remove('hidden');
        billDialog = UI.showForm(billForm, 'Edit monthly bill');
      });
    });
    el.querySelectorAll('[data-bill-status]').forEach((select) => {
      select.addEventListener('change', async () => {
        try {
          await Api.patch(`/money/bills/${select.dataset.billStatus}`, { status: select.value });
          render(el);
        } catch (error) {
          UI.toast(error.message);
          render(el);
        }
      });
    });
    el.querySelectorAll('[data-bill-payment]').forEach((button) => {
      button.addEventListener('click', async () => {
        const billId = button.dataset.billPayment;
        const billMonth = button.dataset.billMonth;
        const paid = button.dataset.paid === 'true';
        try {
          if (paid) {
            if (!await UI.confirm('Undo this payment? The bill will be unpaid again and its expense will be removed.')) return;
            await Api.del(`/money/bills/${billId}/pay?month=${billMonth}`);
          } else {
            await Api.post(`/money/bills/${billId}/pay`, { bill_month: billMonth });
          }
          render(el);
        } catch (error) {
          UI.toast(error.message);
        }
      });
    });

    const sideIncomeForm = el.querySelector('#side-income-form');
    let sideIncomeDialog;
    el.querySelector('[data-open-side-income]').addEventListener('click', () => {
      sideIncomeDialog = UI.showForm(sideIncomeForm, 'Log income');
    });
    sideIncomeForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = sideIncomeForm.querySelector('#side-income-title').value.trim();
      const amount = Number(sideIncomeForm.querySelector('#side-income-amount').value);
      const earningDate = sideIncomeForm.querySelector('#side-income-date').value;
      if (!title || !amount || !earningDate) return;
      try {
        await Api.post('/money', {
          expense_date: earningDate,
          title,
          amount,
          category: 'Freelance',
          scope: sideIncomeForm.querySelector('#side-income-scope').value,
          kind: 'income',
        });
        sideIncomeDialog?.close();
        render(el);
      } catch (error) {
        UI.toast(error.message);
      }
    });

    const expenseForm = el.querySelector('#expense-form');
    let expenseDialog;
    el.querySelector('[data-open-transaction]').addEventListener('click', () => {
      expenseDialog = UI.showForm(expenseForm, 'Add transaction');
    });
    expenseForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = expenseForm.querySelector('#exp-title').value.trim();
      const amount = Number(expenseForm.querySelector('#exp-amount').value);
      if (!title || !amount) return;
      try {
        await Api.post('/money', {
          expense_date: date,
          title,
          amount,
          category: expenseForm.querySelector('#exp-category').value,
          kind: expenseForm.querySelector('#exp-kind').value,
          scope: expenseForm.querySelector('#exp-scope').value,
        });
        expenseDialog?.close();
        render(el);
      } catch (error) {
        UI.toast(error.message);
      }
    });

    el.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!await UI.confirm('Delete this transaction?')) return;
        try {
          await Api.del(`/money/${btn.dataset.del}`);
          render(el);
        } catch (error) {
          UI.toast(error.message);
        }
      });
    });

    el.querySelectorAll('[data-edit]').forEach((row) => {
      row.addEventListener('click', async () => {
        try {
          const nextTitle = await UI.prompt('Edit description:', row.dataset.title);
          if (nextTitle === null || !nextTitle.trim()) return;
          const nextAmount = await UI.prompt('Edit amount:', row.dataset.amount);
          if (nextAmount === null || isNaN(Number(nextAmount)) || Number(nextAmount) <= 0) return;
          const kind = row.dataset.kind || 'expense';
          await Api.patch(`/money/${row.dataset.edit}`, { title: nextTitle.trim(), amount: Number(nextAmount), kind });
          render(el);
        } catch (error) {
          UI.toast(error.message);
        }
      });
    });
  }

  function labelForRange(period) {
    if (period === 'day') return 'Daily';
    if (period === 'week') return 'Weekly';
    if (period === 'month') return 'Monthly';
    return 'Yearly';
  }

  function formatMoney(value) {
    return Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  return { render };
})();
