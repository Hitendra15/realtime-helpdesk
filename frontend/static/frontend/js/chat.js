/* ==========================================================================
   Chat – conversation list, REST history, WebSocket live messages, read receipts
   ========================================================================== */
(function ($, HD) {
  'use strict';
  const user = HD.Auth.user();
  if (!user) return;
  const isAdmin = user.role === 'ADMIN';

  let convos = [], active = null, msgs = [], nextUrl = null;
  let ws = null, wsRetry = 0, wsConvo = null, authRetried = false, manualClose = false;
  const seen = new Set();            // ids of my messages that someone else has read
  const sentRead = new Set();        // ids I have already reported as read

  /* ------------------------------ Conversation list ---------------------- */
  const peer = c => user.role === 'CUSTOMER' ? (c.agent || null) : c.customer;
  const peerLabel = c => peer(c) || 'Awaiting agent';

  function renderList() {
    const q = $.trim($('#convSearch').val()).toLowerCase();
    const list = convos.filter(c => !q || (c.ticket_title + ' ' + (c.customer || '') + ' ' + (c.agent || '') + ' #' + c.ticket).toLowerCase().includes(q));
    if (!convos.length) {
      $('#convList').html(`<div class="empty-state"><i class="bi bi-chat-square-dots"></i><h6>No conversations yet</h6>
        <p class="mb-0">${user.role === 'CUSTOMER' ? 'A chat opens as soon as an agent is assigned to your ticket.' : 'Conversations appear when tickets are assigned.'}</p></div>`);
      return;
    }
    if (!list.length) return $('#convList').html('<div class="empty-state"><i class="bi bi-search"></i>No matches.</div>');
    $('#convList').html(list.map(c => `<div class="chat-item ${active && active.id === c.id ? 'active' : ''}" data-id="${c.id}">
      ${HD.avatar(peerLabel(c))}
      <div class="flex-grow-1 min-w-0"><div class="d-flex justify-content-between gap-2"><span class="name truncate-1">${HD.esc(peerLabel(c))}</span><small class="text-muted text-nowrap">${HD.timeAgo(c.updated_at)}</small></div>
      <div class="truncate-1 small text-muted"><span class="fw-semibold">#${c.ticket}</span> ${HD.esc(c.ticket_title)}</div>
      ${c.is_active ? '' : '<span class="badge text-bg-secondary mt-1">Closed</span>'}</div></div>`).join(''));
  }

  function loadConversations(openId) {
    HD.API.getAll('/api/conversations/').done(function (list) {
      convos = list.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
      renderList();
      if (openId) { const c = convos.find(x => x.id === openId); if (c) openConversation(c); }
    }).fail(x => $('#convList').html(`<div class="p-4 text-danger">${HD.esc(HD.errorMessage(x))}</div>`));
  }
  $('#convSearch').on('input', HD.debounce(renderList, 200));
  $('#convList').on('click', '.chat-item', function () {
    const c = convos.find(x => x.id === +$(this).data('id')); if (c) openConversation(c);
  });
  $('#chatBack').on('click', () => { $('#chatShell').removeClass('show-pane'); });

  /* ------------------------------- Open convo ---------------------------- */
  function openConversation(c) {
    if (active && active.id === c.id) { $('#chatShell').addClass('show-pane'); return; }
    closeWs();
    active = c; msgs = []; nextUrl = null; seen.clear(); sentRead.clear();
    history.replaceState(null, '', '/chat/?c=' + c.id);
    renderList();
    $('#chatPlaceholder').addClass('d-none'); $('#chatActive').removeClass('d-none').addClass('d-flex');
    $('#chatShell').addClass('show-pane');
    $('#chatAvatar').html(HD.avatar(peerLabel(c), 'lg'));
    $('#chatTitle').text(`#${c.ticket} · ${c.ticket_title}`);
    $('#chatPeople').text(`Customer: ${c.customer || '—'} · Agent: ${c.agent || 'unassigned'}`);
    $('#chatTicketLink').attr('href', '/tickets/?open=' + c.ticket);
    setComposer();
    $('#chatMessages').html('<div class="skeleton" style="height:48px;width:55%"></div><div class="skeleton align-self-end" style="height:48px;width:45%"></div><div class="skeleton" style="height:48px;width:60%"></div>');
    loadMessages(c.id, true);
    connectWs(c.id);
  }

  function setComposer() {
    const closed = !active.is_active;
    const blocked = isAdmin || closed;
    $('#chatForm').toggleClass('d-none', blocked);
    $('#chatNotice').toggleClass('d-none', !blocked).html(isAdmin
      ? '<i class="bi bi-eye me-1"></i>You are viewing this conversation as an admin. Admins can read but not send messages.'
      : '<i class="bi bi-lock me-1"></i>This conversation is closed.');
  }

  /* ------------------------------- History ------------------------------- */
  function loadMessages(id, first) {
    const url = first ? '/api/conversations/' + id + '/messages/' : nextUrl;
    const req = first ? HD.API.get(url, { ordering: '-created_at' }) : (function () { const n = new URL(nextUrl); return HD.API.get(n.pathname + n.search); })();
    req.done(function (res) {
      if (!active || active.id !== id) return;
      const older = (res.results || []).slice().reverse();      // API returns newest first
      nextUrl = res.next || null;
      msgs = first ? older : older.concat(msgs);
      const box = $('#chatMessages')[0], prevH = box.scrollHeight;
      renderMessages();
      if (first) box.scrollTop = box.scrollHeight; else box.scrollTop = box.scrollHeight - prevH;
      if (first) markReadIfPossible();
    }).fail(x => $('#chatMessages').html(`<div class="chat-placeholder text-danger"><i class="bi bi-exclamation-triangle"></i><p>${HD.esc(HD.errorMessage(x))}</p></div>`));
  }
  $('#chatMessages').on('click', '#loadEarlier', function () { HD.setBusy($(this), true, 'Loading…'); loadMessages(active.id, false); });

  /* ------------------------------ Rendering ------------------------------ */
  const dayLabel = s => {
    const d = new Date(s), t = new Date(), y = new Date(Date.now() - 864e5);
    const same = (a, b) => a.toDateString() === b.toDateString();
    return same(d, t) ? 'Today' : same(d, y) ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  };
  function msgHtml(m, prev) {
    const mine = m.sender === user.username;
    let html = '';
    if (!prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString())
      html += `<div class="day-divider">${dayLabel(m.created_at)}</div>`;
    const newGroup = !prev || prev.sender !== m.sender || html;
    html += `<div class="msg-row ${mine ? 'mine' : 'theirs'}" data-id="${m.id || ''}">
      ${!mine && newGroup ? `<div class="msg-sender">${HD.esc(m.sender)}</div>` : ''}
      <div class="bubble">${HD.esc(m.content)}</div>
      <div class="msg-meta"><span>${HD.fmtTime(m.created_at)}</span>${mine ? tick(m.id) : ''}</div></div>`;
    return html;
  }
  const tick = id => seen.has(id) ? '<span class="tick seen" title="Seen"><i class="bi bi-check2-all"></i></span>' : '<span class="tick" title="Sent"><i class="bi bi-check2"></i></span>';

  function renderMessages() {
    if (!msgs.length) {
      $('#chatMessages').html(`<div class="chat-placeholder"><i class="bi bi-chat-heart"></i><p class="mt-2 mb-0">No messages yet. Say hello 👋</p></div>`);
      return;
    }
    const top = nextUrl ? '<div class="text-center mb-2"><button class="btn btn-soft btn-sm" id="loadEarlier"><i class="bi bi-arrow-up me-1"></i>Load earlier messages</button></div>' : '';
    $('#chatMessages').html(top + msgs.map((m, i) => msgHtml(m, msgs[i - 1])).join(''));
  }

  function appendLive(m) {
    if (m.id && msgs.some(x => x.id === m.id)) return;             // de-duplicate
    const box = $('#chatMessages')[0], nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 140;
    const first = !msgs.length; msgs.push(m);
    if (first) renderMessages(); else $('#chatMessages').append(msgHtml(m, msgs[msgs.length - 2]));
    if (nearBottom || m.sender === user.username) box.scrollTop = box.scrollHeight;
  }

  /* ------------------------------- WebSocket ----------------------------- */
  function setConn(state, text) {
    $('#connDot').attr('class', 'conn-dot ' + state); $('#connText').text(text);
    $('#chatSend').prop('disabled', state !== 'on'); $('#chatInput').prop('placeholder', state === 'on' ? 'Type your message…  (Enter to send, Shift+Enter for a new line)' : 'Reconnecting…');
  }
  function closeWs() {
    manualClose = true; if (ws) { try { ws.close(); } catch (e) { } } ws = null; wsRetry = 0; authRetried = false;
  }
  function connectWs(id) {
    manualClose = false; wsConvo = id; setConn('connecting', 'Connecting…');
    HD.freshToken().always(function () {
      if (!active || active.id !== id) return;
      const sock = new WebSocket(HD.wsUrl('/ws/conversations/' + id + '/'));
      ws = sock;
      sock.onopen = () => { wsRetry = 0; };
      sock.onmessage = function (e) {
        let d; try { d = JSON.parse(e.data); } catch (x) { return; }
        if (!active || active.id !== id) return;
        if (d.type === 'connection_established') { setConn('on', 'Live'); markReadIfPossible(); }
        else if (d.type === 'chat_message') {
          appendLive({ id: d.id, sender: d.sender, content: d.message, created_at: d.created_at });
          if (d.sender !== user.username) markReadIfPossible();
          bumpConversation(id);
        } else if (d.type === 'messages_read') {
          if (d.reader_id !== user.id) d.message_ids.forEach(mid => { seen.add(mid); $(`.msg-row[data-id="${mid}"] .tick`).replaceWith(tick(mid)); });
        } else if (d.type === 'error') HD.toast('error', 'Chat error', d.message);
      };
      sock.onclose = function (e) {
        if (sock !== ws || manualClose) return;
        if (e.code === 4403) { setConn('', 'No access'); return HD.toast('error', 'Access denied', 'You are not allowed to join this conversation.'); }
        if (e.code === 4401 && !authRetried) { authRetried = true; HD.refreshToken().always(() => connectWs(id)); return; }
        setConn('connecting', 'Reconnecting…');
        setTimeout(() => { if (active && active.id === id && !manualClose) connectWs(id); }, Math.min(15000, 1000 * Math.pow(2, wsRetry++)));
      };
    });
  }
  function bumpConversation(id) {
    const c = convos.find(x => x.id === id); if (!c) return;
    c.updated_at = new Date().toISOString(); convos.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at)); renderList();
  }
  function markReadIfPossible() {
    if (!ws || ws.readyState !== 1 || isAdmin) return;
    const ids = msgs.filter(m => m.id && m.sender !== user.username && !sentRead.has(m.id)).map(m => m.id).slice(-100);
    if (!ids.length) return;
    ids.forEach(i => sentRead.add(i));
    ws.send(JSON.stringify({ type: 'mark_read', message_ids: ids }));
  }

  /* ------------------------------- Composer ------------------------------ */
  const $input = $('#chatInput');
  function autoGrow() { $input.css('height', 'auto').css('height', Math.min(130, $input[0].scrollHeight) + 'px'); }
  $input.on('input', autoGrow).on('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#chatForm').trigger('submit'); }
  });
  $('#chatForm').on('submit', function (e) {
    e.preventDefault();
    const text = $.trim($input.val());
    if (!text || !ws || ws.readyState !== 1) return;
    ws.send(JSON.stringify({ message: text }));
    $input.val('').css('height', 'auto').trigger('focus');
  });

  /* --------------------------- Live list updates ------------------------- */
  $(document).on('hd:notification', function (e, n) {
    if (n.notification_type === 'TICKET_ASSIGNED') loadConversations();
  });
  $(window).on('beforeunload', closeWs);

  loadConversations(parseInt(new URLSearchParams(location.search).get('c'), 10) || null);
})(jQuery, window.HD);
