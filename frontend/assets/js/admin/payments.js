import { renderOrderDetail } from './order-detail.js';
import { Utils } from '../core/utils.js';
import { AdminService } from '../services/adminService.js';
import { pagedList, bindFilters, getOrderStatusBadge, getPaymentStatusBadge } from './controls.js';

document.addEventListener('DOMContentLoaded', function () {
    let currentPage = 1;

    const searchInput = document.getElementById('paymentSearchInput');
    const methodFilter = document.getElementById('paymentMethodFilter');
    const statusFilter = document.getElementById('paymentStatusFilter');
    const btnFilter = document.getElementById('btnFilterPayments');
    const btnReload = document.getElementById('btnReloadPayments');
    const tableBody = document.getElementById('paymentsTableBody');
    const dialog = document.getElementById('payment-detail');
    const detail = document.getElementById('payment-order-body');
    tableBody.addEventListener('click', async event => {
        const number = event.target.closest('button[data-order]')?.dataset.order;
        if (!number) return;
        dialog.dataset.order = number;
        dialog.querySelector('h2').textContent = 'Đơn hàng ' + number;
        detail.textContent = 'Đang tải đơn hàng…';
        dialog.showModal();
        try {
            const {data} = await AdminService.order(number);
            if (dialog.dataset.order === number) renderOrderDetail(detail, data);
        } catch (error) {
            if (dialog.dataset.order === number) detail.textContent = error.message || 'Không tải được đơn hàng.';
        }
    });
    const paginationContainer = document.getElementById('paginationPayments');

    const fetchList = pagedList({
        tableBody, paginationContainer, entity: 'giao dịch', pageSize: 15,
        fields: {q: searchInput, method: methodFilter, status: statusFilter},
        fetchData: params => AdminService.payments(params),
        render: renderPaymentsTable, onPage: loadPayments
    });
    function loadPayments(page = 1) {
        currentPage = page;
        return fetchList(page);
    }

    function renderPaymentsTable(payments) {
        if (!tableBody) return;

        if (payments.length === 0) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="8" class="text-center py-4 text-muted">
                        Không tìm thấy giao dịch thanh toán nào phù hợp.
                    </td>
                </tr>`;
            return;
        }

        tableBody.innerHTML = payments.map(p => {
            const actionHtml = `<button class="btn btn-sm btn-outline-primary" data-order="${Utils.escapeHtml(p.order_number)}">Xem đơn</button>`;
            const received = p.status === 'Paid' ? p.amount : 0;
            return `
                <tr>
                    <td>
                        <strong class="text-primary fs-6">${Utils.escapeHtml(p.order_number)}</strong>
                    </td>
                    <td>
                        <div class="fw-semibold text-dark">${Utils.escapeHtml(p.user_fullname || 'Khách chưa đăng nhập')}</div>
                        <small class="text-muted">${Utils.escapeHtml(p.user_email || '')}</small>
                    </td>
                    <td>
                        <span class="badge ${p.method === 'VietQR' ? 'bg-primary' : 'bg-light text-dark border'} fw-bold">
                            ${Utils.escapeHtml(p.method)}
                        </span>
                    </td>
                    <td class="text-end fw-bold text-dark fs-6">
                        ${Utils.formatPrice(p.amount)}
                    <div class="fw-normal small text-muted">Thực thu ${Utils.formatPrice(received)}</div>
                    ${p.status === 'Refunded' ? '<div class="fw-normal small text-primary">Đã hoàn ' + Utils.formatPrice(p.amount) + '</div>' : ''}
                    </td>
                    <td class="text-center">
                        ${getPaymentStatusBadge(p.status)}
                    </td>
                    <td class="text-center">
                        ${getOrderStatusBadge(p.order_status)}
                    </td>
                    <td class="small">
                        ${p.paid_at ? `<span class="text-success fw-bold">${Utils.formatDate(p.paid_at)}</span>` : '<span class="text-muted">Chưa thanh toán</span>'}
                    </td>
                    <td class="text-end">
                        ${actionHtml}
                    </td>
                </tr>
            `;
        }).join('');

    }

    bindFilters(searchInput, [methodFilter, statusFilter], btnFilter, () => loadPayments(1));
    btnReload?.addEventListener('click', () => loadPayments(currentPage));

    loadPayments(1);
});
