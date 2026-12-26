import { AppAuth } from './auth.js';

function replaceMissingImage(image) {
    const fallback = '/assets/images/placeholder.svg';
    if (image instanceof HTMLImageElement && image.getAttribute('src') !== fallback) {
        image.removeAttribute('srcset');
        image.src = fallback;
    }
}
document.addEventListener('error', event => replaceMissingImage(event.target), true);
for (const image of document.images) {
    if (image.complete && !image.naturalWidth) replaceMissingImage(image);
}

const query = new URLSearchParams(location.search);
const search = document.getElementById('header-search-input');
if (search) search.value = query.get('q') || '';

document.querySelectorAll('a[href^="/admin"]').forEach(link => {
    const active = link.pathname === location.pathname;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
});

const order = document.getElementById('order-detail-page');
if (order) {
    const number = location.pathname.split('/').pop();
    order.dataset.orderNumber = number;
    document.querySelectorAll('span[data-order-number]').forEach(el => el.textContent = number);
    document.title = 'Đơn hàng ' + number + ' - TechShop';
}

const source = document.getElementById('checkout-source');
if (source && query.has('variant_id')) {
    source.href = '/products';
    source.textContent = 'Sản phẩm';
    document.getElementById('edit-cart')?.setAttribute('hidden', '');
}

document.querySelector('.skip-content')?.addEventListener('click', event => {
    event.preventDefault();
    const main = document.getElementById('main-content');
    main.focus({preventScroll: true});
    main.scrollIntoView({block: 'start'});
});

AppAuth.init();
