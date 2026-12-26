import { ask } from '../core/ui.js';
import { Utils } from '../core/utils.js';
import { AdminService } from '../services/adminService.js';
import { pagedList, bindFilters, showModal, hideModal, getOrderStatusBadge, getPaymentStatusBadge } from './controls.js';
import { orderStatusLabel as getStatusLabel } from '../utils/status.js';
import { renderOrderDetail } from './order-detail.js';

document.addEventListener('DOMContentLoaded', function () {
    let currentPage = 1;

    const searchInput = document.getElementById('orderSearchInput');
    const statusFilter = document.getElementById('orderStatusFilter');
    const paymentMethodFilter = document.getElementById('orderPaymentMethodFilter');
    const btnFilter = document.getElementById('btnFilterOrders');
    const btnReload = document.getElementById('btnReloadOrders');
    const tableBody = document.getElementById('ordersTableBody');
    const paginationContainer = document.getElementById('paginationOrders');

    const modalOrderDetail = document.getElementById('modalOrderDetail');
    const orderModalTitle = document.getElementById('orderModalTitle');
    const orderModalBody = document.getElementById('orderModalBody');
    const orderStatusActionButtons = document.getElementById('orderStatusActionButtons');
    const cancelOrderModal = document.getElementById('cancelAdminOrderModal');
    const cancelOrderReason = document.getElementById('cancelAdminOrderReason');
    const btnConfirmAdminCancel = document.getElementById('btnConfirmAdminCancel');
    let pendingCancellationOrder = null;


    document.getElementById('btnCloseOrderModal')?.addEventListener('click', () => hideModal(modalOrderDetail));
    document.getElementById('btnBottomCloseOrder')?.addEventListener('click', () => hideModal(modalOrderDetail));

    const fetchList = pagedList({
        tableBody, paginationContainer, entity: 'đơn hàng', pageSize: 15,
        fields: {q: searchInput, status: statusFilter, payment_method: paymentMethodFilter},
        fetchData: params => AdminService.orders(params),
        render: renderOrdersTable, onPage: loadOrders
    });
    function loadOrders(page = 1) {
        currentPage = page;
        return fetchList(page);
    }

    function renderOrdersTable(orders) {
        if (!tableBody) return;

        if (orders.length === 0) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="8" class="text-center py-4 text-muted">
                        Không tìm thấy đơn hàng nào phù hợp với bộ lọc.
                    </td>
                </tr>`;
            return;
        }

        tableBody.innerHTML = orders.map(o => `
            <tr>
                <td>
                    <strong class="text-primary fs-6">${Utils.escapeHtml(o.order_number)}</strong>
                </td>
                <td>
                    <div class="fw-semibold text-dark">${Utils.escapeHtml(o.user_fullname || 'Khách chưa đăng nhập')}</div>
                    <small class="text-muted">${Utils.escapeHtml(o.user_email || '')}</small>
                </td>
                <td class="fw-bold text-dark fs-6">
                    ${Utils.formatPrice(o.total_amount)}
                </td>
                <td>
                    <span class="badge bg-light text-dark border fw-bold">${Utils.escapeHtml(o.payment_method)}</span>
                </td>
                <td class="text-center">
                    ${getPaymentStatusBadge(o.payment_status)}
                </td>
                <td class="text-center">
                    ${getOrderStatusBadge(o.order_status || o.status)}
                </td>
                <td class="text-muted small">
                    ${Utils.formatDate(o.created_at)}
                </td>
                <td class="text-end">
                    <button class="btn btn-sm btn-primary btn-view-order" data-number="${Utils.escapeHtml(o.order_number)}">
                        <i class="fas fa-eye me-1"></i> ${['Confirmed','Processing','DeliveryFailed'].includes(o.order_status) || (o.order_status === 'Pending' && o.payment_method === 'COD') ? 'Xử lý' : 'Xem chi tiết'}
                    </button>
                </td>
            </tr>
        `).join('');

        tableBody.querySelectorAll('.btn-view-order').forEach(btn => {
            btn.addEventListener('click', function () {
                const orderNum = this.getAttribute('data-number');
                openOrderDetailModal(orderNum);
            });
        });
    }

    // ==========================================
    // XỬ LÝ MODAL CHI TIẾT ĐƠN HÀNG
    // ==========================================
    async function openOrderDetailModal(orderNumber) {
        if (orderModalTitle) {
            orderModalTitle.innerHTML = `<i class="fas fa-receipt me-1"></i> Chi tiết Đơn hàng: <span class="text-warning">${Utils.escapeHtml(orderNumber)}</span>`;
        }
        if (orderModalBody) {
            orderModalBody.innerHTML = `
                <div class="text-center py-5">
                    <div class="spinner-border text-primary" role="status"></div>
                    <div class="mt-2 text-muted">Đang tải chi tiết đơn hàng...</div>
                </div>`;
        }
        if (orderStatusActionButtons) {
            orderStatusActionButtons.innerHTML = '';
        }

        showModal(modalOrderDetail);

        try {
            const res = await AdminService.order(orderNumber);
            if (!res || !res.success) {
                orderModalBody.innerHTML = `<div class="alert alert-danger">${Utils.escapeHtml(res?.error?.message || 'Không thể lấy thông tin đơn hàng')}</div>`;
                return;
            }

            renderOrderDetail(orderModalBody, res.data);
            renderOrderActions(res.data);
        } catch (error) {
            console.error(error);
            orderModalBody.innerHTML = `<div class="alert alert-danger">Đã có lỗi xảy ra khi tải chi tiết đơn hàng.</div>`;
        }
    }

    function renderOrderActions(order) {
        if (!orderStatusActionButtons) return;

        const allowed = new Set(order.allowed_actions || []);
        const actions = {
            CONFIRM_ORDER: '<button class="btn btn-primary btn-change-status" data-status="Confirmed">Xác nhận đơn</button>',
            START_PROCESSING: '<button class="btn btn-primary btn-change-status" data-status="Processing">Bắt đầu soạn hàng</button>',
            CREATE_WAYBILL: '<button class="btn btn-primary" id="create-waybill">Tạo vận đơn</button>',
            REPORT_SHORTAGE: '<button class="btn btn-outline-danger" id="damaged">Báo thiếu hoặc hỏng</button>',
            CANCEL_ORDER: '<button class="btn btn-danger btn-change-status" data-status="Cancelled">Hủy đơn</button>',
            CONFIRM_RETURN: '<button class="btn btn-primary btn-change-status" data-status="Returned">Xác nhận đã nhận đủ hàng</button>'
        };
        let buttonsHtml = '';

        if (order.payment_method === 'VietQR' && order.payment?.status === 'Pending' && order.status === 'Pending') {
            buttonsHtml += '<div>Chờ thanh toán VietQR</div>';
        }
        const buttons = Object.keys(actions).filter(code => allowed.has(code)).map(code => actions[code]);
        buttonsHtml += '<div class="d-flex flex-wrap gap-2">' + buttons.join('') + '</div>';


        orderStatusActionButtons.innerHTML = buttonsHtml;
        document.getElementById('create-waybill')?.addEventListener('click',async function () {
            const sizes = await ask({
                title: 'Tạo vận đơn', message: 'Đơn ' + order.order_number, accept: 'Tạo vận đơn',
                fields: [
                    {name: 'weight_g', label: 'Khối lượng (g)'}, {name: 'length_cm', label: 'Dài (cm)'},
                    {name: 'width_cm', label: 'Rộng (cm)'}, {name: 'height_cm', label: 'Cao (cm)'}
                ]
            });
            if (!sizes) return;
            const dimensions = Object.fromEntries([...sizes].map(([key, value]) => [key, Number(value)]));
            this.disabled = true;
            try {
                await AdminService.createWaybill(order.order_number, dimensions);
            } catch (e) {
                Utils.showToast(e.message || 'Chưa có phản hồi. Kiểm tra lại đơn trước khi thử lại.', 'error');
            } finally {
                await openOrderDetailModal(order.order_number);
            }
        });
        document.getElementById('damaged')?.addEventListener('click', async function () {
            const quantities = await ask({
                title: 'Báo thiếu hoặc hỏng',
                message: 'Đơn ' + order.order_number + ' sẽ bị hủy toàn bộ. Chỉ nhập số lượng thiếu hoặc hỏng chưa trừ kho.',
                accept: 'Hủy đơn và điều chỉnh kho', danger: true,
                fields: order.items.map(item => ({
                    name: String(item.variant_id), label: item.sku + ' · Tối đa ' + item.quantity,
                    min: 0, max: item.quantity, value: 0, full: true
                })),
                validate: data => [...data.values()].some(value => Number(value) > 0)
                    ? '' : 'Nhập số lượng thiếu hoặc hỏng của ít nhất một phiên bản.'
            });
            if (!quantities) return;
            const shortages = order.items.map(item => ({
                variant_id: item.variant_id, quantity: Number(quantities.get(String(item.variant_id)))
            })).filter(item => item.quantity > 0);
            await updateOrderStatus(order, 'Cancelled', this, 'Thiếu hoặc hỏng khi soạn hàng', shortages);
        });

        orderStatusActionButtons.querySelectorAll('.btn-change-status').forEach(btn => {
            btn.addEventListener('click', async function () {
                const newStatus = this.getAttribute('data-status');

                if (newStatus === 'Cancelled') {
                    openCancelOrderModal(order);
                    return;
                }

                if (!await ask({title: 'Cập nhật đơn ' + order.order_number,
                    message: 'Chuyển trạng thái sang “' + getStatusLabel(newStatus) + '”?',
                    accept: this.textContent.trim()})) {
                    return;
                }

                await updateOrderStatus(order, newStatus, this);
            });
        });
    }

    function openCancelOrderModal(order) {
        pendingCancellationOrder = order;
        if (cancelOrderReason) {
            cancelOrderReason.value = '';
            cancelOrderReason.classList.remove('is-invalid');
        }
        modalOrderDetail.addEventListener('hidden.bs.modal', () => showModal(cancelOrderModal), { once: true });
        hideModal(modalOrderDetail);
    }

    cancelOrderModal.addEventListener('hidden.bs.modal', () => {
        if (pendingCancellationOrder) showModal(modalOrderDetail);
        pendingCancellationOrder = null;
    });

    async function updateOrderStatus(order, newStatus, button, reason = null, shortages = null) {
        button.disabled = true;
        const oldText = button.innerHTML;
        button.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Đang cập nhật...';

        try {
            const payload = { status: newStatus };
            if (shortages) payload.shortages = shortages;
            if (newStatus === 'Cancelled') payload.reason = reason;

            await AdminService.updateOrder(order.order_number, payload);
            Utils.showToast('Cập nhật trạng thái đơn hàng thành công!', 'success');
            if (button === btnConfirmAdminCancel && cancelOrderModal.classList.contains('show')) {
                pendingCancellationOrder = null;
                await new Promise(resolve => {
                    cancelOrderModal.addEventListener('hidden.bs.modal', resolve, { once: true });
                    hideModal(cancelOrderModal);
                });
            }
            await openOrderDetailModal(order.order_number);
            await loadOrders(currentPage);
        } catch (error) {
            Utils.showToast(error.message || 'Lỗi khi cập nhật trạng thái', 'error');
        } finally {
            button.disabled = false;
            button.innerHTML = oldText;
        }
    }

    btnConfirmAdminCancel?.addEventListener('click', async function () {
        const reason = (cancelOrderReason?.value || '').trim();
        if (!reason) {
            cancelOrderReason?.classList.add('is-invalid');
            return;
        }
        cancelOrderReason?.classList.remove('is-invalid');

        if (!pendingCancellationOrder) return;
        await updateOrderStatus(pendingCancellationOrder, 'Cancelled', this, reason);
    });

    bindFilters(searchInput, [statusFilter, paymentMethodFilter], btnFilter, () => loadOrders(1));
    btnReload?.addEventListener('click', () => loadOrders(currentPage));

    loadOrders(1);
});
