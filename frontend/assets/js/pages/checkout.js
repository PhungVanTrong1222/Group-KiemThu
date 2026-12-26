import { AppAuth } from '../core/auth.js';
import { showLoadError } from '../core/ui.js';
import { Utils } from '../core/utils.js';
import { createRequestKey } from '../core/api.js';
import { SHOP_LIMITS } from '../config/shop.js';
import { AuthService } from '../services/authService.js';
import { OrderService } from '../services/orderService.js';
import { createDeliveryPoint } from './delivery-point.js';

document.addEventListener('DOMContentLoaded', async function () {
    const deliveryPoint = createDeliveryPoint();
    const elements = {
        loading: document.getElementById('checkout-loading'),
        content: document.getElementById('checkout-content'),
        fullname: document.getElementById('fullname'),
        phone: document.getElementById('phone'),
        address: document.getElementById('address'),
        note: document.getElementById('note'),
        itemsList: document.getElementById('checkout-items-list'),
        itemCount: document.getElementById('checkout-item-count'),
        subtotal: document.getElementById('checkout-subtotal'),
        discountRow: document.getElementById('checkout-discount-row'),
        discountLabel: document.getElementById('checkout-voucher-label'),
        discountAmount: document.getElementById('checkout-discount-amount'),
        totalAmount: document.getElementById('checkout-total-amount'),
        voucherCode: document.getElementById('voucher-code'),
        applyVoucher: document.getElementById('btn-apply-voucher'),
        btnSubmitOrder: document.getElementById('btn-submit-order')
    };

    const params = new URLSearchParams(location.search);
    const buy = params.has('variant_id')
        ? {variant_id: params.get('variant_id'), quantity: params.get('quantity')}
        : {};
    const back = location.pathname + location.search;
    const fields = ['fullname', 'phone', 'address'];
    const methods = [...document.querySelectorAll('input[name="payment_method"]')];
    const paymentNotice = document.getElementById('payment-notice');
    const retryPayment = document.getElementById('retry-payment');
    document.getElementById('vietqr-duration').textContent = SHOP_LIMITS.vietQrMinutes;
    const delivery = document.getElementById('delivery-form');
    const message = document.getElementById('delivery-message');
    const save = document.getElementById('save-delivery');
    const cancel = document.getElementById('cancel-delivery');
    const edit = document.getElementById('edit-delivery');
    let currentCart = null;
    let appliedVoucher = null;
    let editing = false;
    let busy = false;
    let submittedBody, submission = {};
    let awaitingChoice = false;
    const picker = document.getElementById('voucher-picker');
    const changeVoucher = document.getElementById('change-voucher');
    const removeVoucher = document.getElementById('remove-voucher');
    const shortcut = document.getElementById('checkout-shortcut');
    const jump = document.getElementById('checkout-jump');
    const complete = document.getElementById('complete-delivery');

    function incompleteDelivery() {
        return fields.some(name => !elements[name].value.trim()) || elements.phone.value.trim().length < 8;
    }
    const summary = document.querySelector('.checkout-summary-header');
    const voucherError = document.getElementById('voucher-error');
    const confirmation = document.getElementById('payment-confirmation');

    function voucherMessage(text = '') {
        voucherError.textContent = text;
        voucherError.hidden = !text;
        elements.voucherCode.setAttribute('aria-invalid', String(Boolean(text)));
    }

    elements.voucherCode.addEventListener('input', () => voucherMessage());
    const chooseMethod = document.getElementById('choose-method');
    const actions = document.getElementById('checkout-actions');
    complete.onclick = () => delivery.requestSubmit();
    function goToPayment() {
        const method = methods.find(m => !m.disabled);
        if (!method) return retryPayment.click();
        method.focus({preventScroll: true});
        method.scrollIntoView({block: 'center'});
    }
    chooseMethod.onclick = goToPayment;
    jump.onclick = () => {
        if (editing) return delivery.requestSubmit();
        if (!methods.some(m => m.checked && !m.disabled)) return goToPayment();
        const top = summary.getBoundingClientRect().top;
        if (top < 100 || top > window.innerHeight - 100) {
            summary.focus({preventScroll: true});
            summary.scrollIntoView({block: 'start'});
        } else {
            actions.focus({preventScroll: true});
            actions.scrollIntoView({block: 'end'});
        }
    };
    const visibleControls = new Set();
    function updateShortcut() {
        shortcut.hidden = !currentCart || visibleControls.size > 0;
    }
    const visibility = new IntersectionObserver(entries => {
        for (const entry of entries) {
            if (entry.isIntersecting) visibleControls.add(entry.target);
            else visibleControls.delete(entry.target);
        }
        updateShortcut();
    }, {rootMargin: '-105px 0px -82px 0px'});
    visibility.observe(actions);
    visibility.observe(save);
    methods.forEach(method => method.addEventListener('change', () => {
        awaitingChoice = false;
        renderOrderTotal();
        updateControls();
    }));
    changeVoucher.onclick = () => {
        picker.hidden = !picker.hidden;
        changeVoucher.textContent = picker.hidden ? 'Đổi' : 'Đóng';
        if (!picker.hidden) (elements.choices.hidden ? elements.voucherCode : elements.choices).focus();
    };
    removeVoucher.onclick = () => refreshOrder(null);

    function updateControls() {
        const selectedMethod = methods.find(method => !method.disabled && method.checked);
        const paymentAvailable = Boolean(selectedMethod);
        elements.btnSubmitOrder.disabled = busy || editing || !currentCart || !paymentAvailable;
        elements.btnSubmitOrder.hidden = editing || !paymentAvailable;
        chooseMethod.hidden = editing || paymentAvailable;
        chooseMethod.disabled = busy;
        chooseMethod.textContent = methods.some(method => !method.disabled)
            ? 'Chọn cách thanh toán' : 'Kiểm tra lại thanh toán';
        complete.hidden = !editing;
        complete.disabled = busy;
        complete.textContent = incompleteDelivery() ? 'Bổ sung thông tin' : 'Lưu thông tin nhận hàng';
        updateShortcut();
        jump.disabled = busy;
        if (editing) jump.textContent = incompleteDelivery() ? 'Bổ sung' : 'Lưu thông tin';
        else if (paymentAvailable) jump.textContent = 'Xem lại đơn';
        else jump.textContent = methods.some(method => !method.disabled) ? 'Chọn thanh toán' : 'Thử lại';
        document.getElementById('payment-options').disabled = busy;
        elements.note.disabled = busy;
        confirmation.hidden = editing || !paymentAvailable;
        confirmation.textContent = !paymentAvailable
            ? ''
            : selectedMethod.value === 'COD'
                ? 'Trả tiền khi nhận hàng'
                : 'Thanh toán bằng VietQR sau khi đặt hàng';
        changeVoucher.disabled = removeVoucher.disabled = busy;
        retryPayment.disabled = busy;
        document.getElementById('delivery-required').classList.toggle('d-none', !editing);
        document.getElementById('delivery-fields').disabled = busy;
        edit.disabled = busy;
        elements.applyVoucher.disabled = busy;
        elements.voucherCode.disabled = busy;
        if (elements.choices) elements.choices.disabled = busy;
    }

    function deliveryMessage(text = '', error = false) {
        message.textContent = text;
        message.className = 'small mb-3 ' + (!text ? 'd-none' : error ? 'text-danger' : 'text-success');
    }

    function showDelivery(open = false) {
        const saved = currentCart.shipping_address;
        const missing = [];
        const labels = {fullname: 'họ tên', phone: 'số điện thoại', address: 'địa chỉ'};
        for (const name of fields) {
            const input = elements[name];
            input.value = saved[name] || '';
            input.classList.remove('is-invalid');
            if (!input.value.trim() || (name === 'phone' && input.value.trim().length < 8)) missing.push(labels[name]);
        }
        deliveryPoint.restore(saved);
        document.getElementById('address-picker').open = false;
        editing = open || missing.length > 0;
        document.getElementById('delivery-hint').textContent = missing.length
            ? 'Vui lòng bổ sung ' + missing.join(', ') + ' để nhận hàng.'
            : '';
        document.getElementById('delivery-recipient').replaceChildren(...[saved.fullname, saved.phone].filter(Boolean).map(value => {
            const span = document.createElement('span');
            span.textContent = value;
            return span;
        }));
        document.getElementById('delivery-address').textContent = saved.address || '';
        document.getElementById('delivery-summary').classList.toggle('d-none', editing);
        delivery.classList.toggle('d-none', !editing);
        cancel.classList.toggle('d-none', missing.length > 0);
        deliveryMessage();
        updateControls();
    }

    function renderVoucher() {
        if (!elements.choices) {
            const select = document.createElement('select');
            select.className = 'form-select mb-2';
            select.setAttribute('aria-label', 'Chọn mã giảm giá');
            select.onchange = () => {
                elements.voucherCode.value = select.value;
                if (select.value) refreshOrder(select.value);
            };
            elements.voucherCode.parentElement.before(select);
            elements.choices = select;
        }
        const choices = currentCart.available_vouchers || [];
        elements.choices.replaceChildren(new Option('Chọn mã có sẵn', ''));
        for (const v of choices) {
            const label = v.code + ' · ' + v.name + (v.missing ? ' · Mua thêm ' + Utils.formatPrice(v.missing) : '');
            const option = new Option(label, v.code);
            option.disabled = v.missing > 0;
            elements.choices.add(option);
        }
        elements.choices.hidden = !choices.length;
        elements.choices.value = '';
        elements.voucherCode.value = '';
        picker.hidden = Boolean(appliedVoucher);
        changeVoucher.textContent = 'Đổi';
    }

    // Địa chỉ, mặt hàng, voucher và mã xác nhận phải thuộc cùng một lần xem trước.
    async function preview(code) {
        const body = code ? {...buy, voucher_code: code} : buy;
        const {data} = await OrderService.preview(body);
        currentCart = data;
        appliedVoucher = data.voucher?.code ? data.voucher : null;
        renderVoucher();
        renderOrderSummary(data);
    }

    async function refreshOrder(code, saveAddress = false) {
        if (busy) return;
        busy = true;
        updateControls();
        let saved = false;
        voucherMessage();
        try {
            if (saveAddress) {
                save.textContent = 'Đang lưu…';
                const profile = Object.fromEntries(fields.map(name => [name, elements[name].value.trim()]));
                const result = await AuthService.updateProfile({...profile, ...deliveryPoint.values()});
                AppAuth.updateDisplayName(result?.data?.fullname || profile.fullname);
                saved = true;
            }
            try {
                await preview(code);
            } catch (error) {
                if (!code || !error.code?.startsWith('VOUCHER_') || (!saved && code !== appliedVoucher?.code)) throw error;
                await preview(null);
                Utils.showToast(error.message, 'warning');
            }
            if (saved || !editing) showDelivery();
            if (saved && !editing) {
                deliveryMessage('Đã lưu thông tin nhận hàng.');
                document.getElementById('delivery-summary').scrollIntoView({block: 'nearest'});
            }
            elements.loading.classList.add('d-none');
            elements.content.classList.remove('d-none');
        } catch (error) {
            if (error.status === 401) {
                handleUnauthenticated();
                return;
            }
            const detail = Object.values(error.details || {}).flat().join(' ');
            const reason = detail || error.message || 'Không thể tải thông tin đơn hàng.';
            if (saveAddress && !saved) {
                deliveryMessage(reason, true);
                message.scrollIntoView({block: 'center'});
            } else if (saved || !currentCart) {
                // Hồ sơ đã lưu nhưng báo giá cũ không còn dùng được. Thử lại chỉ tải báo giá.
                currentCart = null;
                editing = false;
                elements.content.classList.add('d-none');
                elements.loading.classList.remove('d-none');
                const notice = saved ? 'Đã lưu thông tin nhận hàng. Chưa tải được đơn hàng. ' : '';
                showLoadError(elements.loading, notice + reason, () => refreshOrder(code));
                const source = document.getElementById('checkout-source').cloneNode(true);
                source.removeAttribute('id');
                source.className = 'btn btn-link mt-2';
                source.textContent = buy.variant_id ? 'Xem sản phẩm' : 'Quay lại giỏ hàng';
                elements.loading.append(source);
                elements.loading.scrollIntoView({block: 'center'});
            } else {
                if (code && !picker.hidden) voucherMessage(reason);
                else Utils.showToast(reason, 'warning');
                if (elements.choices) elements.choices.value = '';
            }
        } finally {
            busy = false;
            save.textContent = 'Lưu thông tin nhận hàng';
            updateControls();
        }
    }

    retryPayment.onclick = () => refreshOrder(appliedVoucher?.code);
    edit.onclick = () => {
        showDelivery(true);
        elements.fullname.focus({preventScroll: true});
        elements.fullname.scrollIntoView({block: 'center'});
    };
    cancel.onclick = () => {
        showDelivery();
        edit.focus();
    };
    elements.address.addEventListener('change', updateControls);
    delivery.addEventListener('input', event => {
        event.target.classList.remove('is-invalid');
        deliveryMessage();
        updateControls();
    });
    delivery.addEventListener('submit', event => {
        event.preventDefault();
        if (busy || !editing) return;
        let firstInvalid;
        for (const name of fields) {
            const input = elements[name];
            const value = input.value.trim();
            const invalid = !value || (name === 'phone' && value.length < 8);
            input.classList.toggle('is-invalid', invalid);
            if (invalid) firstInvalid ||= input;
        }
        if (firstInvalid) {
            firstInvalid.focus({preventScroll: true});
            firstInvalid.scrollIntoView({block: 'center'});
            return;
        }
        refreshOrder(appliedVoucher?.code, true);
    });

    function handleUnauthenticated() {
        location.replace('/login?redirect=' + encodeURIComponent(back));
    }

    /**
     * Render tóm tắt đơn hàng ở cột bên phải
     */
    function renderOrderSummary(cart) {
        elements.itemCount.textContent = cart.total_quantity;
        elements.subtotal.textContent = Utils.formatPrice(cart.subtotal);
        renderOrderTotal();

        elements.itemsList.innerHTML = '';
        (cart.items || []).forEach(item => {
            const itemRow = document.createElement('div');
            itemRow.className = 'checkout-line';

            const imgHtml = item.image_url
                ? `<img src="${Utils.escapeHtml(item.image_url)}" alt="${Utils.escapeHtml(item.product_name)}" class="rounded me-2" style="width: 44px; height: 44px; object-fit: contain;">`
                : `<div class="bg-light rounded me-2 d-flex align-items-center justify-content-center text-muted" style="width: 44px; height: 44px;"><i class="bi bi-box"></i></div>`;

            itemRow.innerHTML = `
                <div class="d-flex align-items-center checkout-product">
                    ${imgHtml}
                    <div>
                        <div class="fw-semibold small">${Utils.escapeHtml(item.product_name)}</div>
                        <div class="text-muted small">${Utils.escapeHtml(item.variant_name)}<span class="d-block">Số lượng: ${item.quantity}</span></div>
                    </div>
                </div>
                <div class="fw-semibold text-danger small text-end ms-auto">
                    ${Utils.formatPrice(item.subtotal)}
                </div>
            `;
            elements.itemsList.appendChild(itemRow);
        });
    }

    function renderOrderTotal() {
        const discount = Number(appliedVoucher?.discount_amount || 0);
        const total = Number(currentCart.total_amount);

        elements.totalAmount.textContent = Utils.formatPrice(total);
        document.getElementById('mobile-total').textContent = elements.totalAmount.textContent;
        const available = currentCart.available_payment_methods;
        for (const method of methods) {
            method.disabled = !available.includes(method.value);
            method.closest('label').classList.toggle('opacity-50', method.disabled);
            if (method.disabled && method.checked) {
                method.checked = false;
                awaitingChoice = true;
            }
        }
        const first = methods.find(method => !method.disabled);
        retryPayment.hidden = !!first;
        if (!first) {
            paymentNotice.textContent = 'Hiện chưa có phương thức thanh toán phù hợp cho đơn này. Vui lòng thử lại sau.';
        } else if (awaitingChoice) {
            paymentNotice.textContent = available.includes('COD')
                ? 'Phương thức trước không còn khả dụng. Vui lòng chọn lại.'
                : 'Đơn này không áp dụng COD. Vui lòng chọn VietQR.';
        } else if (methods.length !== available.length) {
            paymentNotice.textContent = first.value === 'VietQR'
                ? 'Đơn này chỉ áp dụng VietQR.'
                : 'VietQR tạm thời không khả dụng. Bạn có thể thanh toán khi nhận hàng.';
        } else {
            paymentNotice.textContent = '';
        }
        elements.discountRow?.classList.toggle('d-none', !appliedVoucher);

        if (appliedVoucher) {
            elements.discountLabel.textContent = appliedVoucher.code;
            elements.discountAmount.textContent = '-' + Utils.formatPrice(discount);
        }
    }

    elements.applyVoucher.onclick = () => {
        const code = elements.voucherCode.value.trim().toUpperCase();
        if (!code) {
            voucherMessage('Vui lòng nhập mã giảm giá.');
            return elements.voucherCode.focus();
        }
        refreshOrder(code);
    };
    elements.voucherCode.onkeydown = event => {
        if (event.key === 'Enter') {
            event.preventDefault();
            elements.applyVoucher.click();
        }
    };

    elements.btnSubmitOrder.addEventListener('click', async function () {
        if (busy || editing || !currentCart) return;
        const {fullname, phone, address} = currentCart.shipping_address;
        const note = elements.note.value.trim();
        const paymentMethod = methods.find(method => !method.disabled && method.checked)?.value;
        if (!paymentMethod) return Utils.showToast('Vui lòng chọn phương thức thanh toán.', 'warning');

        busy = true;
        updateControls();
        elements.btnSubmitOrder.innerHTML = `
            <span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
            Đang xử lý đơn hàng...
        `;

        try {
            const payload = {
                ...buy, quote_hash: currentCart.quote_hash,
                fullname: fullname,
                phone: phone,
                address: address,
                note: note || null,
                payment_method: paymentMethod,
                voucher_code: appliedVoucher?.code || null
            };

            if (submittedBody !== JSON.stringify(payload)) {
                submittedBody = JSON.stringify(payload);
                submission = {requestKey: createRequestKey()};
            }
            const res = await OrderService.checkout(payload, submission);
            const orderData = res.data;

            if (orderData && orderData.order_number) {
                Utils.showToast(
                    paymentMethod === 'VietQR'
                        ? 'Đã tạo đơn hàng. Bạn có thể xem mã VietQR trong chi tiết đơn.'
                        : 'Đặt hàng thành công!',
                    'success'
                );

                location.href = '/orders/' + encodeURIComponent(orderData.order_number) + '?placed=1';
            } else {
                throw new Error('Không nhận được thông tin đơn hàng đã tạo.');
            }
        } catch (error) {
            console.error('Lỗi khi submit checkout:', error);

            const errCode = error?.code || error?.error?.code;
            let errMsg = error?.message || error?.error?.message || 'Đặt hàng không thành công. Vui lòng kiểm tra lại.';

            // Nếu có chi tiết validation
            if (error?.details && typeof error.details === 'object') {
                const detailMsgs = Object.values(error.details).flat().join(' ');
                if (detailMsgs) errMsg = detailMsgs;
            }

            if (errCode?.startsWith('VOUCHER_') || ['QUOTE_CHANGED', 'PROFILE_REQUIRED', 'VIETQR_UNAVAILABLE', 'COD_LIMIT',
                'INSUFFICIENT_STOCK', 'ITEM_UNAVAILABLE', 'EMPTY_CART', 'ORDER_QUANTITY'].includes(errCode)) {
                resetSubmitButton();
                Utils.showToast(errMsg, 'warning');
                currentCart = null;
                await refreshOrder(appliedVoucher?.code);
                return;
            }
            Utils.showToast(errMsg, 'error');

            resetSubmitButton();
        }
    });

    function resetSubmitButton() {
        busy = false;
        updateControls();
        elements.btnSubmitOrder.innerHTML = '<i class="fa-solid fa-check me-2"></i> Xác nhận đặt hàng';
    }

    window.addEventListener('pageshow', event => {
        if (event.persisted && !editing) {
            resetSubmitButton();
            refreshOrder(appliedVoucher?.code);
        }
    });
    refreshOrder(null);
});
