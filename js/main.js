import { supabase } from './supabaseClient.js';
import {
  $, showMessage, clearMessage, getProfile, getSessionUser, renderNav,
  escapeHtml, formatPrice, friendlyError,
} from './common.js';

const CART_KEY = 'shop-cart';

const state = {
  categories: [],
  products: [],
  activeCategory: 'all',
  searchQuery: '',
  inStockOnly: false,
  cart: loadCart(),
  isLoading: false,
};

const message = $('#message');
const productsBox = $('#products');
const filtersBox = $('#category-filters');
const cartBox = $('#cart');
const cartOverlay = $('#cart-overlay');

await init();

async function init() {
  renderNav(await getProfile());
  setupCart();
  setupCatalogControls();
  await loadCatalog({ initial: true });
}

function loadCart() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && Number.isInteger(item.quantity) && item.quantity > 0)
      .map((item) => ({ id: item.id, quantity: item.quantity }));
  } catch {
    return [];
  }
}

function saveCart() {
  localStorage.setItem(CART_KEY, JSON.stringify(state.cart));
}

function setupCatalogControls() {
  const searchInput = $('#product-search');
  const inStockCheckbox = $('#in-stock-only');

  searchInput?.addEventListener('input', (event) => {
    state.searchQuery = event.target.value.trim().toLowerCase();
    renderProducts();
  });

  inStockCheckbox?.addEventListener('change', (event) => {
    state.inStockOnly = event.target.checked;
    renderProducts();
  });
}

async function loadCatalog({ initial = false, silent = false } = {}) {
  if (state.isLoading) return;
  state.isLoading = true;

  if (initial) {
    productsBox.innerHTML = '<div class="empty-state">Завантаження каталогу...</div>';
  } else if (!silent) {
    clearMessage(message);
  }

  const [categoriesResult, productsResult] = await Promise.all([
    supabase.from('categories').select('id, name, slug').order('name'),
    supabase.from('products').select('id, category_id, title, description, price, currency, stock, image_url').order('created_at'),
  ]);

  state.isLoading = false;

  if (categoriesResult.error || productsResult.error) {
    const error = categoriesResult.error || productsResult.error;
    showMessage(message, friendlyError(error, 'Не вдалося завантажити каталог.'), 'error');
    if (initial) {
      productsBox.innerHTML = '<div class="empty-state">Не вдалося завантажити каталог. Спробуйте оновити сторінку.</div>';
    }
    return;
  }

  state.categories = categoriesResult.data || [];
  state.products = productsResult.data || [];
  renderHeroStats();
  renderFilters();
  renderProducts();
  renderCart();
}

function renderFilters() {
  const chips = [{ slug: 'all', name: 'Усі товари' }, ...state.categories];
  filtersBox.innerHTML = chips.map((chip) => {
    const active = state.activeCategory === chip.slug ? ' active' : '';
    return '<button type="button" class="filter-chip' + active + '" data-category="' + escapeHtml(chip.slug) + '">' + escapeHtml(chip.name) + '</button>';
  }).join('');

  filtersBox.querySelectorAll('[data-category]').forEach((button) => {
    button.addEventListener('click', () => {
      state.activeCategory = button.dataset.category;
      renderFilters();
      renderProducts();
    });
  });
}

function getVisibleProducts() {
  const activeCategoryId = state.activeCategory === 'all' ? null : categoryIdBySlug(state.activeCategory);
  const query = state.searchQuery;
  const hasValidCategory = state.activeCategory === 'all' || !!activeCategoryId;

  return state.products.filter((product) => {
    if (hasValidCategory && activeCategoryId && product.category_id !== activeCategoryId) return false;
    if (!hasValidCategory && state.activeCategory !== 'all') {
      // Категорія могла бути видалена; показуємо всі товари.
      // (стан скинеться при наступному кліку користувача)
    }
    if (state.inStockOnly && Number(product.stock) <= 0) return false;
    if (query) {
      const title = String(product.title || '').toLowerCase();
      if (!title.includes(query)) return false;
    }
    return true;
  });
}

function renderHeroStats() {
  const availableCount = state.products.filter((product) => Number(product.stock) > 0).length;
  const heroCount = $('#hero-available-count');
  if (heroCount) heroCount.textContent = String(availableCount);
}

function renderProducts() {
  if (state.isLoading && !state.products.length) {
    productsBox.innerHTML = '<div class="empty-state">Завантаження каталогу...</div>';
    return;
  }

  const visible = getVisibleProducts();

  $('#product-count').textContent = visible.length + ' товарів';

  if (!visible.length) {
    const hasFilters = state.searchQuery || state.inStockOnly || state.activeCategory !== 'all';
    productsBox.innerHTML = '<div class="empty-state">' + (hasFilters
      ? 'Нічого не знайдено за вибраними фільтрами. Спробуйте змінити пошук або фільтри.'
      : 'У каталозі поки немає товарів.') + '</div>';
    return;
  }

  productsBox.innerHTML = visible.map((product) => {
    const inCart = state.cart.find((item) => item.id === product.id)?.quantity || 0;
    const available = Math.max(0, Number(product.stock) - inCart);
    const image = product.image_url || 'https://placehold.co/800x600/eef0f7/5b4bdb?text=Shop';

    return [
      '<article class="card">',
      '<img class="product-image" src="' + escapeHtml(image) + '" alt="" loading="lazy" onerror="this.src=\'https://placehold.co/800x600/eef0f7/5b4bdb?text=Shop\'">',
      '<div class="product-body">',
      '<h3 class="product-title">' + escapeHtml(product.title) + '</h3>',
      '<p class="product-description">' + escapeHtml(product.description || 'Опис незабаром з\'явиться.') + '</p>',
      '<div class="product-footer">',
      '<div><div class="price">' + formatPrice(product.price, product.currency) + '</div>',
      '<div class="stock' + (available === 0 ? ' out' : '') + '">' + (available > 0 ? 'В наявності: ' + available : 'Немає в наявності') + '</div></div>',
      '<button type="button" class="btn btn-primary btn-small" data-add="' + escapeHtml(product.id) + '"' + (available === 0 ? ' disabled' : '') + '>В кошик</button>',
      '</div>',
      '</div>',
      '</article>',
    ].join('');
  }).join('');
}

function categoryIdBySlug(slug) {
  return state.categories.find((category) => category.slug === slug)?.id;
}

productsBox.addEventListener('click', (event) => {
  const button = event.target.closest('[data-add]');
  if (!button) return;
  addToCart(button.dataset.add);
});

function addToCart(id) {
  const product = state.products.find((item) => item.id === id);
  if (!product) return;

  const item = state.cart.find((entry) => entry.id === id);
  const current = item?.quantity || 0;

  if (current >= product.stock) {
    showMessage(message, 'Доступно лише ' + product.stock + ' шт. цього товару.', 'error');
    return;
  }

  if (item) {
    item.quantity += 1;
  } else {
    state.cart.push({ id, quantity: 1 });
  }

  clearMessage(message);
  saveCart();
  renderProducts();
  renderCart();
  openCart();
}

function setupCart() {
  $('#cart-toggle').addEventListener('click', openCart);
  $('#cart-close').addEventListener('click', closeCart);
  cartOverlay.addEventListener('click', closeCart);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeCart();
  });

  $('#cart-items').addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const id = button.dataset.id;

    if (button.dataset.action === 'remove') {
      state.cart = state.cart.filter((item) => item.id !== id);
    } else {
      const item = state.cart.find((entry) => entry.id === id);
      if (!item) return;
      item.quantity += button.dataset.action === 'inc' ? 1 : -1;
      if (item.quantity <= 0) {
        state.cart = state.cart.filter((entry) => entry.id !== id);
      }
    }

    saveCart();
    renderProducts();
    renderCart();
  });

  $('#checkout-btn').addEventListener('click', checkout);
}

function renderCart() {
  const rows = state.cart
    .map((item) => ({ item, product: state.products.find((product) => product.id === item.id) }))
    .filter((row) => row.product);

  const totalsByCurrency = new Map();
  rows.forEach(({ item, product }) => {
    const currency = product.currency || 'UAH';
    totalsByCurrency.set(currency, (totalsByCurrency.get(currency) || 0) + Number(product.price) * item.quantity);
  });

  const count = rows.reduce((sum, row) => sum + row.item.quantity, 0);

  $('#cart-count').textContent = count;
  $('#cart-total').innerHTML = totalsByCurrency.size
    ? [...totalsByCurrency.entries()]
      .map(([currency, total]) => '<span class="cart-total-line">' + escapeHtml(formatPrice(total, currency)) + '</span>')
      .join('')
    : formatPrice(0, 'UAH');
  $('#checkout-btn').disabled = rows.length === 0;

  const cartItems = $('#cart-items');
  if (!rows.length) {
    cartItems.innerHTML = '<div class="empty-state">Кошик порожній. Додайте товари з каталогу.</div>';
    return;
  }

  cartItems.innerHTML = rows.map(({ item, product }) => {
    const image = product.image_url || 'https://placehold.co/800x600/eef0f7/5b4bdb?text=Shop';
    const currency = product.currency || 'UAH';
    return [
      '<div class="cart-item">',
      '<img src="' + escapeHtml(image) + '" alt="" onerror="this.src=\'https://placehold.co/800x600/eef0f7/5b4bdb?text=Shop\'">',
      '<div><div class="cart-item-title">' + escapeHtml(product.title) + '</div>',
      '<div class="muted">' + escapeHtml(formatPrice(product.price, currency)) + '</div>',
      '<div class="qty-controls">',
      '<button type="button" data-action="dec" data-id="' + escapeHtml(item.id) + '" aria-label="Зменшити">−</button>',
      '<span>' + item.quantity + '</span>',
      '<button type="button" data-action="inc" data-id="' + escapeHtml(item.id) + '" aria-label="Збільшити">+</button>',
      '</div></div>',
      '<div style="text-align:right;">',
      '<strong>' + escapeHtml(formatPrice(product.price * item.quantity, currency)) + '</strong><br>',
      '<button type="button" class="btn btn-ghost btn-small" data-action="remove" data-id="' + escapeHtml(item.id) + '">Видалити</button>',
      '</div>',
      '</div>',
    ].join('');
  }).join('');
}

function openCart() {
  cartBox.classList.add('open');
  cartOverlay.classList.add('open');
  cartBox.setAttribute('aria-hidden', 'false');
}

function closeCart() {
  cartBox.classList.remove('open');
  cartOverlay.classList.remove('open');
  cartBox.setAttribute('aria-hidden', 'true');
}

async function checkout() {
  if (!state.cart.length) return;

  closeCart();
  const user = await getSessionUser();
  if (!user) {
    window.location.href = 'auth.html?next=index.html%23catalog';
    return;
  }

  const items = state.cart.map(({ id, quantity }) => ({ id, quantity }));
  showMessage(message, 'Оформлення замовлення...', 'info');

  const { data, error } = await supabase.rpc('create_order', { p_items: items });

  if (error) {
    showMessage(message, friendlyError(error, 'Не вдалося оформити замовлення.'), 'error');
    return;
  }

  state.cart = [];
  saveCart();
  renderCart();
  await loadCatalog({ silent: true });
  showMessage(message, 'Замовлення #' + String(data).slice(0, 8) + ' оформлено. Його можна переглянути в кабінеті.', 'success');
}
