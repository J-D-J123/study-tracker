const loginPopup = document.getElementById('login-popup');
const openLoginBtn = document.getElementById('open-login-btn');
const closeLoginBtn = document.getElementById('close-login-btn');
const showSignupLink = document.getElementById('show-signup-link');
const signupForm = document.getElementById('popup-signup-form');
const loginForm = document.getElementById('popup-login-form');

// Open popup ONLY when clicking "Log In" in the top-right navbar
openLoginBtn.addEventListener('click', (e) => {
  e.preventDefault();
  loginPopup.style.display = 'flex';
});

// Close popup when clicking the '×' button
if (closeLoginBtn) {
  closeLoginBtn.addEventListener('click', () => {
    loginPopup.style.display = 'none';
  });
}

// Close popup if clicking outside the white card on the dimmed background
loginPopup.addEventListener('click', (e) => {
  if (e.target === loginPopup) {
    loginPopup.style.display = 'none';
  }
});

// Toggle Create Account fields
showSignupLink.addEventListener('click', (e) => {
  e.preventDefault();
  const isHidden = signupForm.style.display === 'none';
  signupForm.style.display = isHidden ? 'flex' : 'none';
  showSignupLink.textContent = isHidden ? 'Hide registration' : 'Create an account';
});

// Close popup when logging in
loginForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const email = document.getElementById('popup-email').value.trim();
  openLoginBtn.textContent = `${email} (Switch)`;
  loginPopup.style.display = 'none';
});

// Close popup when registering
signupForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const fname = document.getElementById('signup-fname').value.trim();
  openLoginBtn.textContent = `${fname} (Switch)`;
  loginPopup.style.display = 'none';
});
