import { supabase } from './supabaseClient.js';
import { $, showMessage, clearMessage, renderNav, getNextPage } from './common.js';

renderNav(null);

const loginForm = $('#login-form');
const registerForm = $('#register-form');
const tabLogin = $('#tab-login');
const tabRegister = $('#tab-register');
const message = $('#message');

function setMode(mode) {
  const isRegister = mode === 'register';
  loginForm.hidden = isRegister;
  registerForm.hidden = !isRegister;
  tabLogin.classList.toggle('active', !isRegister);
  tabRegister.classList.toggle('active', isRegister);
  clearMessage(message);
}

tabLogin.addEventListener('click', () => setMode('login'));
tabRegister.addEventListener('click', () => setMode('register'));
setMode(new URLSearchParams(window.location.search).get('mode') === 'register' ? 'register' : 'login');

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const email = $('#login-email').value.trim();
  const password = $('#login-password').value;

  showMessage(message, 'Вхід...');
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    showMessage(message, 'Не вдалося увійти: ' + error.message, 'error');
    return;
  }
  if (!data.session) {
    showMessage(message, 'Перевірте пошту для підтвердження акаунта.', 'info');
    return;
  }

  window.location.href = getNextPage();
});

registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = $('#register-name').value.trim();
  const email = $('#register-email').value.trim();
  const password = $('#register-password').value;

  showMessage(message, 'Створення акаунта...');
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { name } },
  });

  if (error) {
    showMessage(message, 'Помилка реєстрації: ' + error.message, 'error');
    return;
  }

  // Тригер на auth.users створює профіль із цим іменем і роллю user.
  if (data.session) {
    window.location.href = getNextPage();
    return;
  }

  setMode('login');
  $('#login-email').value = email;
  showMessage(message, 'Акаунт створено. Підтвердьте email, якщо це потрібно, потім увійдіть.', 'success');
});
