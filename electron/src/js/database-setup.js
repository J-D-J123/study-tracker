(async () => {
  const form = document.querySelector('form');
  const password = document.getElementById('password');
  const remember = document.getElementById('remember');
  const status = document.getElementById('status');
  const button = document.querySelector('button');
  try {
    const details = await window.databaseSetup.details();
    document.getElementById('connection').textContent = `${details.user}@${details.host} / ${details.database}`;
    status.textContent = details.message;
    if (!details.secure) {
      remember.checked = false;
      remember.disabled = true;
      document.getElementById('storage').textContent = 'Secure storage is unavailable. Unlock your system keyring and restart to remember your password. You can connect for this launch without saving it.';
    }
  } catch { status.textContent = 'Could not open database settings. Restart Hour Glass.'; }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    button.disabled = true;
    status.textContent = 'Connecting…';
    try {
      const result = await window.databaseSetup.connect({ password: password.value, remember: remember.checked });
      status.textContent = result.error || 'Connected. Opening Hour Glass…';
      password.value = '';
    } catch { status.textContent = 'Could not connect. Please try again.'; }
    finally { button.disabled = false; password.focus(); }
  });
})();
