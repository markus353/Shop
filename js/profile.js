import { supabase } from './supabaseClient.js';
import {
  $, showMessage, clearMessage, getSessionUser, renderNav,
  escapeHtml, formatDate, formatPrice, roleBadge, statusBadge,
} from './common.js';

const message = $('#message');
const profileInfo = $('#profile-info');
const ordersBox = $('#orders');
const nameForm = $('#name-form');

const user = await getSessionUser();
if (!user) {
  window.location.replace('auth.html?next=profile.html');
} else {
  await init(user);
}

async function init(user) {
  let profile = await loadProfile(user);
  renderNav(profile ? { ...profile, email: user.email } : { name: user.email, email: user.email, role: 'user' });
  renderProfile(user, profile);
  await loadOrders(user.id);

  nameForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = $('#profile-name').value.trim();
    if (!name) return;

    showMessage(message, 'Збереження...');
    const { error } = await supabase
      .from('profiles')
      .update({ name })
      .eq('id', user.id);

    if (error) {
      showMessage(message, 'Не вдалося зберегти ім\'я: ' + error.message, 'error');
      return;
    }

    profile = { ...(profile || {}), name };
    renderProfile(user, profile);
    renderNav({ ...profile, email: user.email });
    showMessage(message, 'Ім\'я оновлено.', 'success');
  });
}

async function loadProfile(user) {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, name, role, create_date')
    .eq('id', user.id)
    .maybeSingle();

  if (error) {
    showMessage(message, 'Помилка завантаження профілю: ' + error.message, 'error');
    return null;
  }
  if (data) return data;

  // Тригер створює профіль при реєстрації; цей шлях — страховка для старих акаунтів.
  const { data: created, error: insertError } = await supabase
    .from('profiles')
    .insert({ id: user.id, name: user.email?.split('@')[0] || 'Користувач' })
    .select('id, name, role, create_date')
    .maybeSingle();

  if (insertError) {
    showMessage(message, 'Не вдалося створити профіль: ' + insertError.message, 'error');
    return null;
  }
  return created;
}

function renderProfile(user, profile) {
  const name = profile?.name || user.email?.split('@')[0] || 'Користувач';
  const role = profile?.role || 'user';

  profileInfo.innerHTML = [
    infoRow('Email', escapeHtml(user.email || '—')),
    infoRow('Ім\'я', escapeHtml(name)),
    infoRow('Роль', roleBadge(role)),
    infoRow('Дата реєстрації', escapeHtml(formatDate(profile?.create_date || user.created_at))),
  ].join('');

  $('#profile-name').value = name;
}

function infoRow(label, value) {
  return '<div class="info-row"><span>' + label + '</span><span>' + value + '</span></div>';
}

async function loadOrders(userId) {
  ordersBox.innerHTML = '<p class="muted">Завантаження замовлень...</p>';

  const { data, error } = await supabase
    .from('orders')
    .select('id, total_price, status, created_at, order_items(quantity, price, products(title))')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    ordersBox.innerHTML = '<p class="message visible error">Не вдалося завантажити замовлення: ' + escapeHtml(error.message) + '</p>';
    return;
  }

  $('#orders-count').textContent = data.length ? data.length + ' замовлень' : '';

  if (!data.length) {
    ordersBox.innerHTML = '<div class="empty-state">Замовлень поки немає. <a href="index.html#catalog">Перейти до каталогу</a></div>';
    return;
  }

  ordersBox.innerHTML = data.map((order) => {
    const items = (order.order_items || [])
      .map((item) => '<li>' + escapeHtml(item.products?.title || 'Товар') + ' × ' + item.quantity + ' — ' + formatPrice(item.price) + '</li>')
      .join('');

    return [
      '<div class="order-card">',
      '<div class="order-head">',
      '<div><strong>Замовлення #' + escapeHtml(order.id.slice(0, 8)) + '</strong><br>',
      '<span class="muted">' + escapeHtml(formatDate(order.created_at)) + '</span></div>',
      '<div style="text-align:right;">' + statusBadge(order.status) + '<br>',
      '<strong>' + formatPrice(order.total_price) + '</strong></div>',
      '</div>',
      items ? '<ul class="order-items">' + items + '</ul>' : '',
      '</div>',
    ].join('');
  }).join('');
}
