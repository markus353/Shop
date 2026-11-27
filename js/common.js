import { supabase } from './supabaseClient.js';

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function formatPrice(value) {
  return new Intl.NumberFormat('uk-UA', {
    style: 'currency',
    currency: 'UAH',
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

  nav.innerHTML = links.join('');

  $('#logout-btn')?.addEventListener('click', async () => {
    await supabase.auth.signOut();
    window.location.href = 'index.html';
  });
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
