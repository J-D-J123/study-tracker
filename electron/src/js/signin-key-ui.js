(() => {
  if (window.demoStore) return;
  const status = document.getElementById('signin-key-status');
  const choose = document.getElementById('choose-signin-key');
  const cleanError = error => error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  const available = Boolean(window.api?.signInKey);
  choose.disabled = !available;
  document.getElementById('save-signin-key').disabled = !available;
  if (!available) status.textContent = 'Key sign-in is available in the desktop app.';

  window.afterSignIn = async () => {
    const checkbox = document.getElementById('save-signin-key');
    if (!checkbox.checked || !available) return;
    try {
      const result = await window.api.signInKey('create');
      if (result.saved) {
        checkbox.checked = false;
        alert('Key saved. Leave it available at this location to sign in automatically on this computer. It expires in 90 days.');
      }
    } catch (error) { alert(cleanError(error)); }
  };

  choose.onclick = async () => {
    choose.disabled = true;
    status.textContent = '';
    try {
      const result = await window.api.signInKey('choose');
      if (result.user) await window.showStudyDashboard(result.user);
    } catch (error) { status.textContent = cleanError(error); }
    finally { choose.disabled = false; }
  };

  window.mountSignInKeys = before => {
    if (!available) return;
    const card = document.createElement('div');
    card.className = 'card signin-key-card';
    card.innerHTML = '<h2>Automatic sign-in</h2><p>Save an encrypted key on this computer or a USB drive. Keep it at the same location when opening Hour Glass. This key works with this computer and system account, and expires after 90 days.</p><p>Logging out turns off automatic sign-in until you choose a key again.</p><div><button type="button" data-key-action="create">Save a key file</button><button type="button" data-key-action="revoke">Revoke keys on this device</button></div><p role="status"></p>';
    before.before(card);
    card.querySelectorAll('[data-key-action]').forEach(button => {
      button.onclick = async () => {
        if (button.dataset.keyAction === 'revoke' && !confirm('Revoke this account’s sign-in keys on this device? You can still sign in normally.')) return;
        const message = card.querySelector('[role="status"]');
        card.querySelectorAll('button').forEach(b => { b.disabled = true; });
        message.textContent = '';
        try {
          const result = await window.api.signInKey(button.dataset.keyAction);
          if (result.saved) message.textContent = 'Key saved. Automatic sign-in is enabled for this location.';
          if (result.revoked) message.textContent = 'Sign-in keys revoked on this device. Automatic sign-in is off.';
        } catch (error) { message.textContent = cleanError(error); }
        finally { card.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
      };
    });
  };

  window.addEventListener('DOMContentLoaded', async () => {
    if (location.hash === '#signup') {
      elements.loginPopup.style.display = 'flex';
      elements.signupForm.style.display = 'flex';
      elements.showSignupLink.textContent = 'Hide registration';
      return;
    }
    if (!available) return;
    // Avoid a normal login racing the automatic key lookup.
    const submitButtons = [elements.loginForm.querySelector('button[type="submit"]'), elements.signupForm.querySelector('button[type="submit"]')];
    submitButtons.forEach(button => { button.disabled = true; });
    choose.disabled = true;
    try {
      const result = await window.api.signInKey('restore');
      if (result.user) await window.showStudyDashboard(result.user);
      else if (result.message) {
        status.textContent = result.message;
        elements.loginPopup.style.display = 'flex';
      }
    } catch (error) {
      status.textContent = cleanError(error);
      elements.loginPopup.style.display = 'flex';
    } finally {
      submitButtons.forEach(button => { button.disabled = false; });
      choose.disabled = false;
    }
  });
})();
