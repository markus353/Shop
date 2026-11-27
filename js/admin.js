import { supabase } from './supabaseClient.js';
import {
  $, showMessage, clearMessage, getSessionUser, getProfile, renderNav,
  escapeHtml, formatDate, formatPrice,
} from './common.js';

const message = $('#message');
const user = await getSessionUser();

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

  $('#users-body').addEventListener('change', changeRole);
  $('#products-body').addEventListener('click', handleProductAction);
  $('#product-form').addEventListener('submit', saveProduct);
  $('#category-form').addEventListener('submit', saveCategory);

  await Promise.all([loadUsers(), loadCategories(), loadProducts()]);
}

async function loadUsers() {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, name, role, create_date')
    .order('create_date', { ascending: false });

  if (error) {
    showMessage(message, 'Помилка завантаження користувачів: ' + error.message, 'error');
    return;
  }

  $('#users-body').innerHTML = data.length ? data.map((row) => {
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
    showMessage(message, 'Не вдалося змінити роль: ' + error.message, 'error');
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
    showMessage(message, 'Помилка завантаження категорій: ' + error.message, 'error');
    return;
  }

  $('#product-category').innerHTML = '<option value="">Оберіть категорію</option>' + (data || [])
    .map((category) => '<option value="' + escapeHtml(category.id) + '">' + escapeHtml(category.name) + '</option>')
    .join('');
}

async function loadProducts() {
  const { data, error } = await supabase
    .from('products')
    .select('id, title, description, price, stock, image_url, category_id, categories(name)')
    .order('title');

  if (error) {
    showMessage(message, 'Помилка завантаження товарів: ' + error.message, 'error');
    return;
  }

  $('#products-body').innerHTML = data.length ? data.map((product) => [
    '<tr>',
    '<td><strong>' + escapeHtml(product.title) + '</strong></td>',
    '<td>' + escapeHtml(product.categories?.name || '—') + '</td>',
    '<td>' + formatPrice(product.price) + '</td>',
    '<td>' + product.stock + '</td>',
    '<td><div class="actions">',
    '<button type="button" class="btn btn-ghost btn-small" data-edit="' + escapeHtml(product.id) + '">Редагувати</button>',
    '<button type="button" class="btn btn-danger btn-small" data-delete="' + escapeHtml(product.id) + '">Видалити</button>',
    '</div></td>',
    '</tr>',
  ].join('')).join('') : '<tr><td colspan="5" class="muted">Товарів поки немає.</td></tr>';

  $('#products-body').dataset.products = JSON.stringify(data);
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
    $('#product-stock').value = product.stock;
    $('#product-description').value = product.description || '';
    $('#product-form-title').textContent = 'Редагувати товар';
    $('#cancel-product-edit').hidden = false;
    clearMessage(message);
    $('#product-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  if (deleteButton) {
    const product = products.find((item) => item.id === deleteButton.dataset.delete);
    if (!product || !window.confirm('Видалити товар "' + product.title + '"?')) return;

    supabase.from('products').delete().eq('id', product.id).then(({ error }) => {
      if (error) {
        showMessage(message, 'Не вдалося видалити товар: ' + error.message, 'error');
        return;
      }
      showMessage(message, 'Товар видалено.', 'success');
      loadProducts();
    });
  }
}

async function saveProduct(event) {
  event.preventDefault();

  const id = $('#product-id').value;
  const payload = {
    title: $('#product-title').value.trim(),
    category_id: $('#product-category').value || null,
    image_url: $('#product-image').value.trim() || null,
    price: Number($('#product-price').value),
    stock: Number($('#product-stock').value),
    description: $('#product-description').value.trim() || null,
  };

  let query = supabase.from('products');
  query = id ? query.update(payload).eq('id', id) : query.insert(payload);

  const { error } = await query;
  if (error) {
    showMessage(message, 'Помилка збереження товару: ' + error.message, 'error');
    return;
  }

  showMessage(message, id ? 'Товар оновлено.' : 'Товар додано.', 'success');
  resetProductForm();
  loadProducts();
}

function resetProductForm() {
  $('#product-form').reset();
  $('#product-id').value = '';
  $('#product-price').value = '0';
  $('#product-stock').value = '0';
  $('#product-form-title').textContent = 'Додати товар';
  $('#cancel-product-edit').hidden = true;
}

async function saveCategory(event) {
  event.preventDefault();

  const name = $('#category-name').value.trim();
  const slug = $('#category-slug').value.trim().toLowerCase();

  const { error } = await supabase.from('categories').insert({ name, slug });
  if (error) {
    showMessage(message, 'Помилка додавання категорії: ' + error.message, 'error');
    return;
  }

  $('#category-form').reset();
  showMessage(message, 'Категорію додано.', 'success');
  loadCategories();
}
