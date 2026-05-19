// UI rendering functions
function renderDebtCard(debt, person, currency) {
  const pct = debt.amount > 0 ? Math.round((debt.paidAmount / debt.amount) * 100) : 0;
  const remaining = debt.amount - debt.paidAmount;
  const isLent = debt.type === 'lent';
  return `<div class="debt-card">
    <div class="debt-card-header">
      <div class="avatar" style="background:${person.color}">${getInitials(person.name)}</div>
      <div class="debt-card-info">
        <h3>${person.name}</h3>
        <p>${isLent ? 'You lent' : 'You borrowed'} · ${debt.category}</p>
      </div>
    </div>
    <div class="debt-card-amount ${isLent ? 'lent-amount' : 'borrowed-amount'}">${formatCurrency(remaining, currency)}</div>
    <div class="debt-card-meta">
      <div class="debt-meta-item">Due: <span>${formatDate(debt.dueDate)}</span></div>
      <div class="debt-meta-item">Paid: <span>${pct}%</span></div>
    </div>
    <div class="progress-bar-container">
      <div class="progress-bar-fill ${isLent ? 'lent-fill' : 'borrowed-fill'}" style="width:${pct}%"></div>
    </div>
    <div class="debt-card-footer">
      <span class="status-badge ${debt.status}">${debt.status.charAt(0).toUpperCase() + debt.status.slice(1)}</span>
      <div class="debt-card-actions">
        <button class="action-btn" title="Record Payment" onclick="app.openPaymentModal('${debt.id}')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
        </button>
        <button class="action-btn" title="Delete" onclick="app.deleteDebt('${debt.id}')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </button>
      </div>
    </div>
  </div>`;
}

function renderTransaction(txn, person, debt, currency) {
  const isReceived = (debt.type === 'lent' && txn.type === 'repayment') || (debt.type === 'borrowed' && txn.type === 'new_debt');
  return `<div class="transaction-item">
    <div class="txn-icon ${isReceived ? 'received' : 'sent'}">${isReceived ? '↓' : '↑'}</div>
    <div class="txn-details">
      <h4>${person.name}</h4>
      <p>${txn.note || txn.type} · ${formatDate(txn.date)}</p>
    </div>
    <div class="txn-amount">
      <div class="amount ${isReceived ? 'positive' : 'negative'}">${isReceived ? '+' : '-'}${formatCurrency(txn.amount, currency)}</div>
      <div class="method">${txn.method}</div>
    </div>
  </div>`;
}

function renderPersonCard(person, debts, currency) {
  const personDebts = debts.filter(d => d.personId === person.id);
  const totalLent = personDebts.filter(d => d.type === 'lent').reduce((s, d) => s + d.amount - d.paidAmount, 0);
  const totalBorrowed = personDebts.filter(d => d.type === 'borrowed').reduce((s, d) => s + d.amount - d.paidAmount, 0);
  const active = personDebts.filter(d => d.status !== 'paid').length;
  return `<div class="person-card">
    <div class="avatar" style="background:${person.color}">${getInitials(person.name)}</div>
    <h3>${person.name}</h3>
    <p class="person-relation">Trust: ${person.trustScore}% · ${active} active</p>
    <div class="person-stats">
      <div class="person-stat-item"><div class="pval" style="color:#6366f1">${formatCurrency(totalLent, currency)}</div><div class="plabel">Owes you</div></div>
      <div class="person-stat-item"><div class="pval" style="color:#ec4899">${formatCurrency(totalBorrowed, currency)}</div><div class="plabel">You owe</div></div>
    </div>
  </div>`;
}

function renderCalendar(container, debts, year, month) {
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayDate = new Date();
  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const dueDates = {};
  debts.filter(d => d.status !== 'paid').forEach(d => {
    const dd = new Date(d.dueDate);
    if (dd.getMonth() === month && dd.getFullYear() === year) {
      const key = dd.getDate();
      dueDates[key] = d.status === 'overdue' ? 'has-overdue' : 'has-due';
    }
  });

  let html = `<div class="calendar-header">
    <button class="btn-secondary" onclick="app.changeMonth(-1)">‹</button>
    <h4>${monthNames[month]} ${year}</h4>
    <button class="btn-secondary" onclick="app.changeMonth(1)">›</button>
  </div><div class="calendar-grid">`;
  ['Su','Mo','Tu','We','Th','Fr','Sa'].forEach(d => html += `<div class="cal-day-name">${d}</div>`);
  for (let i = 0; i < firstDay; i++) html += '<div class="cal-day empty">.</div>';
  for (let d = 1; d <= daysInMonth; d++) {
    const isToday = d === todayDate.getDate() && month === todayDate.getMonth() && year === todayDate.getFullYear();
    const cls = isToday ? 'today' : (dueDates[d] || '');
    html += `<div class="cal-day ${cls}">${d}</div>`;
  }
  html += '</div>';

  const upcoming = debts.filter(d => d.status !== 'paid').sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate)).slice(0, 5);
  if (upcoming.length) {
    html += '<div class="due-list">';
    upcoming.forEach(d => {
      const p = app.data.people.find(p => p.id === d.personId);
      const dotCls = d.status === 'overdue' ? 'overdue' : d.status === 'paid' ? 'paid' : 'upcoming';
      html += `<div class="due-item">
        <div class="due-dot ${dotCls}"></div>
        <div class="due-item-info"><h5>${p ? p.name : 'Unknown'}</h5><p>${formatDate(d.dueDate)} · ${d.category}</p></div>
        <div class="due-item-amount">${formatCurrency(d.amount - d.paidAmount, app.data.currency)}</div>
      </div>`;
    });
    html += '</div>';
  }
  container.innerHTML = html;
}

function animateCounter(el, target, currency) {
  const duration = 1200;
  const start = performance.now();
  const isNeg = target < 0;
  const abs = Math.abs(target);
  function update(now) {
    const elapsed = now - start;
    const progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(abs * eased);
    el.textContent = (isNeg ? '-' : '') + currency + current.toLocaleString('en-IN');
    if (progress < 1) requestAnimationFrame(update);
  }
  requestAnimationFrame(update);
}
