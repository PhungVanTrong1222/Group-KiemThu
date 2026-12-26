const orders = new Map([
    ['Pending', 'Chờ xác nhận'],
    ['Confirmed', 'Đã xác nhận'],
    ['Processing', 'Đang soạn hàng'],
    ['Shipped', 'Đang giao hàng'],
    ['Delivered', 'Đã giao hàng'],
    ['DeliveryFailed', 'Giao hàng thất bại'],
    ['Returned', 'Đã nhận lại hàng'],
    ['Cancelled', 'Đã hủy']
]);

const payments = new Map([
    ['Unpaid', 'Chưa thanh toán'],
    ['Pending', 'Chưa thanh toán'],
    ['Processing', 'Chờ đối soát'],
    ['Paid', 'Đã thanh toán'],
    ['Refunded', 'Đã hoàn tiền'],
    ['Failed', 'Thanh toán thất bại'],
    ['Cancelled', 'Chưa thu tiền']
]);

export const orderStatusLabel = status => orders.get(status) ?? 'Chưa cập nhật';
export const paymentStatusLabel = status => payments.get(status) ?? 'Chưa cập nhật';

const orderColors = {
    Pending: 'wait', Confirmed: 'active', Processing: 'progress', Shipped: 'active',
    Delivered: 'success', DeliveryFailed: 'error', Returned: 'neutral', Cancelled: 'error'
};
const paymentColors = {
    Pending: 'wait', Unpaid: 'wait', Processing: 'progress', Paid: 'success',
    Failed: 'error', Cancelled: 'neutral', Refunded: 'neutral'
};
export const orderStatusClass = status => 'ts-status ts-status-' + (orderColors[status] || 'neutral');
export const paymentStatusClass = status => 'ts-status ts-status-' + (paymentColors[status] || 'neutral');
export const getOrderStatusBadge = status =>
    `<span class="${orderStatusClass(status)}">${orderStatusLabel(status)}</span>`;
export const getPaymentStatusBadge = status =>
    `<span class="${paymentStatusClass(status)}">${paymentStatusLabel(status)}</span>`;
