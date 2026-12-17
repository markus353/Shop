import { supabase } from './supabaseClient.js';
import {
  $, showMessage, clearMessage, getSessionUser, renderNav,
  escapeHtml, formatDate, formatPrice, roleBadge, statusBadge, friendlyError,
} from './common.js';

const message = $('#message');
const profileInfo = $('#profile-info');
const ordersBox = $('#orders');
const nameForm = $('#name-form');

const user = await getSessionUser();
let ordersCache = [];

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
  bindOrderActions(user.id);

  nameForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = $('#profile-name').value.trim();
    if (!name) return;

    showMessage(message, 'Збереження...', 'info');
    const { error } = await supabase
      .from('profiles')
      .update({ name })
      .eq('id', user.id);

    if (error) {
      showMessage(message, friendlyError(error, 'Не вдалося зберегти ім\'я.'), 'error');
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
    showMessage(message, friendlyError(error, 'Помилка завантаження профілю.'), 'error');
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
    showMessage(message, friendlyError(insertError, 'Не вдалося створити профіль.'), 'error');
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
    .select('id, total_price, status, created_at, order_items(id, quantity, price, product_id, products(title, currency))')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    ordersBox.innerHTML = '<p class="message visible error">' + escapeHtml(friendlyError(error, 'Не вдалося завантажити замовлення.')) + '</p>';
    return;
  }

  ordersCache = data || [];
  $('#orders-count').textContent = ordersCache.length ? ordersCache.length + ' замовлень' : '';

  if (!ordersCache.length) {
    ordersBox.innerHTML = '<div class="empty-state">Замовлень поки немає. <a href="index.html#catalog">Перейти до каталогу</a></div>';
    return;
  }

  ordersBox.innerHTML = ordersCache.map((order) => {
    const orderItems = order.order_items || [];
    const items = orderItems
      .map((item) => '<li>' + escapeHtml(item.products?.title || 'Товар') + ' × ' + item.quantity + ' — ' + formatPrice(item.price, item.currency || item.products?.currency || 'UAH') + '</li>')
      .join('');

    const totalsByCurrency = new Map();
    orderItems.forEach((item) => {
      const currency = item.currency || item.products?.currency || 'UAH';
      totalsByCurrency.set(currency, (totalsByCurrency.get(currency) || 0) + Number(item.price) * Number(item.quantity));
    });
    const totalLabel = totalsByCurrency.size
      ? [...totalsByCurrency.entries()]
        .map(([currency, total]) => escapeHtml(formatPrice(total, currency)))
        .join('<br>')
      : formatPrice(order.total_price, 'UAH');

    const canEdit = order.status === 'pending';
    const actions = canEdit ? [
      '<div class="order-actions">',
      '<button type="button" class="btn btn-ghost btn-small" data-order-action="edit" data-order-id="' + escapeHtml(order.id) + '">Редагувати</button>',
      '<button type="button" class="btn btn-danger btn-small" data-order-action="cancel" data-order-id="' + escapeHtml(order.id) + '">Скасувати / видалити</button>',
      '</div>',
      '<p class="muted order-note">Редагування доступне лише для замовлень зі статусом «Очікує».</p>',
    ].join('') : '<p class="muted order-note">Це замовлення вже обробляється або завершене, тому змінити його тут не можна.</p>';

    return [
      '<div class="order-card">',
      '<div class="order-head">',
      '<div><strong>Замовлення #' + escapeHtml(order.id.slice(0, 8)) + '</strong><br>',
      '<span class="muted">' + escapeHtml(formatDate(order.created_at)) + '</span></div>',
      '<div style="text-align:right;">' + statusBadge(order.status) + '<br>',
      '<strong>' + totalLabel + '</strong></div>',
      '</div>',
      items ? '<ul class="order-items">' + items + '</ul>' : '<p class="muted">Позицій немає.</p>',
      actions,
      '</div>',
    ].join('');
  }).join('');
}

function bindOrderActions(userId) {
  ordersBox.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-order-action]');
    if (!button) return;
    const orderId = button.dataset.orderId;
    const action = button.dataset.orderAction;
    const order = ordersCache.find((item) => item.id === orderId);
    if (!order) return;

    if (action === 'cancel') {
      await cancelOrder(order, userId, button);
      return;
    }
    if (action === 'edit') {
      await editOrder(order, userId, button);
    }
  });
}

async function cancelOrder(order, userId, button) {
  if (order.status !== 'pending') {
    showMessage(message, 'Це замовлення вже не в статусі «Очікує». Список буде оновлено.', 'error');
    await loadOrders(userId);
    return;
  }
  if (!window.confirm('Скасувати та видалити замовлення #' + order.id.slice(0, 8) + '? Цю дію не можна скасувати.')) return;

  button.disabled = true;
  showMessage(message, 'Скасування замовлення...', 'info');

  // Видаляємо позиції, потім саме замовлення. Обидва запити обмежені user_id + статусом pending.
  const { error: itemsError } = await supabase
    .from('order_items')
    .delete()
    .eq('order_id', order.id);

  if (itemsError) {
    showMessage(message, friendlyError(itemsError, 'Не вдалося видалити позиції замовлення.'), 'error');
    button.disabled = false;
    await loadOrders(userId);
    return;
  }

  const { data: deleted, error } = await supabase
    .from('orders')
    .delete()
    .eq('id', order.id)
    .eq('user_id', userId)
    .eq('status', 'pending')
    .select('id');

  if (error) {
    showMessage(message, friendlyError(error, 'Не вдалося скасувати замовлення. Можливо, статус уже змінився або доступ заборонено.'), 'error');
    await loadOrders(userId);
    return;
  }

  if (!deleted || !deleted.length) {
    showMessage(message, 'Замовлення не знайдено або його статус уже змінився. Список оновлено.', 'error');
    await loadOrders(userId);
    return;
  }

  showMessage(message, 'Замовлення скасовано.', 'success');
  await loadOrders(userId);
}

async function editOrder(order, userId, button) {
  if (order.status !== 'pending') {
    showMessage(message, 'Редагування доступне лише для замовлень зі статусом «Очікує».', 'error');
    await loadOrders(userId);
    return;
  }

  const items = order.order_items || [];
  if (!items.length) {
    showMessage(message, 'У замовленні немає позицій для редагування.', 'error');
    return;
  }

  // Простий формат редагування: "Назва x кількість" по рядках.
  const current = items.map((item) => (item.products?.title || 'Товар') + ' x ' + item.quantity).join('\n');
  const promptText = 'Вкажіть нову кількість для кожної позиції у форматі "Назва x кількість" (по одному в рядку).\nЩоб видалити позицію, вкажіть 0.\n\n' + current;
  const answer = window.prompt(promptText, current);
  if (answer === null) return;

  const lines = answer.split('\n').map((line) => line.trim()).filter(Boolean);
  const updates = [];

  for (const item of items) {
    const title = (item.products?.title || 'Товар').trim();
    const line = lines.find((l) => l.toLowerCase().startsWith(title.toLowerCase()));
    if (!line) continue;
    const match = line.match(/x\s*(\d+)\s*$/i) || line.match(/(\d+)\s*$/);
    if (!match) continue;
    const qty = Number.parseInt(match[1], 10);
    if (!Number.isFinite(qty) || qty < 0) continue;
    updates.push({ item, qty });
  }

  if (!updates.length) {
    showMessage(message, 'Не вдалося розпізнати зміни. Формат: "Назва x 2".', 'error');
    return;
  }

  const nextItems = updates.filter((u) => u.qty > 0);
  if (!nextItems.length) {
    // Якщо всі кількості 0 — трактуємо як скасування.
    await cancelOrder(order, userId, button);
    return;
  }

  button.disabled = true;
  showMessage(message, 'Оновлення замовлення...', 'info');

  // Оновлюємо кількості / видаляємо позиції.
  for (const { item, qty } of updates) {
    if (qty <= 0) {
      const { error } = await supabase.from('order_items').delete().eq('id', item.id);
      if (error) {
        showMessage(message, friendlyError(error, 'Не вдалося видалити позицію замовлення.'), 'error');
        await loadOrders(userId);
        return;
      }
    } else if (qty !== item.quantity) {
      const { error } = await supabase
        .from('order_items')
        .update({ quantity: qty })
        .eq('id', item.id);
      if (error) {
        showMessage(message, friendlyError(error, 'Не вдалося оновити кількість у замовленні. Можливо, статус уже змінився або дію заборонено.'), 'error');
        await loadOrders(userId);
        return;
      }
    }
  }

  // Перерахунок суми замовлення на основі актуальних позицій.
  const { data: freshItems, error: freshError } = await supabase
    .from('order_items')
    .select('quantity, price')
    .eq('order_id', order.id);

  if (freshError) {
    showMessage(message, friendlyError(freshError, 'Позиції оновлено, але не вдалося перерахувати суму.'), 'error');
    await loadOrders(userId);
    return;
  }

  const total = (freshItems || []).reduce((sum, item) => sum + Number(item.price) * Number(item.quantity), 0);

  const { data: updated, error: totalError } = await supabase
    .from('orders')
    .update({ total_price: total })
    .eq('id', order.id)
    .eq('user_id', userId)
    .eq('status', 'pending')
    .select('id');

  if (totalError) {
    showMessage(message, friendlyError(totalError, 'Не вдалося оновити суму замовлення. Можливо, статус уже змінився.'), 'error');
    await loadOrders(userId);
    return;
  }

  if (!updated || !updated.length) {
    showMessage(message, 'Замовлення не оновлено: можливо, його статус уже змінився. Список оновлено.', 'error');
    await loadOrders(userId);
    return;
  }

  showMessage(message, 'Замовлення оновлено.', 'success');
  await loadOrders(userId);
}
