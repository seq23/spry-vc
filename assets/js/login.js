(function () {
  const PASSWORD = 'spryclients';
  const forms = document.querySelectorAll('[data-gate-form]');

  forms.forEach((form) => {
    const input = form.querySelector('input[name="password"]');
    const message = form.querySelector('[data-gate-message]');

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      const value = (input.value || '').trim();

      if (!value) {
        message.textContent = 'Enter the password.';
        return;
      }

      if (value === PASSWORD) {
        message.textContent = 'Access granted. Redirecting…';
        window.location.href = '/portal/';
        return;
      }

      message.textContent = 'Incorrect password.';
    });
  });
})();
