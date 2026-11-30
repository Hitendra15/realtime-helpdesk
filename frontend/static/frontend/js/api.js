/* ==========================================================================
   Helpdesk core – auth, jQuery AJAX wrapper (JWT + auto refresh), helpers
   ========================================================================== */
window.HD = (function ($) {
  'use strict';

  const K = { access: 'access_token', refresh: 'refresh_token', user: 'user' };

  const STATUS = { OPEN: 'Open', IN_PROGRESS: 'In Progress', RESOLVED: 'Resolved', CLOSED: 'Closed' };
  const PRIORITY = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', URGENT: 'Urgent' };
  const ROLE = { CUSTOMER: 'Customer', AGENT: 'Support Agent', ADMIN: 'Admin' };

  /* ------------------------------ Auth ---------------------------------- */
  const Auth = {
    access: () => localStorage.getItem(K.access),
    refresh: () => localStorage.getItem(K.refresh),
    user() {
      try { return JSON.parse(localStorage.getItem(K.user)); } catch (e) { return null; }
    },
    save(data) {
      localStorage.setItem(K.access, data.access);
      if (data.refresh) localStorage.setItem(K.refresh, data.refresh);
      if (data.user) localStorage.setItem(K.user, JSON.stringify(data.user));
    },
    clear() { [K.access, K.refresh, K.user].forEach(k => localStorage.removeItem(k)); },
    isLoggedIn() { return !!(Auth.access() && Auth.user()); },
    logout() { Auth.clear(); window.location.href = '/login/'; },
    require() {
      if (!Auth.isLoggedIn()) { Auth.clear(); window.location.href = '/login/'; return false; }
      return true;
    },
    // seconds until the access token expires (JWT 'exp')
    secondsLeft() {
      try {
        const p = JSON.parse(atob(Auth.access().split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        return p.exp - Math.floor(Date.now() / 1000);
      } catch (e) { return 0; }
    }
  };

  /* --------------------------- Token refresh ----------------------------- */
  let refreshing = null; // single-flight promise
  function refreshToken() {
    if (refreshing) return refreshing;
    const refresh = Auth.refresh();
    if (!refresh) return $.Deferred().reject().promise();
    refreshing = $.ajax({
      url: '/api/token/refresh/', method: 'POST', contentType: 'application/json',
      data: JSON.stringify({ refresh })
    }).then(function (res) {
      Auth.save({ access: res.access, refresh: res.refresh });
      return res.access;
    }).always(function () { refreshing = null; });
    return refreshing;
  }

  /* ------------------------------- AJAX ---------------------------------- */
  // request(method, url, data, options) -> jQuery promise (resolves with parsed JSON)
  function request(method, url, data, opts) {
    opts = opts || {};
    const dfd = $.Deferred();

    function send(retried) {
      const cfg = {
        url: url, method: method,
        headers: { 'Authorization': 'Bearer ' + Auth.access() }
      };
      if (opts.dataType !== null) cfg.dataType = opts.dataType || 'json'; // null = let jQuery decide (blobs)
      if (opts.formData) {
        cfg.data = data; cfg.processData = false; cfg.contentType = false;
        if (opts.progress) {
          cfg.xhr = function () {
            const x = $.ajaxSettings.xhr();
            if (x.upload) x.upload.addEventListener('progress', function (e) {
              if (e.lengthComputable) opts.progress(Math.round(e.loaded / e.total * 100));
            });
            return x;
          };
        }
      } else if (method === 'GET') {
        cfg.data = data;
      } else if (data !== undefined) {
        cfg.contentType = 'application/json'; cfg.data = JSON.stringify(data);
      }
      if (opts.xhrFields) cfg.xhrFields = opts.xhrFields;

      $.ajax(cfg).done(function (res, st, xhr) { dfd.resolve(res, xhr); })
        .fail(function (xhr) {
          if (xhr.status === 401 && !retried && Auth.refresh()) {
            refreshToken().done(function () { send(true); })
              .fail(function () { Auth.logout(); dfd.reject(xhr); });
          } else if (xhr.status === 401 && retried) {
            Auth.logout(); dfd.reject(xhr);
          } else { dfd.reject(xhr); }
        });
    }
    send(false);
    return dfd.promise();
  }

  const API = {
    get: (u, d, o) => request('GET', u, d, o),
    post: (u, d, o) => request('POST', u, d === undefined ? {} : d, o),
    patch: (u, d, o) => request('PATCH', u, d === undefined ? {} : d, o),
    put: (u, d, o) => request('PUT', u, d, o),
    upload: (u, fd, progress) => request('POST', u, fd, { formData: true, progress }),
    // follow DRF pagination `next` links and return every result
    getAll(url, params) {
      const dfd = $.Deferred(); let all = [];
      (function page(u, p) {
        API.get(u, p).done(function (res) {
          if (Array.isArray(res)) return dfd.resolve(res);
          all = all.concat(res.results || []);
          if (res.next) { const n = new URL(res.next); page(n.pathname + n.search); } else dfd.resolve(all);
        }).fail(dfd.reject);
      })(url, params);
      return dfd.promise();
    },
    // authenticated file download (Authorization header can't be sent by a plain <a href>)
    download(url, filename) {
      return request('GET', url, undefined, { xhrFields: { responseType: 'blob' }, dataType: null })
        .done(function (blob) {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob); a.download = filename || 'download';
          document.body.appendChild(a); a.click();
          setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
        });
    }
  };

  /* --------------------------- Error parsing ----------------------------- */
  // Handles: {success:false,error:{detail|field:[..]}}, {detail}, {error:"..."}, {message}
  function errorBody(xhr) {
    const r = xhr && xhr.responseJSON;
    if (!r) return null;
    return (r.error !== undefined && r.error !== null) ? r.error : r;
  }
  function errorMessage(xhr, fallback) {
    fallback = fallback || 'Something went wrong. Please try again.';
    if (!xhr || xhr.status === 0) return 'Cannot reach the server. Check your connection.';
    if (xhr.status === 429) return 'Too many requests – please slow down and try again later.';
    const b = errorBody(xhr);
    if (!b) return fallback;
    if (typeof b === 'string') return b;
    if (b.detail) return String(b.detail);
    if (b.error && typeof b.error === 'string') return b.error;
    if (b.message) return String(b.message);
    const parts = [];
    Object.keys(b).forEach(function (k) {
      const v = Array.isArray(b[k]) ? b[k].join(' ') : (typeof b[k] === 'string' ? b[k] : '');
      if (v) parts.push((k === 'non_field_errors' ? '' : label(k) + ': ') + v);
    });
    return parts.join(' • ') || fallback;
  }
  function fieldErrors(xhr) {
    const b = errorBody(xhr), out = {};
    if (b && typeof b === 'object') Object.keys(b).forEach(function (k) {
      out[k] = Array.isArray(b[k]) ? b[k].join(' ') : (typeof b[k] === 'string' ? b[k] : '');
    });
    return out;
  }
  function label(k) { return k.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()); }

  /* ------------------------------ Helpers -------------------------------- */
  const esc = s => String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const initials = n => { n = (n || '?').trim(); return esc(n.slice(0, 2)); };
  const hue = n => { let h = 0; String(n || '').split('').forEach(c => h = (h * 31 + c.charCodeAt(0)) % 360); return h; };
  const avatar = (name, size) =>
    `<span class="avatar ${size ? 'avatar-' + size : ''}" style="background:linear-gradient(135deg,hsl(${hue(name)} 70% 52%),hsl(${(hue(name) + 40) % 360} 70% 45%))">${initials(name)}</span>`;

  const parseDate = s => s ? new Date(s) : null;
  function fmtDate(s) {
    const d = parseDate(s); if (!d || isNaN(d)) return '—';
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' +
      d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  function fmtTime(s) {
    const d = parseDate(s); return d && !isNaN(d) ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '';
  }
  function timeAgo(s) {
    const d = parseDate(s); if (!d || isNaN(d)) return '';
    const sec = Math.floor((Date.now() - d.getTime()) / 1000);
    if (sec < 45) return 'just now';
    if (sec < 3600) return Math.floor(sec / 60) + ' min ago';
    if (sec < 86400) return Math.floor(sec / 3600) + ' hr ago';
    if (sec < 604800) return Math.floor(sec / 86400) + ' d ago';
    return fmtDate(s).split(',')[0];
  }
  const statusBadge = s => `<span class="badge-soft st-${esc(s)}">${esc(STATUS[s] || s)}</span>`;
  const priorityBadge = p => `<span class="badge-soft pr-${esc(p)}">${esc(PRIORITY[p] || p)}</span>`;

  function fileIcon(name) {
    const ext = (name.split('.').pop() || '').toLowerCase();
    if (['png', 'jpg', 'jpeg'].includes(ext)) return 'bi-file-earmark-image';
    if (ext === 'pdf') return 'bi-file-earmark-pdf';
    if (['doc', 'docx'].includes(ext)) return 'bi-file-earmark-word';
    return 'bi-file-earmark-text';
  }

  /* ------------------------------- Toast --------------------------------- */
  const TOAST_ICON = { success: 'bi-check-circle-fill', error: 'bi-x-octagon-fill', info: 'bi-info-circle-fill', warning: 'bi-exclamation-triangle-fill' };
  function toast(type, title, msg, onClick) {
    let $stack = $('#toastStack');
    if (!$stack.length) $stack = $('<div id="toastStack" class="toast-stack"></div>').appendTo('body');
    const $t = $(`<div class="hd-toast ${type}" role="status"><i class="bi ${TOAST_ICON[type] || TOAST_ICON.info} t-ic"></i>
      <div class="flex-grow-1"><div class="t-title">${esc(title)}</div>${msg ? `<div class="t-msg">${esc(msg)}</div>` : ''}</div>
      <button type="button" class="btn-close btn-sm" aria-label="Close"></button></div>`);
    $t.find('.btn-close').on('click', e => { e.stopPropagation(); dismiss(); });
    if (onClick) $t.css('cursor', 'pointer').on('click', function () { onClick(); dismiss(); });
    function dismiss() { $t.fadeOut(180, () => $t.remove()); }
    $stack.append($t); setTimeout(dismiss, type === 'error' ? 6500 : 4500);
  }

  /* ------------------------------ Confirm -------------------------------- */
  function confirmDialog(o) {
    return new Promise(function (resolve) {
      let $m = $('#confirmModal');
      if (!$m.length) {
        $m = $(`<div class="modal fade" id="confirmModal" tabindex="-1" aria-hidden="true"><div class="modal-dialog modal-dialog-centered modal-sm"><div class="modal-content">
          <div class="modal-body text-center p-4"><div class="stat-icon mx-auto mb-3" id="cfIcon"></div><h5 id="cfTitle"></h5><p class="text-muted mb-4" id="cfMsg"></p>
          <div class="d-flex gap-2"><button class="btn btn-light flex-fill" data-bs-dismiss="modal">Cancel</button><button class="btn flex-fill" id="cfOk"></button></div></div></div></div></div>`).appendTo('body');
      }
      const variant = o.variant || 'primary';
      $m.find('#cfIcon').attr('class', 'stat-icon mx-auto mb-3 ' + (variant === 'danger' ? 'ic-red' : 'ic-violet')).html(`<i class="bi ${o.icon || 'bi-question-circle'}"></i>`);
      $m.find('#cfTitle').text(o.title || 'Are you sure?'); $m.find('#cfMsg').text(o.message || '');
      const $ok = $m.find('#cfOk').attr('class', 'btn flex-fill btn-' + variant).text(o.confirmText || 'Confirm');
      const modal = bootstrap.Modal.getOrCreateInstance($m[0]); let decided = false;
      $ok.off('click').on('click', function () { decided = true; modal.hide(); resolve(true); });
      $m.off('hidden.bs.modal').on('hidden.bs.modal', function () { if (!decided) resolve(false); });
      modal.show();
    });
  }

  /* ----------------------------- Pagination ------------------------------ */
  function pager($el, count, page, size, onChange) {
    const pages = Math.max(1, Math.ceil(count / size));
    if (count <= size) { $el.empty(); return; }
    const from = (page - 1) * size + 1, to = Math.min(page * size, count);
    let nums = [];
    const start = Math.max(1, Math.min(page - 2, pages - 4)), end = Math.min(pages, start + 4);
    for (let i = start; i <= end; i++) nums.push(i);
    const li = (p, html, dis, act) => `<li class="page-item ${dis ? 'disabled' : ''} ${act ? 'active' : ''}"><a class="page-link" href="#" data-p="${p}">${html}</a></li>`;
    $el.html(`<div class="d-flex flex-wrap justify-content-between align-items-center gap-2 px-3 py-3">
      <small class="text-muted">Showing <b>${from}–${to}</b> of <b>${count}</b></small>
      <ul class="pagination">${li(page - 1, '<i class="bi bi-chevron-left"></i>', page <= 1)}${nums.map(n => li(n, n, false, n === page)).join('')}${li(page + 1, '<i class="bi bi-chevron-right"></i>', page >= pages)}</ul></div>`);
    $el.off('click').on('click', 'a.page-link', function (e) {
      e.preventDefault(); const p = +$(this).data('p');
      if (p >= 1 && p <= pages && p !== page) onChange(p);
    });
  }

  /* -------------------------------- WS ----------------------------------- */
  function wsUrl(path) {
    return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + path + '?token=' + encodeURIComponent(Auth.access());
  }
  // make sure the token we put in a websocket URL isn't about to expire
  function freshToken() {
    const d = $.Deferred();
    if (Auth.secondsLeft() > 30) return d.resolve().promise();
    refreshToken().always(() => d.resolve());
    return d.promise();
  }

  function debounce(fn, ms) { let t; return function () { const a = arguments, c = this; clearTimeout(t); t = setTimeout(() => fn.apply(c, a), ms); }; }
  function setBusy($btn, busy, text) {
    if (busy) { $btn.data('orig', $btn.html()).prop('disabled', true).html(`<span class="spinner-border spinner-btn me-2"></span>${esc(text || 'Please wait…')}`); }
    else { $btn.prop('disabled', false).html($btn.data('orig')); }
  }

  return { Auth, API, STATUS, PRIORITY, ROLE, esc, avatar, fmtDate, fmtTime, timeAgo, statusBadge, priorityBadge,
    fileIcon, toast, confirm: confirmDialog, pager, wsUrl, freshToken, errorMessage, fieldErrors, debounce, setBusy, refreshToken };
})(jQuery);
