/* ==========================================================================
   Tickets – list / filters / create / detail / assign / status / attachments
   ========================================================================== */
(function ($, HD) {
  'use strict';
  const user = HD.Auth.user();
  if (!user) return;
  const isAdmin = user.role === 'ADMIN', isAgent = user.role === 'AGENT', isCustomer = user.role === 'CUSTOMER';
  const PAGE_SIZE = 10;
  const ALLOWED_EXT = ['pdf', 'png', 'jpg', 'jpeg', 'doc', 'docx', 'txt'];
  const MAX_BYTES = 5 * 1024 * 1024;
  const qs = new URLSearchParams(location.search);

  const state = {
    page: 1, view: qs.get('view') === 'archived' && isAdmin ? 'archived' : 'active',
    search: '', status: qs.get('status') || '', priority: '', category: '', ordering: '-created_at'
  };
  let current = null;      // ticket opened in the detail modal
  let convoByTicket = null; // { ticketId: conversationId }

  $('#pageHeading').text({ CUSTOMER: 'My Tickets', AGENT: 'Assigned Tickets', ADMIN: 'All Tickets' }[user.role]);
  if (isCustomer) $('#newTicketBtn').removeClass('d-none');
  if (isAdmin) $('#viewTabs').removeClass('d-none');
  $('#fStatus').val(state.status);

  /* ------------------------------ Categories ----------------------------- */
  HD.API.getAll('/api/categories/').done(function (cats) {
    const opts = cats.map(c => `<option value="${c.id}">${HD.esc(c.name)}</option>`).join('');
    $('#fCategory').append(opts); $('#cCategory').append(opts);
    if (!cats.length) $('#cCategory').after('<div class="form-text text-warning">No categories exist yet – ask an admin to add some in Django admin.</div>');
  });

  /* -------------------------------- List --------------------------------- */
  function skeleton() { $('#ticketBody').html('<div class="sk-row skeleton"></div>'.repeat(5)); }

  function loadTickets() {
    skeleton();
    const archived = state.view === 'archived';
    const params = { page: state.page };
    if (!archived) {
      if (state.search) params.search = state.search;
      if (state.status) params.status = state.status;
      if (state.priority) params.priority = state.priority;
      if (state.category) params.category = state.category;
      params.ordering = state.ordering;
    }
    HD.API.get(archived ? '/api/tickets/archived/' : '/api/tickets/', params).done(function (res) {
      const items = res.results || [];
      $('#resultCount').text(res.count + (res.count === 1 ? ' ticket' : ' tickets'));
      if (!items.length && state.page > 1) { state.page--; return loadTickets(); }
      renderList(items);
      HD.pager($('#ticketPager'), res.count, state.page, PAGE_SIZE, p => { state.page = p; loadTickets(); $('html,body').animate({ scrollTop: 0 }, 200); });
    }).fail(function (xhr) {
      $('#ticketBody').html(`<div class="empty-state"><i class="bi bi-wifi-off"></i><h6>Couldn't load tickets</h6><p>${HD.esc(HD.errorMessage(xhr))}</p>
        <button class="btn btn-soft btn-sm" id="retryLoad">Try again</button></div>`);
      $('#ticketPager').empty();
    });
  }
  $(document).on('click', '#retryLoad', loadTickets);

  function renderList(items) {
    if (!items.length) {
      const filtered = state.search || state.status || state.priority || state.category;
      $('#ticketBody').html(`<div class="empty-state"><i class="bi ${filtered ? 'bi-funnel' : 'bi-inbox'}"></i>
        <h6>${filtered ? 'No tickets match your filters' : state.view === 'archived' ? 'No archived tickets' : 'No tickets yet'}</h6>
        <p class="mb-3">${filtered ? 'Try changing or clearing the filters.' : isCustomer ? 'Create a ticket and our team will help you out.' : isAgent ? 'Tickets assigned to you will appear here.' : 'Nothing to show here yet.'}</p>
        ${isCustomer && !filtered ? '<button class="btn btn-primary" id="emptyNew"><i class="bi bi-plus-lg me-1"></i>Create ticket</button>' : ''}</div>`);
      return;
    }
    const assignee = t => t.assigned_to ? `<span class="d-inline-flex align-items-center gap-2">${HD.avatar(t.assigned_to, 'sm')}${HD.esc(t.assigned_to)}</span>` : '<span class="text-muted">Unassigned</span>';
    const rows = items.map(t => `<tr class="clickable" data-id="${t.id}">
      <td style="min-width:260px;max-width:360px"><div class="ticket-title truncate-1"><span class="ticket-id">#${t.id}</span> ${HD.esc(t.title)}</div>
        <div class="ticket-sub">${HD.esc(t.created_by)} · ${HD.timeAgo(t.created_at)}</div></td>
      <td>${HD.esc(t.category_name)}</td>
      ${isCustomer ? '' : `<td>${assignee(t)}</td>`}
      <td>${HD.statusBadge(t.status)}</td><td>${HD.priorityBadge(t.priority)}</td>
      <td class="text-muted text-nowrap">${HD.timeAgo(t.updated_at)}</td>
      <td class="text-end"><i class="bi bi-chevron-right text-muted"></i></td></tr>`).join('');
    const cards = items.map(t => `<div class="mobile-ticket" data-id="${t.id}">
      <div class="d-flex justify-content-between gap-2 mb-1"><div class="ticket-title truncate-1"><span class="ticket-id">#${t.id}</span> ${HD.esc(t.title)}</div></div>
      <div class="d-flex flex-wrap gap-2 mb-2">${HD.statusBadge(t.status)}${HD.priorityBadge(t.priority)}</div>
      <div class="ticket-sub">${HD.esc(t.category_name)} · ${t.assigned_to ? HD.esc(t.assigned_to) : 'Unassigned'} · ${HD.timeAgo(t.updated_at)}</div></div>`).join('');
    $('#ticketBody').html(`<div class="table-responsive d-none d-md-block"><table class="table hd-table"><thead><tr>
      <th>Ticket</th><th>Category</th>${isCustomer ? '' : '<th>Assigned to</th>'}<th>Status</th><th>Priority</th><th>Updated</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="d-md-none">${cards}</div>`);
  }

  $('#ticketBody').on('click', '[data-id]', function () { openTicket($(this).data('id')); });
  $('#ticketBody').on('click', '#emptyNew', openCreate);

  /* ------------------------------- Filters ------------------------------- */
  function applyFilters() { state.page = 1; loadTickets(); }
  $('#fSearch').on('input', HD.debounce(function () { state.search = $.trim($(this).val()); applyFilters(); }, 350));
  $('#fStatus').on('change', function () { state.status = this.value; applyFilters(); });
  $('#fPriority').on('change', function () { state.priority = this.value; applyFilters(); });
  $('#fCategory').on('change', function () { state.category = this.value; applyFilters(); });
  $('#fOrder').on('change', function () { state.ordering = this.value; applyFilters(); });
  $('#fReset').on('click', function () {
    Object.assign(state, { search: '', status: '', priority: '', category: '', ordering: '-created_at' });
    $('#fSearch').val(''); $('#fStatus,#fPriority,#fCategory').val(''); $('#fOrder').val('-created_at'); applyFilters();
  });
  $('#viewTabs').on('click', '[data-view]', function () {
    state.view = $(this).data('view'); state.page = 1;
    $('#viewTabs .nav-link').removeClass('active'); $(this).addClass('active');
    const arch = state.view === 'archived';
    $('#filterBar').toggleClass('d-none', arch); $('#archivedNote').toggleClass('d-none', !arch);
    loadTickets();
  });
  if (state.view === 'archived') {
    $('#viewTabs .nav-link').removeClass('active').filter('[data-view=archived]').addClass('active');
    $('#filterBar').addClass('d-none'); $('#archivedNote').removeClass('d-none');
  }

  /* ----------------------------- Create ticket --------------------------- */
  let pendingFiles = [];
  const createModal = new bootstrap.Modal('#createModal');

  function validateFile(f) {
    const ext = f.name.split('.').pop().toLowerCase();
    if (ALLOWED_EXT.indexOf(ext) < 0) return `“${f.name}” – unsupported file type.`;
    if (f.size > MAX_BYTES) return `“${f.name}” – larger than 5 MB.`;
    return null;
  }
  const fmtSize = b => b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(1) + ' MB';

  function addPending(fileList) {
    Array.from(fileList).forEach(function (f) {
      const err = validateFile(f);
      if (err) return HD.toast('warning', 'File skipped', err);
      if (!pendingFiles.some(p => p.name === f.name && p.size === f.size)) pendingFiles.push(f);
    });
    renderPending();
  }
  function renderPending() {
    $('#createFileList').html(pendingFiles.map((f, i) => `<div class="file-item"><div class="file-ic"><i class="bi ${HD.fileIcon(f.name)}"></i></div>
      <div class="flex-grow-1 min-w-0"><div class="fw-semibold truncate-1">${HD.esc(f.name)}</div><small class="text-muted">${fmtSize(f.size)}</small></div>
      <button type="button" class="btn btn-sm btn-light" data-rm="${i}"><i class="bi bi-x-lg"></i></button></div>`).join(''));
  }
  $('#createFileList').on('click', '[data-rm]', function () { pendingFiles.splice($(this).data('rm'), 1); renderPending(); });
  $('#createDrop').on('click', () => $('#createFiles').trigger('click'))
    .on('dragover dragenter', e => { e.preventDefault(); $('#createDrop').addClass('drag'); })
    .on('dragleave drop', e => { e.preventDefault(); $('#createDrop').removeClass('drag'); })
    .on('drop', e => addPending(e.originalEvent.dataTransfer.files));
  $('#createFiles').on('change', function () { addPending(this.files); this.value = ''; });

  function openCreate() {
    $('#createForm')[0].reset(); pendingFiles = []; renderPending();
    $('#createForm .is-invalid').removeClass('is-invalid'); $('#createError').addClass('d-none');
    createModal.show();
  }
  $('#newTicketBtn').on('click', openCreate);

  function setFieldError(name, msg) {
    const $f = $('#createForm [name="' + name + '"]');
    $f.addClass('is-invalid').siblings('.invalid-feedback').text(msg);
  }
  $('#createForm').on('input change', '.is-invalid', function () { $(this).removeClass('is-invalid'); });

  $('#createForm').on('submit', function (e) {
    e.preventDefault();
    $('#createForm .is-invalid').removeClass('is-invalid'); $('#createError').addClass('d-none');
    const data = {
      title: $.trim($('#cTitle').val()), description: $.trim($('#cDesc').val()),
      category: $('#cCategory').val(), priority: $('#cPriority').val()
    };
    let bad = false;
    if (!data.title) { setFieldError('title', 'Please enter a title.'); bad = true; }
    if (!data.category) { setFieldError('category', 'Please choose a category.'); bad = true; }
    if (!data.description) { setFieldError('description', 'Please describe the issue.'); bad = true; }
    if (bad) return;

    const $btn = $('#createSubmit'); HD.setBusy($btn, true, 'Submitting…');
    HD.API.post('/api/tickets/', data).done(function (ticket) {
      uploadSequential(ticket.id, pendingFiles.slice()).always(function (failed) {
        HD.setBusy($btn, false); createModal.hide();
        HD.toast('success', 'Ticket #' + ticket.id + ' created', failed && failed.length
          ? failed.length + ' attachment(s) could not be uploaded – add them from the ticket.' : 'Our team will get back to you shortly.');
        state.page = 1; loadTickets();
      });
    }).fail(function (xhr) {
      HD.setBusy($btn, false);
      const fe = HD.fieldErrors(xhr); let shown = false;
      ['title', 'description', 'category', 'priority'].forEach(k => { if (fe[k]) { setFieldError(k, fe[k]); shown = true; } });
      if (!shown) $('#createError').removeClass('d-none').text(HD.errorMessage(xhr));
    });
  });

  // uploads files one by one; resolves with an array of failures
  function uploadSequential(ticketId, files, onEach) {
    const dfd = $.Deferred(), failed = [];
    (function next(i) {
      if (i >= files.length) return dfd.resolve(failed);
      const fd = new FormData(); fd.append('file', files[i]);
      HD.API.upload('/api/tickets/' + ticketId + '/attachments/', fd).done(function (a) { onEach && onEach(a); })
        .fail(function (x) { failed.push(files[i].name); HD.toast('error', 'Upload failed: ' + files[i].name, HD.errorMessage(x)); })
        .always(function () { next(i + 1); });
    })(0);
    return dfd.promise();
  }

  /* ----------------------------- Ticket detail --------------------------- */
  const detailModal = new bootstrap.Modal('#ticketModal');

  function openTicket(id, keepTab) {
    HD.API.get('/api/tickets/' + id + '/').done(function (t) {
      t._archived = state.view === 'archived';
      current = t; renderDetail(t);
      if (!keepTab) { bootstrap.Tab.getOrCreateInstance($('#ticketModal [data-bs-target="#tabOverview"]')[0]).show(); }
      detailModal.show();
      loadActivity(t.id); loadFiles(t.id); loadConversationLink(t.id);
    }).fail(x => HD.toast('error', 'Cannot open ticket', HD.errorMessage(x)));
  }

  const canManage = t => isAdmin || (isAgent && t.assigned_to === user.username);

  function renderDetail(t) {
    $('#dBadges').html(`<span class="ticket-id">#${t.id}</span>${HD.statusBadge(t.status)}${HD.priorityBadge(t.priority)}${t._archived ? '<span class="badge text-bg-secondary">Archived</span>' : ''}`);
    $('#dTitle').text(t.title);
    $('#dSub').text(`Opened by ${t.created_by} · ${HD.fmtDate(t.created_at)}`);

    const opt = (map, sel) => Object.keys(map).map(k => `<option value="${k}" ${k === sel ? 'selected' : ''}>${map[k]}</option>`).join('');
    const manage = canManage(t) && !t._archived;
    const statusCell = manage ? `<select class="form-select form-select-sm" id="dStatus">${opt(HD.STATUS, t.status)}</select>` : HD.statusBadge(t.status);
    const prioCell = manage ? `<select class="form-select form-select-sm" id="dPriority">${opt(HD.PRIORITY, t.priority)}</select>` : HD.priorityBadge(t.priority);

    let assignBlock = '';
    if (isAdmin && !t._archived) {
      assignBlock = `<div class="hd-card mt-4"><div class="hd-card-body">
        <h6 class="mb-1"><i class="bi bi-person-plus me-1"></i>${t.assigned_to ? 'Reassign ticket' : 'Assign to an agent'}</h6>
        <p class="text-muted small mb-3">Enter the agent's user ID. Assigning also opens a conversation between the agent and the customer.</p>
        <div class="input-group" style="max-width:380px"><span class="input-group-text">Agent ID</span>
        <input type="number" min="1" id="assignId" class="form-control" placeholder="e.g. 4"><button class="btn btn-primary" id="assignBtn">Assign</button></div></div></div>`;
    }

    $('#tabOverview').html(`
      <h6 class="text-muted text-uppercase small mb-2">Description</h6><div class="desc-box mb-4">${HD.esc(t.description)}</div>
      <dl class="detail-grid mb-0">
        <div><dt>Status</dt><dd>${statusCell}</dd></div>
        <div><dt>Priority</dt><dd>${prioCell}</dd></div>
        <div><dt>Category</dt><dd>${HD.esc(t.category_name)}</dd></div>
        <div><dt>Assigned to</dt><dd>${t.assigned_to ? `<span class="d-inline-flex align-items-center gap-2">${HD.avatar(t.assigned_to, 'sm')}${HD.esc(t.assigned_to)}</span>` : '<span class="text-muted">Unassigned</span>'}</dd></div>
        <div><dt>Created by</dt><dd><span class="d-inline-flex align-items-center gap-2">${HD.avatar(t.created_by, 'sm')}${HD.esc(t.created_by)}</span></dd></div>
        <div><dt>Last updated</dt><dd>${HD.fmtDate(t.updated_at)}</dd></div>
      </dl>${assignBlock}`);

    renderFooter(t, convoByTicket && convoByTicket[t.id]);
  }

  function renderFooter(t, convoId) {
    let left = '<span class="text-muted small" id="chatHint"></span>';
    if (convoId) left = `<a href="/chat/?c=${convoId}" class="btn btn-soft"><i class="bi bi-chat-dots me-1"></i>Open conversation</a>`;
    else if (convoByTicket) left = `<span class="text-muted small"><i class="bi bi-chat-dots me-1"></i>${t.assigned_to ? 'Conversation not available.' : 'Chat opens once an agent is assigned.'}</span>`;
    let right = '<button class="btn btn-light" data-bs-dismiss="modal">Close</button>';
    if (isAdmin) right = (t._archived
      ? '<button class="btn btn-outline-success" id="restoreBtn"><i class="bi bi-arrow-counterclockwise me-1"></i>Restore</button>'
      : '<button class="btn btn-outline-danger" id="archiveBtn"><i class="bi bi-archive me-1"></i>Archive</button>') + right;
    $('#dFooter').html(`<div>${left}</div><div class="d-flex gap-2">${right}</div>`);
  }

  function loadConversationLink(ticketId) {
    const use = () => renderFooter(current, convoByTicket[ticketId]);
    if (convoByTicket) return use();
    HD.API.getAll('/api/conversations/').done(function (list) {
      convoByTicket = {}; list.forEach(c => convoByTicket[c.ticket] = c.id); if (current && current.id === ticketId) use();
    });
  }

  /* --- status / priority / assign / archive actions --- */
  $('#tabOverview').on('change', '#dStatus', function () {
    const $s = $(this), prev = current.status, val = this.value; $s.prop('disabled', true);
    HD.API.patch('/api/tickets/' + current.id + '/status/', { status: val }).done(function (t) {
      HD.toast('success', 'Status updated', 'Ticket is now ' + HD.STATUS[val] + '.');
      current = Object.assign(current, t); renderDetail(current); renderFooter(current, convoByTicket && convoByTicket[current.id]); loadActivity(current.id); loadTickets();
    }).fail(function (x) { $s.val(prev).prop('disabled', false); HD.toast('error', 'Could not update status', HD.errorMessage(x)); });
  });
  $('#tabOverview').on('change', '#dPriority', function () {
    const $s = $(this), prev = current.priority, val = this.value; $s.prop('disabled', true);
    HD.API.patch('/api/tickets/' + current.id + '/', { priority: val }).done(function (t) {
      HD.toast('success', 'Priority updated', 'Priority set to ' + HD.PRIORITY[val] + '.');
      current = Object.assign(current, t); renderDetail(current); renderFooter(current, convoByTicket && convoByTicket[current.id]); loadActivity(current.id); loadTickets();
    }).fail(function (x) { $s.val(prev).prop('disabled', false); HD.toast('error', 'Could not update priority', HD.errorMessage(x)); });
  });
  $('#tabOverview').on('click', '#assignBtn', function () {
    const id = parseInt($('#assignId').val(), 10);
    if (!id) return HD.toast('warning', 'Agent ID required', 'Enter the numeric user ID of a support agent.');
    const $b = $(this); HD.setBusy($b, true, 'Assigning…');
    HD.API.patch('/api/tickets/' + current.id + '/assign/', { agent_id: id }).done(function (t) {
      HD.toast('success', 'Ticket assigned', 'Assigned to ' + t.assigned_to + '. A conversation has been opened.');
      convoByTicket = null; current = Object.assign(current, t); renderDetail(current); loadConversationLink(current.id); loadActivity(current.id); loadTickets();
    }).fail(function (x) {
      HD.setBusy($b, false);
      HD.toast('error', 'Could not assign', x.status === 404 ? 'No support agent found with ID ' + id + '.' : HD.errorMessage(x));
    });
  });
  $('#dFooter').on('click', '#archiveBtn', function () {
    HD.confirm({ title: 'Archive this ticket?', message: 'It will be hidden from the customer and agent. You can restore it later.', confirmText: 'Archive', variant: 'danger', icon: 'bi-archive' }).then(function (ok) {
      if (!ok) return;
      HD.API.post('/api/tickets/' + current.id + '/archive/').done(function () {
        HD.toast('success', 'Ticket archived'); detailModal.hide(); loadTickets();
      }).fail(x => HD.toast('error', 'Could not archive', HD.errorMessage(x)));
    });
  });
  $('#dFooter').on('click', '#restoreBtn', function () {
    HD.API.post('/api/tickets/' + current.id + '/restore/').done(function () {
      HD.toast('success', 'Ticket restored'); detailModal.hide(); loadTickets();
    }).fail(x => HD.toast('error', 'Could not restore', HD.errorMessage(x)));
  });

  /* ------------------------------- Activity ------------------------------ */
  function loadActivity(id) {
    $('#tabActivity').html('<div class="skeleton" style="height:90px"></div>');
    HD.API.getAll('/api/tickets/' + id + '/activities/').done(function (list) {
      if (!list.length) return $('#tabActivity').html('<div class="empty-state"><i class="bi bi-clock-history"></i>No activity yet.</div>');
      $('#tabActivity').html('<ul class="timeline">' + list.map(a => `<li class="act-${HD.esc(a.action)}">
        <div class="fw-semibold">${HD.esc(a.description)}</div>
        <div class="when">${HD.esc(a.performed_by || 'System')} · ${HD.fmtDate(a.created_at)}</div></li>`).join('') + '</ul>');
    }).fail(x => $('#tabActivity').html(`<div class="text-danger">${HD.esc(HD.errorMessage(x))}</div>`));
  }

  /* ----------------------------- Attachments ----------------------------- */
  const fileName = a => { try { return decodeURIComponent((a.file || '').split('/').pop().split('?')[0]) || 'file'; } catch (e) { return 'file'; } };

  function loadFiles(id) {
    $('#tabFiles').html(`<div class="dropzone mb-3" id="fileDrop"><i class="bi bi-cloud-arrow-up"></i><div><b>Click to upload</b> or drag &amp; drop</div>
      <small>PDF, PNG, JPG, DOC, DOCX, TXT · max 5 MB</small></div>
      <input type="file" id="fileInput" class="d-none" multiple accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.txt">
      <div class="progress d-none mb-2" style="height:6px" id="upProg"><div class="progress-bar progress-bar-striped progress-bar-animated w-100"></div></div><div id="fileList"><div class="skeleton" style="height:56px"></div></div>`);
    refreshFiles(id);
  }
  function refreshFiles(id) {
    HD.API.getAll('/api/tickets/' + id + '/attachments/list/').done(function (list) {
      $('#fileCount').text(list.length || '');
      $('#fileList').html(list.length ? list.map(a => `<div class="file-item"><div class="file-ic"><i class="bi ${HD.fileIcon(fileName(a))}"></i></div>
        <div class="flex-grow-1 min-w-0"><div class="fw-semibold truncate-1">${HD.esc(fileName(a))}</div><small class="text-muted">${HD.esc(a.uploaded_by || 'Unknown')} · ${HD.fmtDate(a.uploaded_at)}</small></div>
        <button class="btn btn-soft btn-sm" data-dl="${a.id}" data-name="${HD.esc(fileName(a))}"><i class="bi bi-download me-1"></i>Download</button></div>`).join('')
        : '<div class="text-muted text-center py-3">No attachments yet.</div>');
    }).fail(x => $('#fileList').html(`<div class="text-danger">${HD.esc(HD.errorMessage(x))}</div>`));
  }
  $('#tabFiles').on('click', '[data-dl]', function () {
    const $b = $(this); HD.setBusy($b, true, 'Downloading…');
    HD.API.download('/api/attachments/' + $b.data('dl') + '/download/', $b.data('name'))
      .fail(x => HD.toast('error', 'Download failed', HD.errorMessage(x))).always(() => HD.setBusy($b, false));
  });
  $('#tabFiles').on('click', '#fileDrop', () => $('#fileInput').trigger('click'))
    .on('dragover dragenter', '#fileDrop', function (e) { e.preventDefault(); $(this).addClass('drag'); })
    .on('dragleave drop', '#fileDrop', function (e) { e.preventDefault(); $(this).removeClass('drag'); })
    .on('drop', '#fileDrop', e => uploadFiles(e.originalEvent.dataTransfer.files))
    .on('change', '#fileInput', function () { uploadFiles(this.files); this.value = ''; });

  function uploadFiles(fileList) {
    const files = Array.from(fileList).filter(function (f) {
      const err = validateFile(f); if (err) HD.toast('warning', 'File skipped', err); return !err;
    });
    if (!files.length) return;
    $('#upProg').removeClass('d-none');
    uploadSequential(current.id, files).always(function (failed) {
      $('#upProg').addClass('d-none');
      if (failed.length < files.length) HD.toast('success', 'Upload complete', (files.length - failed.length) + ' file(s) attached.');
      refreshFiles(current.id);
    });
  }

  /* ------------------------------ Live updates --------------------------- */
  $(document).on('hd:notification', HD.debounce(function (e, n) {
    if (n && n.notification_type === 'NEW_MESSAGE') return; // chat messages don't change tickets
    loadTickets();
    if (current && $('#ticketModal').hasClass('show') && !$('#assignId').is(':focus')) openTicket(current.id, true);
  }, 1000));

  /* --------------------------------- Init -------------------------------- */
  loadTickets();
  if (qs.get('new') === '1' && isCustomer) openCreate();
  if (qs.get('open')) openTicket(parseInt(qs.get('open'), 10));
  if (qs.get('new') || qs.get('open') || qs.get('status') || qs.get('view')) history.replaceState(null, '', '/tickets/');
})(jQuery, window.HD);
