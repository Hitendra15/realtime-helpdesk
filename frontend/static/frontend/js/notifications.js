/* Notifications page */
(function ($, HD) {
  'use strict';
  const PAGE_SIZE = 10;
  let page = 1, unreadOnly = '';
  const TYPES = window.HD_NOTIF || {};

  function item(n) {
    const t = TYPES[n.notification_type] || { icon: 'bi-bell-fill', cls: 'ic-blue', href: '/dashboard/' };
    return `<div class="notif-item ${n.is_read ? '' : 'unread'}" data-id="${n.id}" data-href="${t.href}" style="padding:1.05rem 1.25rem">
      <div class="n-ic ${t.cls}" style="width:44px;height:44px;font-size:1.2rem"><i class="bi ${t.icon}"></i></div>
      <div class="flex-grow-1 min-w-0"><div class="d-flex justify-content-between gap-2"><div class="n-title">${HD.esc(n.title)}</div>
        <div class="n-time text-nowrap" title="${HD.esc(HD.fmtDate(n.created_at))}">${HD.timeAgo(n.created_at)}</div></div>
        <div class="n-msg">${HD.esc(n.message)}</div></div>${n.is_read ? '' : '<span class="unread-dot"></span>'}</div>`;
  }

  function load() {
    $('#notifPageList').html('<div class="sk-row skeleton"></div>'.repeat(4));
    const params = { page: page }; if (unreadOnly) params.unread = unreadOnly;
    HD.API.get('/api/notifications/', params).done(function (res) {
      const items = res.results || [];
      if (!items.length && page > 1) { page--; return load(); }
      $('#notifPageList').html(items.length ? items.map(item).join('') :
        `<div class="empty-state"><i class="bi bi-bell-slash"></i><h6>${unreadOnly ? 'No unread notifications' : 'No notifications yet'}</h6><p class="mb-0">We'll let you know when something happens.</p></div>`);
      HD.pager($('#notifPager'), res.count, page, PAGE_SIZE, p => { page = p; load(); });
    }).fail(x => $('#notifPageList').html(`<div class="p-4 text-danger">${HD.esc(HD.errorMessage(x))}</div>`));
    HD.API.get('/api/notifications/', { unread: 'true' }).done(r => $('#unreadBadge').text(r.count).toggleClass('d-none', !r.count));
  }

  $('#notifTabs').on('click', '[data-filter]', function () {
    unreadOnly = String($(this).data('filter')); page = 1;
    $('#notifTabs .nav-link').removeClass('active'); $(this).addClass('active'); load();
  });
  $('#notifPageList').on('click', '.notif-item', function () {
    const $i = $(this), go = () => { location.href = $i.data('href'); };
    if ($i.hasClass('unread')) HD.API.patch('/api/notifications/' + $i.data('id') + '/read/').always(go); else go();
  });
  $('#pageMarkAll').on('click', function () {
    const $b = $(this); HD.setBusy($b, true, 'Working…');
    HD.API.post('/api/notifications/read-all/').done(function (r) {
      HD.toast('success', 'All caught up', r.updated_count + ' notification(s) marked as read.'); load();
      $('#notifCount,#navNotifBadge').addClass('d-none'); $('#notifList .notif-item').removeClass('unread').find('.unread-dot').remove();
    }).fail(x => HD.toast('error', 'Could not update', HD.errorMessage(x))).always(() => HD.setBusy($b, false));
  });

  $(document).on('hd:notification', HD.debounce(load, 600));
  load();
})(jQuery, window.HD);
