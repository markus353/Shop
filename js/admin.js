import { supabase } from './supabaseClient.js';
import {
  $, showMessage, clearMessage, getSessionUser, getProfile, renderNav,
  escapeHtml, formatDate, formatPrice, statusBadge, friendlyError,
} from './common.js';

const message = $('#message');
const user = await getSessionUser();

const DEFAULT_RATES = { USD: 41.5, EUR: 45.0 };
const RATES_KEY = 'shop-fx-rates';
const STATUS_OPTIONS = [
  { value: 'pending', label: 'Очікує' },
  { value: 'paid', label: 'Оплачено' },
  { value: 'processing', label: 'В обробці' },
  { value: 'shipped', label: 'Відправлено' },
  { value: 'completed', label: 'Завершено' },
  { value: 'cancelled', label: 'Скасовано' },
];

if (!user) {
  window.location.replace('index.html');
} else {
  const profile = await getProfile();

  if (!profile || profile.role !== 'admin') {
    window.location.replace('index.html');
  } else {
    renderNav({ ...profile, email: user.email });
    await init();
  }
}

async function init() {
  $('#reload-users').addEventListener('click', loadUsers);
  $('#reset-product-form').addEventListener('click', resetProductForm);
  $('#cancel-product-edit').addEventListener('click', resetProductForm);
  $('#reload-orders')?.addEventListener('click', loadOrders);

  $('#users-body').addEventListener('change', changeRole);
  $('#products-body').addEventListener('click', handleProductAction);
  $('#product-form').addEventListener('submit', saveProduct);
  $('#category-form').addEventListener('submit', saveCategory);
  $('#orders-body')?.addEventListener('change', handleOrderStatusChange);
  $('#orders-body')?.addEventListener('click', handleOrderAction);

  setupCurrencyControls();
  await Promise.all([loadUsers(), loadCategories(), loadProducts(), loadOrders()]);
}

function loadRates() {
  try {
    const raw = JSON.parse(localStorage.getItem(RATES_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_RATES };
    return {
      USD: Number(raw.USD) > 0 ? Number(raw.USD) : DEFAULT_RATES.USD,
      EUR: Number(raw.EUR) > 0 ? Number(raw.EUR) : DEFAULT_RATES.EUR,
    };
  } catch {
    return { ...DEFAULT_RATES };
  }
}

function saveRates(rates) {
  localStorage.setItem(RATES_KEY, JSON.stringify(rates));
}

function setupCurrencyControls() {
  const rates = loadRates();
  $('#rate-usd').value = rates.USD;
  $('#rate-eur').value = rates.EUR;

  const update = () => {
    const currentRates = {
      USD: Number($('#rate-usd').value) || DEFAULT_RATES.USD,
      EUR: Number($('#rate-eur').value) || DEFAULT_RATES.EUR,
    };
    saveRates(currentRates);
    updatePricePreview();
  };

  $('#product-price').addEventListener('input', updatePricePreview);
  $('#product-currency').addEventListener('change', updatePricePreview);
  $('#rate-usd').addEventListener('input', update);
  $('#rate-eur').addEventListener('input', update);
  updatePricePreview();
}

function getRates() {
  return {
    USD: Number($('#rate-usd')?.value) || DEFAULT_RATES.USD,
    EUR: Number($('#rate-eur')?.value) || DEFAULT_RATES.EUR,
  };
}

function toUah(amount, currency) {
  const value = Number(amount) || 0;
  if (currency === 'USD') return value * getRates().USD;
  if (currency === 'EUR') return value * getRates().EUR;
  return value;
}

function updatePricePreview() {
  const amount = Number($('#product-price').value) || 0;
  const currency = $('#product-currency').value || 'UAH';
  const uah = toUah(amount, currency);
  const rounded = Math.round((uah + Number.EPSILON) * 100) / 100;
  $('#price-preview').textContent = 'Базова ціна для збереження: ' + formatPrice(rounded, 'UAH') + ' (зберігається в UAH).';
}

async function loadUsers() {
  const tbody = $('#users-body');
  tbody.innerHTML = '<tr><td colspan="4" class="muted">Завантаження користувачів...</td></tr>';

  const { data, error } = await supabase
    .from('profiles')
    .select('id, name, role, create_date')
    .order('create_date', { ascending: false });

  if (error) {
    tbody.innerHTML = '<tr><td colspan="4" class="muted">Не вдалося завантажити користувачів.</td></tr>';
    showMessage(message, friendlyError(error, 'Помилка завантаження користувачів.'), 'error');
    return;
  }

  tbody.innerHTML = data.length ? data.map((row) => {
    const isSelf = row.id === user.id;
    const identity = isSelf && user.email
      ? escapeHtml(user.email)
      : '<span class="muted">' + escapeHtml(row.id.slice(0, 12)) + '…</span>';

    return [
      '<tr>',
      '<td>' + escapeHtml(row.name || 'Без імені') + (isSelf ? ' <span class="badge role-admin">ви</span>' : '') + '</td>',
      '<td>' + identity + '</td>',
      '<td>',
      '<select data-role-id="' + escapeHtml(row.id) + '" data-current="' + escapeHtml(row.role) + '">',
      '<option value="user"' + (row.role === 'user' ? ' selected' : '') + '>user</option>',
      '<option value="admin"' + (row.role === 'admin' ? ' selected' : '') + '>admin</option>',
      '</select>',
      '</td>',
      '<td class="muted">' + escapeHtml(formatDate(row.create_date)) + '</td>',
      '</tr>',
    ].join('');
  }).join('') : '<tr><td colspan="4" class="muted">Користувачів поки немає.</td></tr>';
}

async function changeRole(event) {
  const select = event.target.closest('[data-role-id]');
  if (!select) return;

  const previous = select.dataset.current;
  const newRole = select.value;
  if (previous === newRole) return;

  const { error } = await supabase.rpc('set_user_role', {
    target: select.dataset.roleId,
    new_role: newRole,
  });

  if (error) {
    select.value = previous;
    showMessage(message, friendlyError(error, 'Не вдалося змінити роль.'), 'error');
    return;
  }

  select.dataset.current = newRole;
  showMessage(message, 'Роль оновлено на ' + newRole + '.', 'success');
}

async function loadCategories() {
  const { data, error } = await supabase
    .from('categories')
    .select('id, name')
    .order('name');

  if (error) {
    showMessage(message, friendlyError(error, 'Помилка завантаження категорій.'), 'error');
    return;
  }

  $('#product-category').innerHTML = '<option value="">Оберіть категорію</option>' + (data || [])
    .map((category) => '<option value="' + escapeHtml(category.id) + '">' + escapeHtml(category.name) + '</option>')
    .join('');
}

async function loadProducts() {
  const tbody = $('#products-body');
  tbody.innerHTML = '<tr><td colspan="5" class="muted">Завантаження товарів...</td></tr>';

  const { data, error } = await supabase
    .from('products')
    .select('id, title, description, price, stock, image_url, category_id, categories(name)')
    .order('title');

  if (error) {
    tbody.innerHTML = '<tr><td colspan="5" class="muted">Не вдалося завантажити товари.</td></tr>';
    showMessage(message, friendlyError(error, 'Помилка завантаження товарів.'), 'error');
    return;
  }

  tbody.innerHTML = data.length ? data.map((product) => [
    '<tr>',
    '<td><strong>' + escapeHtml(product.title) + '</strong></td>',
    '<td>' + escapeHtml(product.categories?.name || '—') + '</td>',
    '<td>' + formatPrice(product.price, 'UAH') + '</td>',
    '<td>' + product.stock + '</td>',
    '<td><div class="actions">',
    '<button type="button" class="btn btn-ghost btn-small" data-edit="' + escapeHtml(product.id) + '">Редагувати</button>',
    '<button type="button" class="btn btn-danger btn-small" data-delete="' + escapeHtml(product.id) + '">Видалити</button>',
    '</div></td>',
    '</tr>',
  ].join('')).join('') : '<tr><td colspan="5" class="muted">Товарів поки немає.</td></tr>';

  tbody.dataset.products = JSON.stringify(data);
}

function handleProductAction(event) {
  const editButton = event.target.closest('[data-edit]');
  const deleteButton = event.target.closest('[data-delete]');
  const products = JSON.parse($('#products-body').dataset.products || '[]');

  if (editButton) {
    const product = products.find((item) => item.id === editButton.dataset.edit);
    if (!product) return;

    $('#product-id').value = product.id;
    $('#product-title').value = product.title;
    $('#product-category').value = product.category_id || '';
    $('#product-image').value = product.image_url || '';
    $('#product-price').value = product.price;
    $('#product-currency').value = 'UAH';
    $('#product-stock').value = product.stock;
    $('#product-description').value = product.description || '';
    $('#product-form-title').textContent = 'Редагувати товар';
    $('#cancel-product-edit').hidden = false;
    updatePricePreview();
    clearMessage(message);
    $('#product-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  if (deleteButton) {
    const product = products.find((item) => item.id === deleteButton.dataset.delete);
    if (!product) return;
    deleteProduct(product);
  }
}

async function deleteProduct(product) {
  if (!window.confirm('Видалити товар "' + product.title + '"?')) return;

  showMessage(message, 'Видалення товару...', 'info');
  const { error } = await supabase.from('products').delete().eq('id', product.id);

  if (error) {
    showMessage(message, friendlyError(error, 'Не вдалося видалити товар.'), 'error');
    return;
  }

  showMessage(message, 'Товар видалено.', 'success');
  await loadProducts();
}

async function saveProduct(event) {
  event.preventDefault();

  const id = $('#product-id').value;
  const currency = $('#product-currency').value || 'UAH';
  const amount = Number($('#product-price').value);
  const priceUah = Math.round((toUah(amount, currency) + Number.EPSILON) * 100) / 100;

  const payload = {
    title: $('#product-title').value.trim(),
    category_id: $('#product-category').value || null,
    image_url: $('#product-image').value.trim() || null,
    price: priceUah,
    stock: Number($('#product-stock').value),
    description: $('#product-description').value.trim() || null,
  };

  if (!Number.isFinite(payload.price) || payload.price < 0) {
    showMessage(message, 'Вкажіть коректну ціну товару.', 'error');
    return;
  }
  if (!Number.isInteger(payload.stock) || payload.stock < 0) {
    showMessage(message, 'Кількість на складі має бути цілим невід’ємним числом.', 'error');
    return;
  }

  showMessage(message, 'Збереження товару...', 'info');
  let query = supabase.from('products');
  query = id ? query.update(payload).eq('id', id) : query.insert(payload);

  const { error } = await query;
  if (error) {
    showMessage(message, friendlyError(error, 'Помилка збереження товару.'), 'error');
    return;
  }

  showMessage(message, id ? 'Товар оновлено.' : 'Товар додано.', 'success');
  resetProductForm();
  await loadProducts();
}

function resetProductForm() {
  $('#product-form').reset();
  $('#product-id').value = '';
  $('#product-price').value = '0';
  $('#product-stock').value = '0';
  $('#product-currency').value = 'UAH';
  const rates = loadRates();
  $('#rate-usd').value = rates.USD;
  $('#rate-eur').value = rates.EUR;
  $('#product-form-title').textContent = 'Додати товар';
  $('#cancel-product-edit').hidden = true;
  updatePricePreview();
}

async function saveCategory(event) {
  event.preventDefault();

  const name = $('#category-name').value.trim();
  const slug = $('#category-slug').value.trim().toLowerCase();

  showMessage(message, 'Додавання категорії...', 'info');
  const { error } = await supabase.from('categories').insert({ name, slug });
  if (error) {
    showMessage(message, friendlyError(error, 'Помилка додавання категорії.'), 'error');
    return;
  }

  $('#category-form').reset();
  showMessage(message, 'Категорію додано.', 'success');
  await loadCategories();
}

async function loadOrders() {
  const tbody = $('#orders-body');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="6" class="muted">Завантаження замовлень...</td></tr>';

  // Підтягуємо профілі окремо, щоб не залежати від FK-імені в PostgREST.
  const { data: orders, error } = await supabase
    .from('orders')
    .select('id, user_id, total_price, status, created_at, order_items(quantity, price, products(title))')
    .order('created_at', { ascending: false });

  if (error) {
    tbody.innerHTML = '<tr><td colspan="6" class="muted">Не вдалося завантажити замовлення.</td></tr>';
    showMessage(message, friendlyError(error, 'Помилка завантаження замовлень.'), 'error');
    return;
  }

  const userIds = [...new Set((orders || []).map((o) => o.user_id).filter(Boolean))];
  let profilesById = {};
  if (userIds.length) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, name')
      .in('id', userIds);
    profilesById = Object.fromEntries((profiles || []).map((p) => [p.id, p]));
  }

  if (!orders || !orders.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="muted">Замовлень поки немає.</td></tr>';
    return;
  }

  tbody.innerHTML = orders.map((order) => {
    const profile = profilesById[order.user_id];
    const customer = profile?.name || (order.user_id ? order.user_id.slice(0, 12) + '…' : '—');
    const items = (order.order_items || [])
      .map((item) => escapeHtml(item.products?.title || 'Товар') + ' × ' + item.quantity)
      .join(', ');

    const statusSelect = [
      '<select data-order-status="' + escapeHtml(order.id) + '" data-current-status="' + escapeHtml(order.status) + '">',
      ...STATUS_OPTIONS.map((option) => (
        '<option value="' + option.value + '"' + (order.status === option.value ? ' selected' : '') + '>' + option.label + '</option>'
      )),
      '</select>',
    ].join('');

    return [
      '<tr>',
      '<td><strong>#' + escapeHtml(order.id.slice(0, 8)) + '</strong><div class="muted">' + (items || 'Без позицій') + '</div></td>',
      '<td>' + escapeHtml(customer) + '</td>',
      '<td>' + formatPrice(order.total_price, 'UAH') + '</td>',
      '<td>' + statusSelect + '<div style="margin-top:6px;">' + statusBadge(order.status) + '</div></td>',
      '<td class="muted">' + escapeHtml(formatDate(order.created_at)) + '</td>',
      '<td><button type="button" class="btn btn-danger btn-small" data-delete-order="' + escapeHtml(order.id) + '">Видалити</button></td>',
      '</tr>',
    ].join('');
  }).join('');
}

async function handleOrderStatusChange(event) {
  const select = event.target.closest('[data-order-status]');
  if (!select) return;

  const orderId = select.dataset.orderStatus;
  const previous = select.dataset.currentStatus;
  const next = select.value;
  if (previous === next) return;

  showMessage(message, 'Оновлення статусу замовлення...', 'info');
  const { data, error } = await supabase
    .from('orders')
    .update({ status: next })
    .eq('id', orderId)
    .select('id');

  if (error) {
    select.value = previous;
    showMessage(message, friendlyError(error, 'Не вдалося оновити статус замовлення.'), 'error');
    return;
  }

  if (!data || !data.length) {
    select.value = previous;
    showMessage(message, 'Статус не оновлено: замовлення не знайдено або доступ заборонено.', 'error');
    await loadOrders();
    return;
  }

  select.dataset.currentStatus = next;
  showMessage(message, 'Статус замовлення оновлено.', 'success');
  await loadOrders();
}

async function handleOrderAction(event) {
  const button = event.target.closest('[data-delete-order]');
  if (!button) return;
  const orderId = button.dataset.deleteOrder;
  if (!window.confirm('Видалити замовлення #' + orderId.slice(0, 8) + '? Будуть видалені й його позиції.')) return;

  button.disabled = true;
  showMessage(message, 'Видалення замовлення...', 'info');

  const { error: itemsError } = await supabase
    .from('order_items')
    .delete()
    .eq('order_id', orderId);

  if (itemsError) {
    showMessage(message, friendlyError(itemsError, 'Не вдалося видалити позиції замовлення.'), 'error');
    button.disabled = false;
    await loadOrders();
    return;
  }

  const { data, error } = await supabase
    .from('orders')
    .delete()
    .eq('id', orderId)
    .select('id');

  if (error) {
    showMessage(message, friendlyError(error, 'Не вдалося видалити замовлення.'), 'error');
    await loadOrders();
    return;
  }

  if (!data || !data.length) {
    showMessage(message, 'Замовлення не знайдено або доступ заборонено.', 'error');
    await loadOrders();
    return;
  }

  showMessage(message, 'Замовлення видалено.', 'success');
  await loadOrders();
}
