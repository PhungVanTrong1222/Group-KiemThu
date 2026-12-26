import { Utils } from '../core/utils.js';
import { SHOP_LIMITS } from '../config/shop.js';
import { orderStatusLabel, orderStatusClass, paymentStatusLabel, paymentStatusClass } from '../utils/status.js';
import { OrderService } from '../services/orderService.js';

document.addEventListener('DOMContentLoaded', async function () {
    const pageContainer = document.getElementById('order-detail-page');
    const orderNumber = pageContainer?.getAttribute('data-order-number');

    const elements = {
        placedBanner: document.getElementById('order-placed-banner'),
        loading: document.getElementById('order-loading'),
        error: document.getElementById('order-error'),
        errorTitle: document.getElementById('error-title'),
        errorMessage: document.getElementById('error-message'),
        content: document.getElementById('order-content'),
        txtOrderNumber: document.getElementById('txt-order-number'),
        badgeOrderStatus: document.getElementById('badge-order-status'),
        txtCreatedAt: document.getElementById('txt-created-at'),
        txtPaymentMethod: document.getElementById('txt-payment-method'),
        badgePaymentStatus: document.getElementById('badge-payment-status'),
        btnCancelOrder: document.getElementById('btn-cancel-order'),
        timelineCard: document.getElementById('order-timeline-card'),
        tbody: document.getElementById('order-items-tbody'),
        subtotal: document.getElementById('txt-subtotal'),
        discountRow: document.getElementById('detail-discount-row'),
        voucherCode: document.getElementById('detail-voucher-code'),
        discount: document.getElementById('detail-discount'),
        totalAmount: document.getElementById('txt-total-amount'),
        receiverName: document.getElementById('txt-receiver-name'),
        receiverPhone: document.getElementById('txt-receiver-phone'),
        receiverAddress: document.getElementById('txt-receiver-address'),
        blockOrderNote: document.getElementById('block-order-note'),
        receiverNote: document.getElementById('txt-receiver-note'),
        btnConfirmCancel: document.getElementById('btn-confirm-cancel'),
        cancelReason: document.getElementById('cancel-reason'),
        vietQrCard: document.getElementById('vietqr-instructions-card'),
        vietQrImage: document.getElementById('vietqr-image'),
        vietQrAmount: document.getElementById('vietqr-amount'),
        vietQrTransferContent: document.getElementById('vietqr-transfer-content'),
        btnCopyVietQrContent: document.getElementById('btn-copy-vietqr-content')
    };

    const urlParams = new URLSearchParams(location.search);
    const historyUrl = new URL('/account#orders', location.origin);
    for (const key of ['status', 'page']) {
        if (urlParams.has(key)) historyUrl.searchParams.set(key, urlParams.get(key));
    }
    pageContainer.querySelectorAll('a[href^="/account"]').forEach(link => { link.href = historyUrl.href; });

    /**
     * Tải thông tin đơn hàng
     */
    async function loadOrderDetail() {
        if (!orderNumber) {
            showError('Mã đơn hàng không hợp lệ.');
            return;
        }

        elements.loading.classList.remove('d-none');
        elements.content.classList.add('d-none');
        elements.error.classList.add('d-none');

        try {
            const res = await OrderService.getOrderDetail(orderNumber, {cache: 'no-store'});
            const data = res.data;

            if (data && data.order_number) {
                renderOrderDetail(data);
                elements.content.classList.remove('d-none');
            } else {
                throw new Error('Không tìm thấy thông tin đơn hàng.');
            }
        } catch (error) {
            console.error('Lỗi tải chi tiết đơn hàng:', error);
            if (error?.status === 401) {
                Utils.showToast('Vui lòng đăng nhập để xem thông tin đơn hàng.', 'warning');
                setTimeout(() => {
                    const returnUrl = location.pathname + location.search;
                    location.href = '/login?redirect=' + encodeURIComponent(returnUrl);
                }, 800);
                return;
            }

            const errMsg = error?.message || error?.error?.message || 'Đơn hàng không tồn tại hoặc bạn không có quyền xem đơn hàng này.';
            showError(errMsg);
            const retry = document.getElementById('retry-order');
            retry.hidden = [403, 404].includes(error?.status);
            document.getElementById('error-title').textContent = retry.hidden ? 'Không tìm thấy đơn hàng' : 'Không tải được đơn hàng';
            retry.onclick = loadOrderDetail;
        } finally {
            elements.loading.classList.add('d-none');
        }
    }

    function showError(msg) {
        elements.error.classList.remove('d-none');
        elements.errorMessage.textContent = msg;
    }

    /**
     * Render chi tiết đơn hàng ra giao diện
     */
    function renderOrderDetail(order) {
        elements.placedBanner.classList.toggle('d-none', urlParams.get('placed') !== '1' || order.status !== 'Pending');
        elements.txtOrderNumber.textContent = order.order_number;
        elements.txtCreatedAt.textContent = Utils.formatDate(order.created_at);
        elements.txtPaymentMethod.textContent = order.payment_method;

        // Trạng thái đơn hàng
        renderOrderStatusBadge(order.status);

        // Trạng thái thanh toán
        const pStatus = order.payment ? order.payment.status : 'Unpaid';
        renderPaymentStatusBadge(pStatus);

        const isPending = order.status === 'Pending';
        if (pStatus === 'Processing') elements.badgePaymentStatus.title = 'Nếu đã trả tiền cho người giao hàng, bạn không cần trả thêm.';

        elements.btnCancelOrder.classList.toggle('d-none', !order.allowed_actions?.includes('CANCEL_ORDER'));

        // Timeline trạng thái
        updateTimeline(order.status, order.cancelled_for_timeout, order.cancelled_by, order.shipment?.status);
        renderVietQrInstructions(order.payment_instructions);
        const refund = order.transactions?.find(t=>t.kind === 'refund');
        if (refund) {
            const receipt = document.createElement('div');
            receipt.className = 'small text-muted mt-2';
            receipt.textContent = [refund.reference,Utils.formatPrice(refund.amount),Utils.formatDate(refund.occurred_at),refund.reason].join(' · ');
            elements.badgePaymentStatus.append(receipt);
        }
        if (order.shipment) elements.txtPaymentMethod.textContent += ' · Vận đơn ' + order.shipment.tracking;
        if (isPending && order.payment_method === 'VietQR') {
            watchVietQr(order);
        }

        // Địa chỉ giao hàng
        const addr = order.shipping_address || {};
        elements.receiverName.textContent = addr.fullname || '--';
        elements.receiverPhone.textContent = addr.phone || '--';
        elements.receiverAddress.textContent = addr.address || '--';

        if (order.note) {
            elements.receiverNote.textContent = order.note;
            elements.blockOrderNote.classList.remove('d-none');
        } else {
            elements.blockOrderNote.classList.add('d-none');
        }

        // Bảng sản phẩm
        elements.tbody.innerHTML = '';
        const items = order.items || [];
        items.forEach(item => {
            const tr = document.createElement('tr');
            const name = Utils.escapeHtml(item.product_name);
            const product = item.product_slug && item.variant_id
                ? `<a class="fw-semibold text-dark" href="/products/${encodeURIComponent(item.product_slug)}?variant=${encodeURIComponent(item.variant_id)}">${name}</a>`
                : `<strong>${name}</strong>`;
            tr.innerHTML = `
                <td>
                    ${product}
                    <div class="small text-muted">
                        <span>Phân loại: ${Utils.escapeHtml(item.variant_name)}</span>
                        <span class="mx-1">•</span>
                        <span>SKU: ${Utils.escapeHtml(item.sku)}</span>
                    </div>
                </td>
                <td class="text-center">${Utils.formatPrice(item.unit_price)}</td>
                <td class="text-center fw-medium">${item.quantity}</td>
                <td class="text-end fw-bold text-danger">${Utils.formatPrice(item.subtotal)}</td>
            `;
            elements.tbody.appendChild(tr);
        });

        elements.subtotal.textContent = Utils.formatPrice(order.subtotal);
        const discount = Number(order.discount_amount || 0);
        elements.discountRow?.classList.toggle('d-none', discount <= 0);
        if (discount > 0) {
            elements.voucherCode.textContent = order.voucher_code ? '(' + order.voucher_code + ')' : '';
            elements.discount.textContent = '-' + Utils.formatPrice(discount);
        }
        elements.totalAmount.textContent = Utils.formatPrice(order.total_amount);
    }

    /**
     * Hiển thị badge trạng thái đơn hàng
     */
    function renderOrderStatusBadge(status) {
        elements.badgeOrderStatus.className = orderStatusClass(status);
        elements.badgeOrderStatus.textContent = orderStatusLabel(status);
    }

    function renderPaymentStatusBadge(status) {
        const badge = document.createElement('span');
        badge.className = paymentStatusClass(status);
        badge.textContent = paymentStatusLabel(status);
        elements.badgePaymentStatus.replaceChildren(badge);
    }

    // Đồng hồ chỉ quyết định khi nào ẩn mã. Trạng thái đơn luôn lấy từ máy chủ.
    function watchVietQr(order) {
        const clock = document.getElementById('qr-time');
        const controls = document.getElementById('vietqr-controls');
        const message = document.getElementById('vietqr-message');
        const refresh = document.getElementById('vietqr-refresh');
        let end = Date.now() + Number(order.seconds_left || 0) * 1000;
        const events = new AbortController();
        const options = {signal: events.signal};
        let nextCheck = Math.min(end, Date.now() + 5000);
        let request = null;
        let failed = false;
        let hasCode = Boolean(order.payment_instructions?.payload);

        function tick() {
            if (document.hidden) return;
            const now = Date.now();
            const left = Math.max(0, Math.ceil((end - now) / 1000));
            clock.textContent = left
                ? 'Còn ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0')
                : 'Mã VietQR đã hết hạn.';
            controls.hidden = !left || !hasCode;
            refresh.hidden = !controls.hidden && !failed;
            refresh.disabled = !!request;
            let notice = '';
            if (failed) notice = 'Chưa tải được trạng thái đơn. Trang sẽ tự thử lại.';
            else if (!left && now - end >= 30000) notice = 'Chưa có kết quả thanh toán. Vui lòng kiểm tra lại sau.';
            else if (left && !hasCode) notice = 'Mã thanh toán tạm thời chưa có. Trang sẽ tự cập nhật.';
            if (message.textContent !== notice) message.textContent = notice;
            if (now >= nextCheck) check();
        }

        async function check() {
            if (request || document.hidden || events.signal.aborted) return;
            const current = new AbortController();
            request = current;
            refresh.disabled = true;
            const timeout = setTimeout(() => current.abort(), 15000);
            try {
                const {data} = await OrderService.getOrderDetail(orderNumber, {cache: 'no-store', signal: current.signal});
                if (request !== current) return;
                if (data.status !== 'Pending') {
                    clearInterval(timer);
                    events.abort();
                    renderOrderDetail(data);
                    return;
                }
                if (Number.isFinite(data.seconds_left)) {
                    end = data.seconds_left > 0 ? Date.now() + data.seconds_left * 1000 : Math.min(end, Date.now());
                }
                if (data.payment_instructions?.payload && !hasCode) renderVietQrInstructions(data.payment_instructions);
                hasCode = Boolean(data.payment_instructions?.payload);
                failed = false;
            } catch (error) {
                if (request !== current) return;
                if (error.status === 401 || error.status === 404) {
                    clearInterval(timer);
                    events.abort();
                    loadOrderDetail();
                    return;
                }
                failed = true;
            } finally {
                clearTimeout(timeout);
                if (request === current && !events.signal.aborted) {
                    request = null;
                    const now = Date.now();
                    nextCheck = now < end ? Math.min(end, now + 5000) : now + (now - end < 30000 ? 3000 : 30000);
                    tick();
                }
            }
        }

        function resume() {
            if (document.hidden) {
                request?.abort();
                request = null;
                return;
            }
            nextCheck = 0;
            tick();
        }
        document.addEventListener('visibilitychange', resume, options);
        window.addEventListener('pageshow', event => { if (event.persisted) resume(); }, options);
        window.addEventListener('online', resume, options);
        refresh.addEventListener('click', check, options);
        elements.vietQrCard.classList.remove('d-none');
        const timer = setInterval(tick, 1000);
        tick();
    }

    function renderVietQrInstructions(instructions) {
        if (!elements.vietQrCard) return;

        if (!instructions || !instructions.payload) {
            elements.vietQrCard.classList.add('d-none');
            return;
        }

        const qr = window.qrcode(0, 'M');
        qr.addData(instructions.payload);
        qr.make();
        elements.vietQrImage.src = qr.createDataURL(6,24);
        elements.vietQrImage.alt = 'Mã VietQR của đơn hàng';
        elements.vietQrAmount.textContent = Utils.formatPrice(instructions.amount);
        elements.vietQrTransferContent.textContent = instructions.transfer_content || '--';
        elements.vietQrCard.classList.remove('d-none');
    }

    /**
     * Cập nhật thanh tiến trình Timeline (Stepper 5 bước)
     */
    function updateTimeline(status, cancelledForTimeout, cancelledBy, shipmentStatus) {
        const note = document.getElementById('order-status-note');
        const messages = {
            DeliveryFailed: shipmentStatus === 'AwaitingReceipt'
                ? 'Đơn vị vận chuyển đã báo trả hàng. Cửa hàng đang kiểm tra kiện hàng.'
                : 'Cửa hàng đang chờ nhận lại kiện hàng.',
            Returned: 'Cửa hàng đã nhận lại đủ hàng.',
            Cancelled: cancelledForTimeout
                ? `Đơn tự hủy sau ${SHOP_LIMITS.vietQrMinutes} phút chờ thanh toán. Bạn có thể đặt lại nếu vẫn muốn mua.`
                : cancelledBy === 'customer' ? 'Bạn đã hủy đơn hàng này.'
                : cancelledBy === 'store' ? 'Cửa hàng đã hủy đơn hàng này.'
                : 'Bạn có thể xem lại sản phẩm để đặt đơn mới.'
        };
        note.textContent = messages[status] || '';
        note.hidden = !note.textContent;
        elements.timelineCard.hidden = !note.hidden;
        if (!note.hidden) return;

        const stepsOrder = ['step-pending', 'step-confirmed', 'step-processing', 'step-shipped', 'step-delivered'];
        const statusIndexMap = {
            'Pending': 0,
            'Confirmed': 1,
            'Processing': 2,
            'Shipped': 3,
            'Delivered': 4
        };

        const currentIndex = statusIndexMap[status] !== undefined ? statusIndexMap[status] : 0;
        stepsOrder.forEach((stepId, index) => {
            const el = document.getElementById(stepId);
            if (!el) return;
            el.classList.remove('completed', 'active');
            el.removeAttribute('aria-current');
            if (index < currentIndex) {
                el.classList.add('completed');
            } else if (index === currentIndex) {
                el.classList.add('active');
                el.setAttribute('aria-current', 'step');
            }
        });
    }

    /**
     * Xử lý Hủy đơn hàng
     */
    elements.btnConfirmCancel.addEventListener('click', async function () {
        const reason = elements.cancelReason.value.trim();
        if (!reason) {
            elements.cancelReason.classList.add('is-invalid');
            return;
        }

        elements.cancelReason.classList.remove('is-invalid');
        this.disabled = true;
        this.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Đang hủy...';

        try {
            await OrderService.cancelOrder(orderNumber, {reason});

            Utils.showToast('Hủy đơn hàng thành công.', 'success');
            // Đóng modal
            const modalEl = document.getElementById('cancelOrderModal');
            if (window.bootstrap && window.bootstrap.Modal) {
                const modal = window.bootstrap.Modal.getInstance(modalEl);
                if (modal) modal.hide();
            }

            // Tải lại chi tiết đơn
            await loadOrderDetail();
        } catch (error) {
            console.error('Lỗi khi hủy đơn hàng:', error);
            const errMsg = error?.message || error?.error?.message || 'Không thể hủy đơn hàng.';
            Utils.showToast(errMsg, 'error');
        } finally {
            elements.btnConfirmCancel.disabled = false;
            elements.btnConfirmCancel.textContent = 'Xác nhận hủy đơn';
        }
    });

    elements.btnCopyVietQrContent?.addEventListener('click', async function () {
        const content = elements.vietQrTransferContent?.textContent || '';
        if (!content || content === '--') return;

        try {
            await navigator.clipboard.writeText(content);
            Utils.showToast('Đã sao chép nội dung chuyển khoản.', 'success');
        } catch (error) {
            const range = document.createRange();
            range.selectNodeContents(elements.vietQrTransferContent);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
            Utils.showToast('Đã chọn nội dung chuyển khoản. Nhấn Sao chép để lưu.', 'info');
        }
    });

    // Khởi chạy
    loadOrderDetail();
});
