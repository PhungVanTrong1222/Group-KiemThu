import { Utils } from '../core/utils.js';
import { getOrderStatusBadge, getPaymentStatusBadge } from './controls.js';
import { orderStatusLabel as getStatusLabel } from '../utils/status.js';

function getHistoryActionLabel(action) {
    const map = {
        'checkout_created': 'Khách tạo đơn hàng',
        'customer_cancelled': 'Khách hủy đơn hàng',
        'admin_status_updated': 'Admin cập nhật trạng thái đơn',
        'cod_payment_confirmed': 'Admin xác nhận đã thu COD',
        'vietqr':'Nhận tiền VietQR', 'expired':'Hết hạn thanh toán', 'waybill':'Tạo vận đơn',
        'picked_up':'Đã lấy hàng', 'delivered':'Giao thành công', 'refused':'Khách từ chối nhận',
        'return_arrived':'Đơn vị vận chuyển báo đã trả kiện hàng',
        'Returned':'Nhận lại hàng', 'cod':'Nhận thông báo chuyển tiền COD',
        'vietqr_cancelled': 'Admin hủy đơn VietQR',
    };
    return map[action] || action || 'Cập nhật đơn hàng';
}

function renderStatusHistory(history) {
    if (!history || history.length === 0) {
        return '<p class="text-muted small mb-0">Chưa có lịch sử thao tác cho đơn hàng này.</p>';
    }

    return `
        <div class="list-group list-group-flush border rounded">
            ${history.map(event => {
                const actor = event.actor?.fullname || event.actor?.email || 'Hệ thống';
                const transition = event.from_status
                    ? `${Utils.escapeHtml(getStatusLabel(event.from_status))} <i class="fas fa-arrow-right mx-1 text-muted"></i> ${Utils.escapeHtml(getStatusLabel(event.to_status))}`
                    : Utils.escapeHtml(getStatusLabel(event.to_status));
                const reason = event.reason
                    ? `<div class="small text-muted mt-1"><strong>Lý do:</strong> ${Utils.escapeHtml(event.reason)}</div>`
                    : '';

                return `
                    <div class="list-group-item py-2">
                        <div class="d-flex justify-content-between align-items-start gap-2">
                            <div>
                                <div class="fw-semibold small">${Utils.escapeHtml(getHistoryActionLabel(event.action))}</div>
                                <div class="small text-dark">${transition}</div>
                                <div class="small text-muted">Thực hiện bởi: ${Utils.escapeHtml(actor)}</div>
                                ${reason}
                            </div>
                            <small class="text-muted text-nowrap">${Utils.formatDate(event.created_at)}</small>
                        </div>
                    </div>
                `;
            }).join('')}
        </div>
    `;
}

export function renderOrderDetail(orderModalBody, order) {
    const addr = order.shipping_address || {};
    const payment = order.payment || {};
    const items = order.items || [];
    const user = order.user || {};
    const history = order.status_history || [];

    let attemptsHtml = '';
    if (payment.attempts && payment.attempts.length > 0) {
        attemptsHtml = `
            <div class="mt-2">
                <span class="small fw-bold text-muted">Lịch sử giao dịch (${payment.attempts.length} lần):</span>
                <ul class="list-unstyled small mb-0 mt-1 ps-2 border-start">
                    ${payment.attempts.map(a => `
                        <li>
                            <code>${Utils.escapeHtml(a.transaction_reference)}</code>:
                            <span class="fw-bold">${getPaymentStatusBadge(a.status)}</span>
                            (${Utils.formatPrice(a.amount)})
                            <span class="text-muted">${Utils.formatDate(a.created_at)}</span>
                        </li>
                    `).join('')}
                </ul>
            </div>
        `;
    }

    const lastChange = history.find(item => item.to_status === 'Cancelled');
    orderModalBody.innerHTML = `
        <div class="d-flex align-items-center flex-wrap gap-2 mb-3">
            ${getOrderStatusBadge(order.status)}
            ${lastChange?.reason ? '<span>' + Utils.escapeHtml(lastChange.reason) + '</span>' : ''}
            ${order.shipment?.tracking ? '<span>Vận đơn ' + Utils.escapeHtml(order.shipment.tracking) + '</span>' : ''}
        </div>
        <div class="row mb-4">
            <!-- Thông tin khách hàng & Giao hàng -->
            <div class="col-md-6 mb-3 mb-md-0">
                <div class="card h-100 border">
                    <div class="card-header bg-light py-2 fw-bold text-dark">
                        <i class="fas fa-map-marker-alt text-danger me-1"></i> Người nhận & Địa chỉ giao hàng
                    </div>
                    <div class="card-body py-3">
                        <div class="mb-1"><strong>Họ tên nhận:</strong> ${Utils.escapeHtml(addr.fullname || user.fullname || '—')}</div>
                        <div class="mb-1"><strong>Số điện thoại:</strong> ${Utils.escapeHtml(addr.phone || user.phone || '—')}</div>
                        <div class="mb-2"><strong>Địa chỉ giao:</strong> ${Utils.escapeHtml(addr.address || '—')}</div>
                        <div class="border-top pt-2 mt-2 small text-muted">
                            <div><strong>Tài khoản đặt:</strong> ${Utils.escapeHtml(user.fullname || 'Khách chưa đăng nhập')} (${Utils.escapeHtml(user.email || '—')})</div>
                            <div><strong>Ngày đặt:</strong> ${Utils.formatDate(order.created_at)}</div>
                            <div><strong>Ghi chú đơn:</strong> <span class="text-dark fst-italic">${Utils.escapeHtml(order.note || 'Không có')}</span></div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Thông tin Thanh toán -->
            <div class="col-md-6">
                <div class="card h-100 border">
                    <div class="card-header bg-light py-2 fw-bold text-dark">
                        <i class="fas fa-credit-card text-primary me-1"></i> Thông tin Thanh toán
                    </div>
                    <div class="card-body py-3">
                        <div class="d-flex justify-content-between mb-2">
                            <span>Phương thức:</span>
                            <strong class="badge text-bg-light border font-size-14">${Utils.escapeHtml(order.payment_method)}</strong>
                        </div>
                        <div class="d-flex justify-content-between mb-2">
                            <span>Trạng thái thanh toán:</span>
                            <div>${getPaymentStatusBadge(payment.status)}</div>
                        </div>

                        <div class="d-flex justify-content-between mb-2">
                            <span>Thời gian thanh toán:</span>
                            <span class="text-dark">${payment.paid_at ? Utils.formatDate(payment.paid_at) : '<em class="text-muted">Chưa thanh toán</em>'}</span>
                        </div>
                        ${order.payment_expires_at ? `
                            <div class="d-flex justify-content-between mb-2 small text-muted">
                                <span>Hạn thanh toán:</span>
                                <span>${Utils.formatDate(order.payment_expires_at)}</span>
                            </div>
                        ` : ''}
                        ${attemptsHtml}
                        ${(order.transactions || []).map(t => `
                            <div class="border-top pt-2 mt-2 small">
                                <strong>${t.kind === 'refund' ? 'Đã hoàn' : 'Giao dịch'} · ${Utils.formatPrice(t.amount)}</strong>
                                <div>${Utils.escapeHtml(t.reference)} · ${Utils.escapeHtml(Utils.formatDate(t.occurred_at))}</div>
                            </div>`).join('')}
                    </div>
                </div>
            </div>
        </div>

        <!-- Danh sách mặt hàng -->
        <h6 class="fw-bold text-dark mb-2">
            <i class="fas fa-shopping-basket me-1"></i> Mặt hàng trong đơn (${items.length} món)
        </h6>
        <div class="table-responsive border rounded mb-3">
            <table class="table table-sm table-hover align-middle mb-0 bg-white">
                <thead class="table-light">
                    <tr>
                        <th>Mã SKU</th>
                        <th>Tên sản phẩm</th>
                        <th>Biến thể</th>
                        <th class="text-end">Đơn giá</th>
                        <th class="text-center" style="width: 80px;">SL</th>
                        <th class="text-end">Thành tiền</th>
                    </tr>
                </thead>
                <tbody>
                    ${items.map(item => `
                        <tr>
                            <td><code>${Utils.escapeHtml(item.sku)}</code></td>
                            <td><strong>${Utils.escapeHtml(item.product_name)}</strong></td>
                            <td><span class="text-muted">${Utils.escapeHtml(item.variant_name || '')}</span></td>
                            <td class="text-end">${Utils.formatPrice(item.unit_price)}</td>
                            <td class="text-center fw-bold">${item.quantity}</td>
                            <td class="text-end fw-bold text-dark">${Utils.formatPrice(item.subtotal)}</td>
                        </tr>
                    `).join('')}
                </tbody>
                <tfoot class="bg-light fw-bold">
                    <tr>
                        <td colspan="5" class="text-end">Tạm tính tiền hàng:</td>
                        <td class="text-end">${Utils.formatPrice(order.subtotal)}</td>
                    </tr>
                    ${order.discount_amount > 0 ? `<tr class="text-success">
                        <td colspan="5" class="text-end">Giảm giá ${Utils.escapeHtml(order.voucher_code || '')}</td>
                        <td class="text-end">−${Utils.formatPrice(order.discount_amount)}</td>
                    </tr>` : ''}
                    <tr>
                        <td colspan="5" class="text-end">Phí vận chuyển:</td>
                        <td class="text-end">${Utils.formatPrice(order.shipping_fee)}</td>
                    </tr>
                    <tr class="h5 text-primary">
                        <td colspan="5" class="text-end fw-bold">TỔNG CỘNG THANH TOÁN:</td>
                        <td class="text-end fw-bold text-danger">${Utils.formatPrice(order.total_amount)}</td>
                    </tr>
                </tfoot>
            </table>
        </div>

        <h6 class="fw-bold text-dark mb-2 mt-4">
            <i class="fas fa-clock-rotate-left me-1"></i> Lịch sử xử lý đơn hàng
        </h6>
        ${renderStatusHistory(history)}
    `;
}
