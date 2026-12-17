import { supabase } from './supabaseClient.js';

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const THEME_KEY = 'shop-theme';

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function formatPrice(value, currency = 'UAH') {
  const code = ['UAH', 'USD', 'EUR'].includes(currency) ? currency : 'UAH';
  return new Intl.NumberFormat('uk-UA', {
    style: 'currency',
    currency: code,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
}

export function formatDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('uk-UA', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

export function showMessage(element, text, kind = 'info') {
  if (!element) return;
  element.textContent = text;
  element.className = `message visible ${kind}`;
}

export function clearMessage(element) {
  if (!element) return;
  element.textContent = '';
  element.className = 'message';
}

function getPreferredTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;
  localStorage.setItem(THEME_KEY, next);
  const btn = $('#theme-toggle');
  if (btn) {
    btn.textContent = next === 'dark' ? '☀️ Світла' : '🌙 Темна';
    btn.setAttribute('aria-pressed', String(next === 'dark'));
    btn.title = next === 'dark' ? 'Увімкнути світлу тему' : 'Увімкнути темну тему';
  }
}

export function initTheme() {
  // Застосовуємо тему якомога раніше, щоб уникнути мерехтіння.
  const saved = localStorage.getItem(THEME_KEY);
  const theme = (saved === 'light' || saved === 'dark')
    ? saved
    : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
}

export function toggleTheme() {
  const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  applyTheme(current === 'dark' ? 'light' : 'dark');
}

export async function getSessionUser() {
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data.user ?? null;
}

export async function getProfile() {
  const user = await getSessionUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from('profiles')
    .select('id, name, role, create_date')
    .eq('id', user.id)
    .maybeSingle();

  if (error || !data) return null;
  return { ...data, email: user.email };
}

export function renderNav(profile) {
  const nav = $('#site-nav');
  if (!nav) return;

  const links = ['<a href="index.html">Головна</a>'];

  if (profile) {
    links.push('<a href="index.html#catalog">Каталог</a>');
    links.push('<a href="profile.html">Кабінет</a>');
    if (profile.role === 'admin') {
      links.push('<a href="admin.html">Адмінка</a>');
    }
    links.push('<span class="nav-user" title="' + escapeHtml(profile.email || '') + '">' + escapeHtml(profile.name || profile.email || 'Користувач') + '</span>');
    links.push('<button type="button" class="btn btn-ghost btn-small" id="logout-btn">Вийти</button>');
  } else {
    links.push('<a href="auth.html">Увійти</a>');
    links.push('<a class="btn btn-primary btn-small" href="auth.html?mode=register">Реєстрація</a>');
  }

  links.push('<button type="button" class="btn btn-ghost btn-small theme-toggle" id="theme-toggle" aria-label="Перемкнути тему"></button>');

  nav.innerHTML = links.join('');

  $('#logout-btn')?.addEventListener('click', async () => {
    await supabase.auth.signOut();
    window.location.href = 'index.html';
  });

  $('#theme-toggle')?.addEventListener('click', toggleTheme);
  applyTheme(getPreferredTheme());
}

export function roleBadge(role) {
  const label = role === 'admin' ? 'admin' : 'user';
  const kind = role === 'admin' ? 'role-admin' : 'role-user';
  return '<span class="badge ' + kind + '">' + label + '</span>';
}

export function statusBadge(status) {
  const labels = {
    pending: 'Очікує',
    paid: 'Оплачено',
    processing: 'В обробці',
    shipped: 'Відправлено',
    completed: 'Завершено',
    cancelled: 'Скасовано',
  };
  return '<span class="badge status-' + escapeHtml(status) + '">' + escapeHtml(labels[status] || status) + '</span>';
}

export function getNextPage() {
  const requested = new URLSearchParams(window.location.search).get('next');
  if (!requested) return 'profile.html';
  // Дозволяємо тільки імена локальних сторінок, щоб уникнути відкритого редіректу.
  return /^[a-z0-9_-]+\.html(#[a-z0-9_-]+)?$/i.test(requested) ? requested : 'profile.html';
}

export function friendlyError(error, fallback = 'Сталася помилка. Спробуйте ще раз.') {
  if (!error) return fallback;
  const message = String(error.message || error || '');
  const code = String(error.code || '');
  const lower = message.toLowerCase();

  if (code === '23503' || lower.includes('foreign key') || lower.includes('violates foreign key constraint')) {
    return 'Неможливо видалити запис, бо він пов’язаний з іншими даними (наприклад, товар уже є в замовленнях).';
  }
  if (code === '42501' || lower.includes('row-level security') || lower.includes('permission denied') || lower.includes('not authorized') || lower.includes('jwt')) {
    return 'Недостатньо прав для цієї дії або доступ заборонено політикою безпеки.';
  }
  if (code === '23505' || lower.includes('duplicate key') || lower.includes('already exists')) {
    return 'Такий запис уже існує. Перевірте унікальні поля.';
  }
  if (code === '22P02' || lower.includes('invalid input syntax')) {
    return 'Некоректні дані. Перевірте правильність введених значень.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network') || lower.includes('fetch')) {
    return 'Помилка мережі. Перевірте підключення до інтернету та спробуйте ще раз.';
  }
  return message ? fallback + ' Деталі: ' + message : fallback;
}
