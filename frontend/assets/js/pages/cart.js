import { ask, showLoadError } from '../core/ui.js';
import { Utils } from '../core/utils.js';
import { SHOP_LIMITS } from '../config/shop.js';
import { AuthService } from '../services/authService.js';
import { CartService } from '../services/cartService.js';

document.addEventListener('DOMContentLoaded', function () {
    const elements = {
        loading: document.getElementById('cart-loading'),
        empty: document.getElementById('cart-empty'),
        content: document.getElementById('cart-content'),
        tbody: document.getElementById('cart-items-tbody'),
        itemCountText: document.getElementById('cart-item-count-text'),
        unavailableAlert: document.getElementById('unavailable-alert'),
        summaryTotalQty: document.getElementById('summary-total-qty'),
        summarySubtotal: document.getElementById('summary-subtotal'),
        summaryTotalAmount: document.getElementById('summary-total-amount'),
        checkoutWarningText: document.getElementById('checkout-warning-text'),
        btnCheckout: document.getElementById('btn-checkout'),
        btnClearCart: document.getElementById('btn-clear-cart')
    };

    let cartState = null;
    let lastControl;
    function setUpdating(busy) {
        if (busy) {
            const button = document.activeElement;
            lastControl = elements.content.contains(button) ? {
                id: button.dataset.id,
                increase: button.classList.contains('btn-increase'),
                row: button.closest('tr')?.rowIndex,
                element: button
            } : null;
        }
        elements.content.inert = busy;
        elements.content.setAttribute('aria-busy', String(busy));
        if (busy || !lastControl || document.activeElement !== document.body) return;
        if (!elements.empty.classList.contains('d-none')) return elements.empty.querySelector('a').focus();
        if (lastControl.element.isConnected) return lastControl.element.focus({preventScroll: true});
        const row = [...elements.tbody.rows].find(item => item.dataset.itemId === lastControl.id);
        const adjacent = elements.tbody.rows[Math.min(lastControl.row - 1, elements.tbody.rows.length - 1)];
        const preferred = lastControl.increase ? '.btn-increase' : '.btn-decrease';
        const next = row?.querySelector(preferred + ':enabled') || row?.querySelector('button:enabled') ||
            adjacent?.querySelector('.cart-item-title');
        next?.focus({preventScroll: true});
    }

    /**
     * Tải dữ liệu giỏ hàng từ API
     */
    const errorBox = document.createElement('div');
    elements.loading.after(errorBox);
    function clearCartWarning() {
        elements.unavailableAlert.classList.add('d-none');
        elements.unavailableAlert.classList.remove('d-flex');
        elements.itemCountText.textContent = '';
    }

    async function loadCart() {
        clearCartWarning();
        errorBox.replaceChildren();
        elements.loading.classList.remove('d-none');
        elements.empty.classList.add('d-none');
        elements.content.classList.add('d-none');

        try {
            const res = await CartService.getCart();
            const data = res.data;
            if (data) {
                cartState = data;
                renderCart(data);
            } else {
                throw new Error('Không tải được giỏ hàng.');
            }
        } catch (error) {
            console.error('Lỗi tải giỏ hàng:', error);
            showLoadError(errorBox, 'Không tải được giỏ hàng.', loadCart);
        } finally {
            elements.loading.classList.add('d-none');
        }
    }

    /**
     * Render dữ liệu giỏ hàng ra giao diện
     */
    function renderCart(cart) {
        const items = cart.items || [];

        if (items.length === 0) {
            clearCartWarning();
            elements.empty.classList.remove('d-none');
            elements.content.classList.add('d-none');
            elements.itemCountText.textContent = '';
            return;
        }

        elements.empty.classList.add('d-none');
        elements.content.classList.remove('d-none');
        elements.itemCountText.textContent = `(${cart.total_quantity} sản phẩm)`;


        const tooMany = cart.total_quantity > SHOP_LIMITS.maxOrderItems;
        const blocked = cart.has_unavailable_items || tooMany;
        elements.unavailableAlert.classList.toggle('d-none', !cart.has_unavailable_items);
        elements.unavailableAlert.classList.toggle('d-flex', !!cart.has_unavailable_items);
        elements.checkoutWarningText.classList.toggle('d-none', !blocked);
        elements.checkoutWarningText.textContent = tooMany
            ? `Mỗi đơn tối đa ${SHOP_LIMITS.maxOrderItems} sản phẩm. Hãy giảm số lượng trước khi đặt hàng.`
            : 'Hãy điều chỉnh hoặc xóa các sản phẩm không còn đủ hàng.';
        elements.btnCheckout.disabled = blocked;

        // Tóm tắt đơn hàng
        elements.summaryTotalQty.textContent = cart.total_quantity;
        elements.summarySubtotal.textContent = Utils.formatPrice(cart.subtotal);
        elements.summaryTotalAmount.textContent = Utils.formatPrice(cart.subtotal);

        // Render từng dòng
        elements.tbody.innerHTML = '';
        items.forEach(item => {
            const tr = document.createElement('tr');
            tr.dataset.itemId = item.id;
            if (!item.is_available) {
                tr.classList.add('unavailable-row');
            }

            const maxQty = Math.min(SHOP_LIMITS.maxCartQuantity, item.available_stock);
            const adjust = item.unavailable_reason === 'INSUFFICIENT_STOCK';
            let badgeHtml = '';
            if (!item.is_available) {
                if (item.unavailable_reason === 'OUT_OF_STOCK') {
                    badgeHtml = '<span class="badge bg-danger ms-2"><i class="fa-solid fa-circle-xmark me-1"></i>Hết hàng</span>';
                } else if (item.unavailable_reason === 'INSUFFICIENT_STOCK') {
                    badgeHtml = `<span class="badge bg-warning text-dark ms-2"><i class="fa-solid fa-triangle-exclamation me-1"></i>Chỉ còn ${item.available_stock}</span>`;
                } else if (item.unavailable_reason === 'INACTIVE') {
                    badgeHtml = '<span class="badge bg-secondary ms-2"><i class="fa-solid fa-ban me-1"></i>Ngừng bán</span>';
                }
            }

            const imgHtml = item.image_url
                ? `<img src="${Utils.escapeHtml(item.image_url)}" alt="${Utils.escapeHtml(item.product_name)}" class="cart-item-img me-3">`
                : `<div class="cart-item-img me-3 d-flex align-items-center justify-content-center text-muted"><i class="fa-solid fa-image"></i></div>`;

            const priceHtml = item.sale_price !== null && item.sale_price < item.price
                ? `<div>
                    <span class="fw-bold text-danger">${Utils.formatPrice(item.effective_price)}</span>
                    <span class="text-muted text-decoration-line-through small ms-1 d-block">${Utils.formatPrice(item.price)}</span>
                   </div>`
                : `<span class="fw-bold text-dark">${Utils.formatPrice(item.effective_price)}</span>`;

            tr.innerHTML = `
                <td>
                    <div class="d-flex align-items-center">
                        ${imgHtml}
                        <div>
                            <a href="/products/${Utils.escapeHtml(item.product_slug)}?variant=${encodeURIComponent(item.variant_id)}" class="cart-item-title d-block mb-1">
                                ${Utils.escapeHtml(item.product_name)}
                            </a>
                            <div class="cart-item-meta">
                                <span>Phân loại: <strong>${Utils.escapeHtml(item.variant_name)}</strong></span>
                                <span class="mx-1">•</span>
                                <span>SKU: ${Utils.escapeHtml(item.sku)}</span>
                                ${badgeHtml}
                            </div>
                        </div>
                    </div>
                </td>
                <td>${priceHtml}</td>
                <td class="text-center">
                    ${adjust ? `<div class="d-flex align-items-center flex-wrap justify-content-center gap-2">
                        <span>${item.quantity}</span>
                        <button type="button" data-id="${item.id}" data-qty="${maxQty}" class="btn btn-sm btn-outline-primary btn-adjust">Giảm còn ${maxQty}</button>
                    </div>` : !item.is_available ? `<span>${item.quantity}</span>` : `
                    <div class="qty-control mx-auto">
                        <button aria-label="Giảm số lượng" class="btn-decrease" type="button" data-id="${item.id}" data-qty="${item.quantity}" ${item.quantity <= 1 ? 'disabled' : ''}>-</button>
                        <input type="text" aria-label="Số lượng" class="input-qty" value="${item.quantity}" data-id="${item.id}" readonly>
                        <button aria-label="Tăng số lượng" class="btn-increase" type="button" data-id="${item.id}" data-qty="${item.quantity}" ${item.quantity >= maxQty ? 'disabled' : ''}>+</button>
                    </div>`}
                </td>
                <td class="text-end fw-bold ${item.is_available ? 'text-danger' : 'text-muted'}">
                    ${item.is_available ? Utils.formatPrice(item.subtotal) : '—'}
                </td>
                <td class="text-center">
                    <button type="button" class="btn-remove-cart-item btn-remove-item" data-id="${item.id}" title="Xóa sản phẩm" aria-label="Xóa ${Utils.escapeHtml(item.product_name)} · ${Utils.escapeHtml(item.variant_name)}">
                        <i class="fa-regular fa-trash-can"></i>
                    </button>
                </td>
            `;

            tr.querySelector('.input-qty')?.setAttribute('tabindex', '-1');
            for (const button of tr.querySelectorAll('.qty-control button')) {
                button.setAttribute('aria-label', button.getAttribute('aria-label') + ' · ' + item.product_name + ' · ' + item.variant_name);
            }
            elements.tbody.appendChild(tr);
        });

        attachItemEvents();
    }

    /**
     * Gắn sự kiện cho các nút tăng giảm & xóa
     */
    function attachItemEvents() {
        elements.tbody.querySelectorAll('.btn-adjust').forEach(button => {
            button.onclick = () => updateQuantity(button.dataset.id, Number(button.dataset.qty));
        });
        document.querySelectorAll('.btn-decrease').forEach(btn => {
            btn.addEventListener('click', async function () {
                const id = this.getAttribute('data-id');
                const curQty = parseInt(this.getAttribute('data-qty'), 10);
                if (curQty > 1) {
                    await updateQuantity(id, curQty - 1);
                }
            });
        });

        document.querySelectorAll('.btn-increase').forEach(btn => {
            btn.addEventListener('click', async function () {
                const id = this.getAttribute('data-id');
                const curQty = parseInt(this.getAttribute('data-qty'), 10);
                if (curQty < SHOP_LIMITS.maxCartQuantity) {
                    await updateQuantity(id, curQty + 1);
                }
            });
        });

        document.querySelectorAll('.btn-remove-item').forEach(btn => {
            btn.addEventListener('click', async function () {
                const id = this.getAttribute('data-id');
                if (await ask({title: 'Xóa sản phẩm khỏi giỏ?', message: this.closest('tr').querySelector('.cart-item-title').textContent.trim(), accept: 'Xóa sản phẩm', danger: true})) {
                    await removeItem(id);
                }
            });
        });
    }

    /**
     * Cập nhật số lượng sản phẩm
     */
    async function updateQuantity(itemId, newQty) {
        if (elements.content.inert) return;
        setUpdating(true);

        try {
            const res = await CartService.updateItem(itemId, newQty);
            const data = res.data;
            if (data && data.items) {
                cartState = data;
                renderCart(data);
            } else {
                throw new Error('Dữ liệu giỏ hàng trả về không hợp lệ.');
            }
        } catch (error) {
            console.error('Lỗi cập nhật số lượng:', error);
            const errMsg = error?.message || error?.error?.message || 'Không thể cập nhật số lượng.';
            Utils.showToast(errMsg, 'error');
            await loadCart();
        } finally {
            setUpdating(false);
        }
    }

    /**
     * Xóa 1 sản phẩm khỏi giỏ hàng
     */
    async function removeItem(itemId) {
        setUpdating(true);
        try {
            const res = await CartService.removeItem(itemId);
            const data = res.data;
            if (data && data.items !== undefined) {
                cartState = data;
                renderCart(data);
                Utils.showToast('Đã xóa sản phẩm khỏi giỏ hàng.', 'success');
            } else {
                throw new Error('Không thể xóa sản phẩm.');
            }
        } catch (error) {
            console.error('Lỗi xóa sản phẩm:', error);
            const errMsg = error?.message || error?.error?.message || 'Không thể xóa sản phẩm.';
            Utils.showToast(errMsg, 'error');
        } finally {
            setUpdating(false);
        }
    }

    /**
     * Xóa toàn bộ giỏ hàng
     */
    elements.btnClearCart.addEventListener('click', async function () {
        if (!await ask({title: 'Xóa toàn bộ giỏ hàng?', message: 'Tất cả sản phẩm trong giỏ sẽ bị xóa.', accept: 'Xóa tất cả', danger: true})) {
            return;
        }

        setUpdating(true);
        try {
            const res = await CartService.clearCart();
            const data = res.data;
            if (data && data.items !== undefined) {
                cartState = data;
                renderCart(data);
                Utils.showToast('Đã dọn sạch giỏ hàng.', 'success');
            } else {
                throw new Error('Không thể dọn sạch giỏ hàng.');
            }
        } catch (error) {
            console.error('Lỗi dọn sạch giỏ hàng:', error);
            const errMsg = error?.message || error?.error?.message || 'Đã xảy ra lỗi khi dọn sạch giỏ hàng.';
            Utils.showToast(errMsg, 'error');
        } finally {
            setUpdating(false);
        }
    });

    /**
     * Xử lý tiến hành đặt hàng (Checkout)
     */
    elements.btnCheckout.addEventListener('click', async function () {
        if (!cartState || !cartState.items || cartState.items.length === 0) {
            Utils.showToast('Giỏ hàng của bạn đang trống.', 'warning');
            return;
        }

        if (cartState.has_unavailable_items) {
            Utils.showToast('Vui lòng điều chỉnh hoặc xóa các sản phẩm không khả dụng trước khi đặt hàng.', 'warning');
            return;
        }

        if (elements.content.inert) return;
        setUpdating(true);
        try {
            const authRes = await AuthService.me();
            if (authRes.data?.id) {
                location.href = '/checkout';
            } else {
                redirectToLogin();
            }
        } catch (authErr) {
            if (authErr.status === 401) redirectToLogin();
            else {
                setUpdating(false);
                Utils.showToast('Chưa kết nối được với cửa hàng. Vui lòng thử lại.', 'error');
            }
        }
    });

    function redirectToLogin() {
        location.href = '/login?redirect=' + encodeURIComponent('/checkout');
    }

    window.addEventListener('pageshow', event => {
        if (event.persisted) {
            setUpdating(false);
            loadCart();
        }
    });
    loadCart();
});
