// ============================================
// DebtFlow — Main App Controller (Backend-integrated)
// Replaces localStorage with API calls
// ============================================
const app = {
  data: { people: [], debts: [], transactions: [], currency: '₹' },
  dashboardStats: {},
  currentSection: 'dashboard',
  debtType: 'lent',
  calMonth: new Date().getMonth(),
  calYear: new Date().getFullYear(),
  charts: {},
  loading: false,

  async init() {
    // Check auth
    if (!API.isLoggedIn()) {
      window.location.href = '/';
      return;
    }

    // Set user avatar
    const user = API.getUser();
    if (user) {
      const avatar = document.getElementById('user-avatar');
      if (avatar) avatar.textContent = user.initials || 'U';
      this.data.currency = user.currency || '₹';
      document.getElementById('setting-currency').value = this.data.currency;
    }

    this.bindNav();
    this.bindSearch();
    this.bindFilters();

    // Currency change
    document.getElementById('setting-currency').addEventListener('change', async (e) => {
      this.data.currency = e.target.value;
      try {
        await API.put('/api/auth/profile', { currency: e.target.value });
        const u = API.getUser();
        if (u) { u.currency = e.target.value; API.setUser(u); }
      } catch (err) { console.error('Failed to update currency', err); }
      this.renderAll();
    });

    // Load all data from API
    await this.loadData();

    // Set date
    const dateEl = document.getElementById('overview-date');
    if (dateEl) dateEl.textContent = new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  },

  async loadData() {
    try {
      // Fetch all data in parallel
      const [debtsRes, peopleRes, txnRes, dashRes] = await Promise.all([
        API.get('/api/debts?limit=100'),
        API.get('/api/debtors'),
        API.get('/api/transactions?limit=100'),
        API.get('/api/dashboard'),
      ]);

      // Map API response to app's data format
      this.data.debts = debtsRes.data.map(d => ({
        id: d.id, personId: d.personId, type: d.type,
        amount: d.amount, paidAmount: d.paidAmount,
        category: d.category, description: d.description,
        createdAt: d.createdAt, dueDate: d.dueDate,
        status: d.status, method: d.method,
      }));

      this.data.people = peopleRes.data.map(p => ({
        id: p.id, name: p.name, color: p.color,
        trustScore: p.trustScore, phone: p.phone,
      }));

      this.data.transactions = txnRes.data.map(t => ({
        id: t.id, debtId: t.debtId, personId: t.personId,
        type: t.type, amount: t.amount, method: t.method,
        date: t.date, note: t.note,
      }));

      this.dashboardStats = dashRes.data;

      this.renderAll();
    } catch (err) {
      console.error('Failed to load data', err);
      if (err.status === 401) {
        API.clearAuth();
        window.location.href = '/';
      }
    }
  },

  // No more localStorage save — server is source of truth
  save() {},

  bindNav() {
    document.querySelectorAll('.nav-item, .mobile-nav-item').forEach(el => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        const section = el.dataset.section;
        if (!section) return;
        this.navigate(section);
      });
    });
  },

  navigate(section) {
    this.currentSection = section;
    document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.nav-item, .mobile-nav-item').forEach(n => n.classList.remove('active'));
    const target = document.getElementById('section-' + section);
    if (target) target.classList.add('active');
    document.querySelectorAll(`[data-section="${section}"]`).forEach(n => n.classList.add('active'));
    const titles = { dashboard: 'Dashboard', debts: 'All Debts', people: 'People', analytics: 'Analytics', reminders: 'Reminders', transactions: 'Transactions', settings: 'Settings' };
    const subs = { dashboard: 'Your financial overview at a glance', debts: 'Manage all your lending & borrowing', people: 'Your financial connections', analytics: 'Deep dive into your finances', reminders: 'Never miss a due date', transactions: 'Complete activity history', settings: 'Customize your experience' };
    document.getElementById('page-title').textContent = titles[section] || 'Dashboard';
    document.getElementById('page-subtitle').textContent = subs[section] || '';
    this.renderAll();
  },

  bindSearch() {
    let timeout;
    document.getElementById('global-search').addEventListener('input', (e) => {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        const q = e.target.value.toLowerCase().trim();
        if (this.currentSection === 'dashboard' || this.currentSection === 'debts') {
          this.renderDebts(q);
        }
      }, 300); // Debounced search
    });
  },

  bindFilters() {
    document.getElementById('debt-filters').addEventListener('click', (e) => {
      if (!e.target.classList.contains('filter-tab')) return;
      document.querySelectorAll('#debt-filters .filter-tab').forEach(t => t.classList.remove('active'));
      e.target.classList.add('active');
      this.renderDebts('', e.target.dataset.filter);
    });
    document.getElementById('txn-filters').addEventListener('click', (e) => {
      if (!e.target.classList.contains('filter-tab')) return;
      document.querySelectorAll('#txn-filters .filter-tab').forEach(t => t.classList.remove('active'));
      e.target.classList.add('active');
      this.renderTransactions(e.target.dataset.filter);
    });
  },

  renderAll() {
    this.updateStatuses();
    this.renderStats();
    this.renderDebts();
    this.renderTransactions();
    this.renderPeople();
    this.renderInsights();
    this.renderCalendars();
    this.renderAnalyticsStats();
    setTimeout(() => this.renderCharts(), 100);
  },

  updateStatuses() {
    const now = today();
    this.data.debts.forEach(d => {
      if (d.paidAmount >= d.amount) d.status = 'paid';
      else if (d.paidAmount > 0) d.status = 'partial';
      else if (d.dueDate < now) d.status = 'overdue';
      else d.status = 'pending';
    });
  },

  renderStats() {
    const c = this.data.currency;
    const ds = this.dashboardStats;
    if (ds.totalLent !== undefined) {
      animateCounter(document.getElementById('stat-lent'), ds.totalLent, c);
      animateCounter(document.getElementById('stat-borrowed'), ds.totalBorrowed, c);
      animateCounter(document.getElementById('stat-pending'), ds.totalPending, c);
      animateCounter(document.getElementById('stat-net'), ds.netBalance, c);
      const pc = document.getElementById('stat-pending-count');
      if (pc) pc.textContent = `${ds.activeCount} active`;
    } else {
      // Fallback to local calculation
      const lent = this.data.debts.filter(d => d.type === 'lent').reduce((s, d) => s + d.amount, 0);
      const borrowed = this.data.debts.filter(d => d.type === 'borrowed').reduce((s, d) => s + d.amount, 0);
      const pending = this.data.debts.filter(d => d.status !== 'paid').reduce((s, d) => s + d.amount - d.paidAmount, 0);
      const net = this.data.debts.filter(d => d.type === 'lent').reduce((s, d) => s + d.amount - d.paidAmount, 0)
                - this.data.debts.filter(d => d.type === 'borrowed').reduce((s, d) => s + d.amount - d.paidAmount, 0);
      animateCounter(document.getElementById('stat-lent'), lent, c);
      animateCounter(document.getElementById('stat-borrowed'), borrowed, c);
      animateCounter(document.getElementById('stat-pending'), pending, c);
      animateCounter(document.getElementById('stat-net'), net, c);
    }

    const netTrend = document.querySelector('.stat-card.net .stat-trend');
    const net = ds.netBalance ?? 0;
    if (netTrend) {
      netTrend.className = 'stat-trend ' + (net >= 0 ? 'up' : 'down');
      netTrend.textContent = net >= 0 ? '↑ Positive' : '↓ Negative';
    }
    const badge = document.getElementById('notif-badge');
    const overdue = ds.overdueCount ?? this.data.debts.filter(d => d.status === 'overdue').length;
    badge.textContent = overdue || '0';
  },

  renderDebts(search = '', filter = 'all') {
    let debts = [...this.data.debts];
    if (filter !== 'all') {
      if (filter === 'lent' || filter === 'borrowed') debts = debts.filter(d => d.type === filter);
      else debts = debts.filter(d => d.status === filter);
    }
    if (search) {
      debts = debts.filter(d => {
        const p = this.data.people.find(p => p.id === d.personId);
        return (p && p.name.toLowerCase().includes(search)) || d.category.toLowerCase().includes(search);
      });
    }
    debts.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const c = this.data.currency;
    const dashContainer = document.getElementById('debt-cards-container');
    const allContainer = document.getElementById('all-debts-container');
    const activeDebts = debts.filter(d => d.status !== 'paid');
    if (dashContainer) {
      dashContainer.innerHTML = activeDebts.slice(0, 6).map(d => {
        const p = this.data.people.find(p => p.id === d.personId);
        return p ? renderDebtCard(d, p, c) : '';
      }).join('') || '<div class="empty-state"><div class="empty-icon">🎉</div><h3>All Clear!</h3><p>No active debts. Add one to get started.</p></div>';
    }
    if (allContainer) {
      allContainer.innerHTML = debts.map(d => {
        const p = this.data.people.find(p => p.id === d.personId);
        return p ? renderDebtCard(d, p, c) : '';
      }).join('') || '<div class="empty-state"><div class="empty-icon">📭</div><h3>No debts found</h3><p>Try adjusting your filters.</p></div>';
    }
  },

  renderTransactions(filter = 'all') {
    let txns = [...this.data.transactions].sort((a, b) => new Date(b.date) - new Date(a.date));
    const c = this.data.currency;
    if (filter !== 'all') {
      txns = txns.filter(t => {
        const debt = this.data.debts.find(d => d.id === t.debtId);
        if (!debt) return false;
        const isReceived = (debt.type === 'lent' && t.type === 'repayment') || (debt.type === 'borrowed' && t.type === 'new_debt');
        return filter === 'received' ? isReceived : !isReceived;
      });
    }
    const recentEl = document.getElementById('recent-transactions');
    const allEl = document.getElementById('all-transactions');
    const render = (list) => list.map(t => {
      const p = this.data.people.find(p => p.id === t.personId);
      const d = this.data.debts.find(d => d.id === t.debtId);
      return (p && d) ? renderTransaction(t, p, d, c) : '';
    }).join('') || '<div class="empty-state"><div class="empty-icon">📭</div><h3>No transactions</h3></div>';
    if (recentEl) recentEl.innerHTML = render(txns.slice(0, 5));
    if (allEl) allEl.innerHTML = render(txns);
  },

  renderPeople() {
    const el = document.getElementById('people-container');
    if (!el) return;
    el.innerHTML = this.data.people.map(p => renderPersonCard(p, this.data.debts, this.data.currency)).join('');
  },

  renderInsights() {
    const el = document.getElementById('ai-insights');
    if (!el) return;
    const insights = AI_TEMPLATES.map(fn => fn(this.data)).filter(Boolean).slice(0, 4);
    el.innerHTML = insights.map(i => `<div class="insight-item"><span class="insight-emoji">${i.emoji}</span><span>${i.text}</span></div>`).join('');
  },

  renderCalendars() {
    const mini = document.getElementById('mini-calendar');
    const full = document.getElementById('full-calendar');
    if (mini) renderCalendar(mini, this.data.debts, this.calYear, this.calMonth);
    if (full) renderCalendar(full, this.data.debts, this.calYear, this.calMonth);
    const dueListFull = document.getElementById('due-list-full');
    if (dueListFull) {
      const dues = this.data.debts.filter(d => d.status !== 'paid').sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
      dueListFull.innerHTML = dues.map(d => {
        const p = this.data.people.find(p => p.id === d.personId);
        const dotCls = d.status === 'overdue' ? 'overdue' : 'upcoming';
        return `<div class="due-item"><div class="due-dot ${dotCls}"></div><div class="due-item-info"><h5>${p ? p.name : 'Unknown'}</h5><p>${formatDate(d.dueDate)} · ${d.description || d.category}</p></div><div class="due-item-amount">${formatCurrency(d.amount - d.paidAmount, this.data.currency)}</div></div>`;
      }).join('') || '<div class="empty-state"><h3>No upcoming dues 🎉</h3></div>';
    }
  },

  changeMonth(offset) {
    this.calMonth += offset;
    if (this.calMonth > 11) { this.calMonth = 0; this.calYear++; }
    if (this.calMonth < 0) { this.calMonth = 11; this.calYear--; }
    this.renderCalendars();
  },

  renderAnalyticsStats() {
    const ds = this.dashboardStats;
    const el1 = document.getElementById('stat-recovery');
    const el2 = document.getElementById('stat-avg-time');
    const el3 = document.getElementById('stat-active');
    const el4 = document.getElementById('stat-people-count');
    if (el1) el1.textContent = (ds.recoveryRate ?? 0) + '%';
    if (el2) el2.textContent = '~14d';
    if (el3) el3.textContent = ds.activeCount ?? this.data.debts.filter(d => d.status !== 'paid').length;
    if (el4) el4.textContent = ds.peopleCount ?? this.data.people.length;
  },

  renderCharts() {
    this.renderTrendChart();
    this.renderMonthlyChart();
    this.renderRecoveryChart();
    this.renderCategoryChart();
    this.renderLendingTrendChart();
  },

  renderTrendChart() {
    const ctx = document.getElementById('chart-trends');
    if (!ctx || !ctx.getContext) return;
    if (this.charts.trends) this.charts.trends.destroy();
    this.charts.trends = new Chart(ctx, {
      type: 'line',
      data: { labels: ['Jan','Feb','Mar','Apr','May','Jun'], datasets: [{
        label: 'Repayments', data: [2000, 3500, 1800, 5200, 4100, 6800],
        borderColor: '#6366f1', backgroundColor: 'rgba(99,102,241,0.08)',
        fill: true, tension: 0.4, pointRadius: 4, pointBackgroundColor: '#6366f1', borderWidth: 2.5
      }]},
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, grid: { color: 'rgba(0,0,0,0.04)' } }, x: { grid: { display: false } } } }
    });
  },

  renderMonthlyChart() {
    const ctx = document.getElementById('chart-monthly');
    if (!ctx || !ctx.getContext) return;
    if (this.charts.monthly) this.charts.monthly.destroy();
    this.charts.monthly = new Chart(ctx, {
      type: 'bar',
      data: { labels: ['Jan','Feb','Mar','Apr','May','Jun'],
        datasets: [
          { label: 'Lent', data: [8000,5000,12000,3000,6000,2000], backgroundColor: 'rgba(99,102,241,0.6)', borderRadius: 8, borderSkipped: false },
          { label: 'Borrowed', data: [3000,4000,0,8000,4000,0], backgroundColor: 'rgba(244,114,182,0.5)', borderRadius: 8, borderSkipped: false }
        ]},
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { usePointStyle: true, font: { size: 11 } } } },
        scales: { y: { beginAtZero: true, grid: { color: 'rgba(0,0,0,0.04)' } }, x: { grid: { display: false } } } }
    });
  },

  renderRecoveryChart() {
    const ctx = document.getElementById('chart-recovery');
    if (!ctx || !ctx.getContext) return;
    if (this.charts.recovery) this.charts.recovery.destroy();
    const paid = this.data.debts.filter(d => d.status === 'paid').reduce((s, d) => s + d.amount, 0);
    const partial = this.data.debts.filter(d => d.status === 'partial').reduce((s, d) => s + d.paidAmount, 0);
    const pending = this.data.debts.filter(d => d.status !== 'paid').reduce((s, d) => s + d.amount - d.paidAmount, 0);
    this.charts.recovery = new Chart(ctx, {
      type: 'doughnut',
      data: { labels: ['Recovered','Partially Paid','Pending'],
        datasets: [{ data: [paid, partial, pending],
          backgroundColor: ['rgba(110,231,183,0.7)','rgba(99,102,241,0.5)','rgba(251,191,36,0.5)'],
          borderWidth: 0, borderRadius: 4 }]},
      options: { responsive: true, maintainAspectRatio: false, cutout: '65%',
        plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, padding: 16, font: { size: 11 } } } } }
    });
  },

  renderCategoryChart() {
    const ctx = document.getElementById('chart-category');
    if (!ctx || !ctx.getContext) return;
    if (this.charts.category) this.charts.category.destroy();
    const cats = {};
    this.data.debts.forEach(d => { cats[d.category] = (cats[d.category] || 0) + d.amount; });
    this.charts.category = new Chart(ctx, {
      type: 'polarArea',
      data: { labels: Object.keys(cats),
        datasets: [{ data: Object.values(cats),
          backgroundColor: ['rgba(99,102,241,0.5)','rgba(244,114,182,0.5)','rgba(251,191,36,0.5)','rgba(20,184,166,0.5)','rgba(139,92,246,0.5)','rgba(249,115,22,0.5)','rgba(59,130,246,0.5)'],
          borderWidth: 0 }]},
      options: { responsive: true, maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, padding: 12, font: { size: 11 } } } },
        scales: { r: { grid: { color: 'rgba(0,0,0,0.04)' }, ticks: { display: false } } } }
    });
  },

  renderLendingTrendChart() {
    const ctx = document.getElementById('chart-lending-trend');
    if (!ctx || !ctx.getContext) return;
    if (this.charts.lendingTrend) this.charts.lendingTrend.destroy();
    this.charts.lendingTrend = new Chart(ctx, {
      type: 'line',
      data: { labels: ['Jan','Feb','Mar','Apr','May','Jun'],
        datasets: [
          { label: 'Lent', data: [8000,13000,25000,28000,34000,36000], borderColor: '#6366f1', backgroundColor: 'rgba(99,102,241,0.06)', fill: true, tension: 0.4, pointRadius: 3, borderWidth: 2 },
          { label: 'Recovered', data: [0,2000,5500,7300,11400,18200], borderColor: '#14b8a6', backgroundColor: 'rgba(20,184,166,0.06)', fill: true, tension: 0.4, pointRadius: 3, borderWidth: 2 }
        ]},
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { usePointStyle: true, font: { size: 11 } } } },
        scales: { y: { beginAtZero: true, grid: { color: 'rgba(0,0,0,0.04)' } }, x: { grid: { display: false } } } }
    });
  },

  // ===== MODAL: Add Debt =====
  openModal() {
    document.getElementById('modal-overlay').classList.add('active');
    document.getElementById('debt-form').reset();
    document.getElementById('edit-debt-id').value = '';
    this.setType('lent');
    const d = new Date(); d.setMonth(d.getMonth() + 1);
    document.getElementById('input-due').value = d.toISOString().split('T')[0];
  },

  closeModal() { document.getElementById('modal-overlay').classList.remove('active'); },

  setType(type) {
    this.debtType = type;
    document.getElementById('type-lent').className = 'type-btn' + (type === 'lent' ? ' active-lent' : '');
    document.getElementById('type-borrowed').className = 'type-btn' + (type === 'borrowed' ? ' active-borrowed' : '');
  },

  async handleSubmit(e) {
    e.preventDefault();
    const btn = document.getElementById('btn-form-submit');
    btn.disabled = true;
    btn.textContent = 'Saving...';

    try {
      const payload = {
        debtorName: document.getElementById('input-name').value.trim(),
        type: this.debtType,
        amount: parseFloat(document.getElementById('input-amount').value),
        category: document.getElementById('input-category').value,
        dueDate: document.getElementById('input-due').value,
        paymentMethod: document.getElementById('input-method').value,
        description: document.getElementById('input-notes').value.trim(),
      };

      await API.post('/api/debts', payload);
      this.closeModal();
      await this.loadData(); // Refresh from server
    } catch (err) {
      alert(err.message || 'Failed to add debt. Please try again.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Add Debt Entry';
    }
  },

  // ===== MODAL: Payment =====
  openPaymentModal(debtId) {
    document.getElementById('payment-modal').classList.add('active');
    document.getElementById('payment-debt-id').value = debtId;
    document.getElementById('payment-form').reset();
    document.getElementById('payment-debt-id').value = debtId;
    const debt = this.data.debts.find(d => d.id === debtId);
    if (debt) {
      const remaining = debt.amount - debt.paidAmount;
      document.getElementById('payment-amount').max = remaining;
      const summary = document.getElementById('payment-summary');
      if (summary) {
        const p = this.data.people.find(p => p.id === debt.personId);
        summary.innerHTML = `<p>Remaining: <strong>${formatCurrency(remaining, this.data.currency)}</strong> for ${p ? p.name : 'Unknown'}</p>`;
      }
    }
  },

  closePaymentModal() { document.getElementById('payment-modal').classList.remove('active'); },

  async handlePayment(e) {
    e.preventDefault();
    const debtId = document.getElementById('payment-debt-id').value;
    const amount = parseFloat(document.getElementById('payment-amount').value);
    const method = document.getElementById('payment-method').value;

    if (!debtId || !amount) return;

    try {
      await API.post(`/api/debts/${debtId}/payments`, {
        amount,
        paymentMethod: method,
        note: 'Payment recorded',
      });
      this.closePaymentModal();
      await this.loadData();
    } catch (err) {
      alert(err.message || 'Failed to record payment.');
    }
  },

  async deleteDebt(id) {
    if (!confirm('Delete this debt entry?')) return;
    try {
      await API.del(`/api/debts/${id}`);
      await this.loadData();
    } catch (err) {
      alert(err.message || 'Failed to delete debt.');
    }
  },

  async exportData(format = 'json') {
    try {
      const url = `/api/export/${format}`;
      const token = localStorage.getItem('debtflow_access_token');
      const response = await fetch(url, {
        headers: { 'Authorization': 'Bearer ' + token },
      });
      const blob = await response.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `debtflow_export.${format}`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err) {
      alert('Failed to export data.');
    }
  },

  async clearData() {
    if (!confirm('This will permanently delete all data. Continue?')) return;
    if (!confirm('Are you absolutely sure? This cannot be undone.')) return;
    try {
      await API.del('/api/export/clear');
      await this.loadData();
    } catch (err) {
      alert(err.message || 'Failed to clear data.');
    }
  },

  async deleteAccount() {
    const password = prompt('Enter your password to confirm account deletion:');
    if (!password) return;
    if (!confirm('This will permanently delete your account and ALL data. This cannot be undone.')) return;
    try {
      await API.del('/api/auth/account', { password });
      API.clearAuth();
      window.location.href = '/';
    } catch (err) {
      alert(err.message || 'Failed to delete account.');
    }
  },

  toggleNotifications() {
    const panel = document.getElementById('notification-panel');
    if (panel) panel.classList.toggle('active');
  },
};

// Boot
document.addEventListener('DOMContentLoaded', () => app.init());
