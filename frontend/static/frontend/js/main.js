/* Login page */
(function ($, HD) {
  'use strict';

  // Already signed in? go straight to the dashboard.
  if (HD.Auth.isLoggedIn()) { window.location.replace('/dashboard/'); return; }
  $('#yr').text(new Date().getFullYear());

  $('#togglePw').on('click', function () {
    const $pw = $('#password'), show = $pw.attr('type') === 'password';
    $pw.attr('type', show ? 'text' : 'password');
    $(this).find('i').toggleClass('bi-eye', !show).toggleClass('bi-eye-slash', show);
  });

  function showError(msg) { $('#errorMessage').text(msg); $('#errorBox').removeClass('d-none').addClass('d-flex'); }

  $('#loginForm').on('submit', function (e) {
    e.preventDefault();
    const username = $.trim($('#username').val()), password = $('#password').val();
    $('#errorBox').addClass('d-none').removeClass('d-flex');
    if (!username || !password) { showError('Please enter both username and password.'); return; }

    const $btn = $('#loginButton');
    HD.setBusy($btn, true, 'Signing in…');

    $.ajax({
      url: '/api/token/', method: 'POST', contentType: 'application/json', dataType: 'json',
      data: JSON.stringify({ username: username, password: password })
    }).done(function (data) {
      if (!data.user) { // safety net: backend should return the user object
        HD.setBusy($btn, false);
        showError('Login succeeded but no user profile was returned. Please contact support.');
        return;
      }
      HD.Auth.save(data);
      window.location.href = '/dashboard/';
    }).fail(function (xhr) {
      HD.setBusy($btn, false);
      showError(xhr.status === 401 ? 'Invalid username or password.' : HD.errorMessage(xhr));
      $('#password').val('').trigger('focus');
    });
  });
})(jQuery, window.HD);
