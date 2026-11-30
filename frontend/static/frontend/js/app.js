
/* ==========================================================================
   App Shell
   - Authentication guard
   - Role-based sidebar
   - User profile
   - Notification bell
   - Real-time notification WebSocket
   ========================================================================== */

(function ($, HD) {
    'use strict';

    /* -------------------------- Authentication -------------------------- */

    if (!HD.Auth.require()) {
        return;
    }

    const user = HD.Auth.user();

    if (!user || !user.role) {
        HD.Auth.logout();
        return;
    }

    const page = $('body').data('page');

    window.HD_USER = user;

    /* ---------------------------- Sidebar -------------------------------- */

    const ticketsLabel = {
        CUSTOMER: 'My Tickets',
        AGENT: 'Assigned Tickets',
        ADMIN: 'All Tickets'
    }[user.role] || 'Tickets';

    const NAV = [
        {
            key: 'dashboard',
            href: '/dashboard/',
            icon: 'bi-grid-1x2-fill',
            label: 'Dashboard'
        },
        {
            key: 'tickets',
            href: '/tickets/',
            icon: 'bi-ticket-detailed-fill',
            label: ticketsLabel
        },
        {
            key: 'chat',
            href: '/chat/',
            icon: 'bi-chat-dots-fill',
            label: 'Conversations'
        },
        {
            key: 'notifications',
            href: '/notifications/',
            icon: 'bi-bell-fill',
            label: 'Notifications',
            badge: true
        }
    ];

    $('#sidebarNav').html(
        NAV.map(n => `
            <li>
                <a href="${n.href}" class="${n.key === page ? 'active' : ''}">
                    <i class="bi ${n.icon}"></i>
                    <span>${n.label}</span>
                    ${
                        n.badge
                            ? '<span class="badge rounded-pill bg-danger nav-badge d-none" id="navNotifBadge">0</span>'
                            : ''
                    }
                </a>
            </li>
        `).join('')
    );

    /* -------------------------- User Profile ----------------------------- */

    $('.js-user-name').text(user.username || 'User');

    $('.js-user-role').text(
        HD.ROLE[user.role] || user.role
    );

    $('.js-user-avatar').replaceWith(
        HD.avatar(user.username || 'User')
    );

    $('.js-user-email').text(user.email || '');

    /* -------------------------- Sidebar Toggle --------------------------- */

    $('#sidebarToggle, #sidebarBackdrop').on('click', function () {
        $('#appSidebar').toggleClass('open');
        $('#sidebarBackdrop').toggleClass('show');
    });

    /* ------------------------------ Logout ------------------------------- */

    $('.js-logout').on('click', function (e) {
        e.preventDefault();

        HD.confirm({
            title: 'Sign out?',
            message: 'You will need to sign in again to continue.',
            confirmText: 'Sign out',
            icon: 'bi-box-arrow-right'
        }).then(function (confirmed) {
            if (confirmed) {
                HD.Auth.logout();
            }
        });
    });

    /* -------------------------- Notifications --------------------------- */

    const NOTIF = {
        TICKET_ASSIGNED: {
            icon: 'bi-person-check-fill',
            cls: 'ic-green',
            href: '/tickets/'
        },

        NEW_MESSAGE: {
            icon: 'bi-chat-left-text-fill',
            cls: 'ic-violet',
            href: '/chat/'
        },

        STATUS_UPDATED: {
            icon: 'bi-arrow-repeat',
            cls: 'ic-amber',
            href: '/tickets/'
        }
    };

    window.HD_NOTIF = NOTIF;

    let unread = 0;

    function setUnread(count) {
        unread = Math.max(0, Number(count) || 0);

        const displayCount = unread > 99 ? '99+' : unread;

        $('#notifCount')
            .text(displayCount)
            .toggleClass('d-none', unread === 0);

        $('#navNotifBadge')
            .text(displayCount)
            .toggleClass('d-none', unread === 0);

        $('#markAllBtn').prop('disabled', unread === 0);
    }

    /* ------------------------ Notification HTML -------------------------- */

    function notifItem(notification) {
        const type = NOTIF[notification.notification_type] || {
            icon: 'bi-bell-fill',
            cls: 'ic-blue',
            href: '/dashboard/'
        };

        const id = Number(notification.id);

        if (!Number.isInteger(id) || id <= 0) {
            return '';
        }

        return `
            <div class="notif-item ${notification.is_read ? '' : 'unread'}"
                 data-id="${id}"
                 data-href="${type.href}">

                <div class="n-ic ${type.cls}">
                    <i class="bi ${type.icon}"></i>
                </div>

                <div class="flex-grow-1 min-w-0">

                    <div class="n-title">
                        ${HD.esc(notification.title || '')}
                    </div>

                    <div class="n-msg">
                        ${HD.esc(notification.message || '')}
                    </div>

                    <div class="n-time">
                        ${HD.timeAgo(notification.created_at)}
                    </div>

                </div>

                ${
                    notification.is_read
                        ? ''
                        : '<span class="unread-dot"></span>'
                }

            </div>
        `;
    }

    /* ----------------------- Load Notifications -------------------------- */

    function loadBell() {

        HD.API.get('/api/notifications/')
            .done(function (response) {

                const items = Array.isArray(response)
                    ? response
                    : (response.results || []);

                $('#notifList').html(
                    items.length
                        ? items.map(notifItem).join('')
                        : `
                            <div class="empty-state py-4">
                                <i class="bi bi-bell-slash"></i>
                                <div>You're all caught up</div>
                            </div>
                        `
                );

            });

        HD.API.get('/api/notifications/', {
            unread: 'true'
        }).done(function (response) {

            setUnread(response.count || 0);

        });
    }

    loadBell();

    /* ---------------------- Mark Single Notification --------------------- */

    $(document).on('click', '#notifList .notif-item', function () {

        const item = $(this);
        const id = item.data('id');
        const href = item.data('href');

        function navigate() {
            if (location.pathname !== href) {
                location.href = href;
            }
        }

        if (item.hasClass('unread')) {

            HD.API.patch(
                '/api/notifications/' + id + '/read/'
            )
                .done(function () {

                    item.removeClass('unread');
                    item.find('.unread-dot').remove();

                    setUnread(unread - 1);

                })
                .always(navigate);

        } else {
            navigate();
        }
    });

    /* ---------------------- Mark All Notifications ----------------------- */

    $('#markAllBtn').on('click', function () {

        HD.API.post('/api/notifications/read-all/')

            .done(function () {

                $('#notifList .notif-item')
                    .removeClass('unread')
                    .find('.unread-dot')
                    .remove();

                setUnread(0);

                $(document).trigger(
                    'hd:notifications-cleared'
                );

            })

            .fail(function (xhr) {

                HD.toast(
                    'error',
                    'Could not update',
                    HD.errorMessage(xhr)
                );

            });
    });

    /* ---------------------- Notification WebSocket ----------------------- */

    let ws = null;
    let retry = 0;
    let closedByUs = false;
    let reconnectTimer = null;

    function connectNotif() {

        if (closedByUs) {
            return;
        }

        /*
         * Refresh the JWT before opening the WebSocket.
         * Do not connect if token refresh fails.
         */

        HD.freshToken()

            .done(function () {

                if (closedByUs) {
                    return;
                }

                ws = new WebSocket(
                    HD.wsUrl('/ws/notifications/')
                );

                ws.onopen = function () {

                    retry = 0;

                };

                ws.onmessage = function (event) {

                    let data;

                    try {
                        data = JSON.parse(event.data);
                    } catch (error) {
                        return;
                    }

                    if (data.type !== 'new_notification') {
                        return;
                    }

                    const notification = data.notification;

                    if (!notification) {
                        return;
                    }

                    $('#notifList .empty-state').remove();

                    $('#notifList').prepend(
                        notifItem(notification)
                    );

                    setUnread(unread + 1);

                    const type = NOTIF[
                        notification.notification_type
                    ] || {
                        href: '/dashboard/'
                    };

                    /*
                     * Avoid unnecessary chat notifications
                     * when the user is already on the chat page.
                     */

                    if (
                        !(
                            page === 'chat' &&
                            notification.notification_type === 'NEW_MESSAGE'
                        )
                    ) {
                        HD.toast(
                            'info',
                            notification.title,
                            notification.message,
                            function () {
                                location.href = type.href;
                            }
                        );
                    }

                    $(document).trigger(
                        'hd:notification',
                        [notification]
                    );
                };

                ws.onerror = function () {
                    /*
                     * onclose handles reconnection.
                     */
                };

                ws.onclose = function (event) {

                    if (closedByUs) {
                        return;
                    }

                    /*
                     * Authentication or permission failure:
                     * do not repeatedly reconnect.
                     */

                    if (
                        event.code === 4401 ||
                        event.code === 4403
                    ) {
                        return;
                    }

                    const wait = Math.min(
                        30000,
                        1000 * Math.pow(2, retry++)
                    );

                    reconnectTimer = setTimeout(
                        connectNotif,
                        wait
                    );
                };

            })

            .fail(function () {

                if (closedByUs) {
                    return;
                }

                const wait = Math.min(
                    30000,
                    1000 * Math.pow(2, retry++)
                );

                reconnectTimer = setTimeout(
                    connectNotif,
                    wait
                );

            });
    }

    connectNotif();

    /* ------------------------- Cleanup ----------------------------------- */

    $(window).on('beforeunload', function () {

        closedByUs = true;

        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
        }

        if (ws) {
            ws.close();
        }

    });

})(jQuery, window.HD);
