/* Dashboard – stats are computed from the ticket list API (count + filters) */
(function ($, HD) {
  'use strict';
  const user = HD.Auth.user();
  if (!user) return;

  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  $('#welcomeTitle').text(`${greet}, ${user.username} 👋`);
  $('#welcomeSub').text({
    CUSTOMER: 'Track your requests and chat with our support team.',
    AGENT: 'Here is what is on your plate today.',
    ADMIN: 'A live overview of everything happening in the helpdesk.'
  }[user.role]);

  if (user.role === 'CUSTOMER')
    $('#heroActions').html('<a href="/tickets/?new=1" class="btn btn-light fw-semibold text-primary"><i class="bi bi-plus-lg me-1"></i>New ticket</a>');
  else
    $('#heroActions').html('<a href="/chat/" class="btn btn-light fw-semibold text-primary"><i class="bi bi-chat-dots me-1"></i>Open conversations</a>');

  const STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
  const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
  const COLORS = { OPEN: '#3b82f6', IN_PROGRESS: '#f59e0b', RESOLVED: '#10b981', CLOSED: '#9ca3af' };
  const PCOLORS = { LOW: '#9ca3af', MEDIUM: '#0ea5e9', HIGH: '#f97316', URGENT: '#ef4444' };
  const count = params => HD.API.get('/api/tickets/', params).then(r => r.count || 0);

  let chart = null;
  function load() {
  const reqs = STATUSES.map(s => count({ status: s })).concat(PRIORITIES.map(p => count({ priority: p })));
  if (user.role === 'ADMIN') reqs.push(HD.API.get('/api/tickets/archived/').then(r => r.count || 0));

  $.when.apply($, reqs).done(function () {
    const v = Array.prototype.slice.call(arguments);
    const st = {}, pr = {};
    STATUSES.forEach((s, i) => st[s] = v[i]);
    PRIORITIES.forEach((p, i) => pr[p] = v[4 + i]);
    const total = STATUSES.reduce((a, s) => a + st[s], 0);
    const archived = user.role === 'ADMIN' ? v[8] : null;

    const cards = [
      { label: total === 1 ? 'Total ticket' : 'Total tickets', val: total, icon: 'bi-ticket-detailed', cls: 'ic-violet', href: '/tickets/' },
      { label: 'Open', val: st.OPEN, icon: 'bi-envelope-open', cls: 'ic-blue', href: '/tickets/?status=OPEN' },
      { label: 'In progress', val: st.IN_PROGRESS, icon: 'bi-hourglass-split', cls: 'ic-amber', href: '/tickets/?status=IN_PROGRESS' },
      user.role === 'ADMIN'
        ? { label: 'Archived', val: archived, icon: 'bi-archive', cls: 'ic-gray', href: '/tickets/?view=archived' }
        : { label: 'Resolved', val: st.RESOLVED, icon: 'bi-check2-circle', cls: 'ic-green', href: '/tickets/?status=RESOLVED' }
    ];
    $('#statCards').html(cards.map(c => `<div class="col-6 col-xl-3"><a href="${c.href}" class="text-reset">
      <div class="hd-card stat-card fade-in"><div class="stat-icon ${c.cls}"><i class="bi ${c.icon}"></i></div>
      <div><div class="stat-value">${c.val}</div><div class="stat-label">${c.label}</div></div></div></a></div>`).join(''));

    // Doughnut
    if (total === 0) {
      if (chart) { chart.destroy(); chart = null; }
      $('.chart-box').addClass('d-flex align-items-center justify-content-center').html('<div class="empty-state py-4"><i class="bi bi-pie-chart"></i><div>No data yet</div></div>');
    } else {
      if (chart) chart.destroy();
      chart = new Chart(document.getElementById('statusChart'), {
        type: 'doughnut',
        data: { labels: STATUSES.map(s => HD.STATUS[s]), datasets: [{ data: STATUSES.map(s => st[s]), backgroundColor: STATUSES.map(s => COLORS[s]), borderWidth: 3, borderColor: '#fff' }] },
        options: { maintainAspectRatio: false, cutout: '68%', plugins: { legend: { display: false } } }
      });
    }
    $('#statusLegend').html(STATUSES.map(s => `<span><span class="legend-dot" style="background:${COLORS[s]}"></span>${HD.STATUS[s]} <b>${st[s]}</b></span>`).join(''));

    // Priority bars
    const max = Math.max(1, total);
    $('#priorityBars').html(PRIORITIES.slice().reverse().map(p => `<div class="mb-3">
      <div class="d-flex justify-content-between small mb-1"><span class="fw-semibold">${HD.PRIORITY[p]}</span><span class="text-muted">${pr[p]}</span></div>
      <div class="progress" style="height:8px"><div class="progress-bar" style="width:${pr[p] / max * 100}%;background:${PCOLORS[p]}"></div></div></div>`).join(''));
  }).fail(function (xhr) {
    $('#statCards').html(`<div class="col-12"><div class="alert alert-danger mb-0">${HD.esc(HD.errorMessage(xhr, 'Could not load statistics.'))}</div></div>`);
  });

  // Recent tickets
  HD.API.get('/api/tickets/', { ordering: '-created_at' }).done(function (res) {
    const items = (res.results || []).slice(0, 6);
    if (!items.length) {
      $('#recentTickets').html(`<div class="empty-state"><i class="bi bi-inbox"></i><h6>No tickets yet</h6>
        <p class="mb-0">${user.role === 'CUSTOMER' ? 'Create your first ticket to get help from our team.' : 'Tickets assigned to you will show up here.'}</p></div>`);
      return;
    }
    $('#recentTickets').html(`<div class="table-responsive"><table class="table hd-table"><thead><tr>
      <th>Ticket</th><th class="d-none d-md-table-cell">Category</th><th>Status</th><th class="d-none d-sm-table-cell">Priority</th><th class="d-none d-lg-table-cell">Created</th></tr></thead><tbody>` +
      items.map(t => `<tr class="clickable" onclick="location.href='/tickets/?open=${t.id}'">
        <td style="max-width:280px"><div class="ticket-title truncate-1"><span class="ticket-id">#${t.id}</span> ${HD.esc(t.title)}</div>
        <div class="ticket-sub">by ${HD.esc(t.created_by)}</div></td>
        <td class="d-none d-md-table-cell">${HD.esc(t.category_name)}</td><td>${HD.statusBadge(t.status)}</td>
        <td class="d-none d-sm-table-cell">${HD.priorityBadge(t.priority)}</td>
        <td class="d-none d-lg-table-cell text-muted">${HD.timeAgo(t.created_at)}</td></tr>`).join('') + '</tbody></table></div>');
  }).fail(x => $('#recentTickets').html(`<div class="p-4 text-danger">${HD.esc(HD.errorMessage(x))}</div>`));

  }
  load();
  // Live refresh when something relevant happens (ticket assigned / status changed / new message)
  $(document).on('hd:notification', HD.debounce(load, 1200));
})(jQuery, window.HD);
