import { Utils } from '../core/utils.js';

export function showLoadingSkeleton(grid, count = 4) {
    grid.innerHTML = Array.from({ length: count }, () => `
        <div class="product-card skeleton-card" aria-hidden="true">
            <div class="skeleton-icon"></div>
            <div class="skeleton-text"></div>
            <div class="skeleton-text"></div>
            <div class="skeleton-text"></div>
        </div>`).join('');
}

export function productCard(item, favorite = false) {
    const { escapeHtml: escape, formatPrice } = Utils;
    const sale = item.has_sale && Number(item.min_original_price) > Number(item.min_price);
    const discount = sale ? Utils.discountPercent(item.min_original_price, item.min_price) : 0;
    const variant = item.variant_id ? '?variant=' + encodeURIComponent(item.variant_id) : '';
    const url = '/products/' + encodeURIComponent(item.slug) + variant;
    const category = item.category?.name;
    const brand = item.brand || (category === 'Đồng hồ thông minh' ? 'Đồng hồ' : category) || '';
    const body = `
        ${discount > 0 ? '<span class="discount-badge">-' + discount + '%</span>' : ''}
        <div class="product-img">
            ${item.primary_image
                ? '<img src="' + escape(item.primary_image) + '" alt="" loading="lazy" decoding="async">'
                : '<i class="fa-solid fa-image product-image-fallback" aria-hidden="true"></i>'}
        </div>
        <div class="product-info">
            <div class="product-brand">${escape(brand)}</div>
            <div class="product-name" title="${escape(item.name)}">${escape(item.name)}</div>
            ${favorite ? '<div class="product-version">' + escape(item.variant_name) + '</div>' : ''}
            ${!item.in_stock ? '<span class="stock-badge out-of-stock">Hết hàng</span>' : ''}
            <div class="product-price${sale ? ' discounted' : ''}">
                <span class="price-sale">${formatPrice(item.min_price)}</span>
                ${sale ? '<del class="price-original">' + formatPrice(item.min_original_price) + '</del>' : ''}
            </div>
        </div>`;
    if (!favorite) return `<a href="${url}" class="product-card">${body}</a>`;
    return `<article class="product-card favorite-product-card">
        <button type="button" class="favorite-remove-button" data-variant-id="${escape(item.variant_id)}"
            aria-label="Bỏ ${escape(item.name)} · ${escape(item.variant_name)} khỏi yêu thích">
            <i class="fa-solid fa-heart" aria-hidden="true"></i>
        </button>
        <a href="${url}" class="product-card-link">${body}</a>
    </article>`;
}
