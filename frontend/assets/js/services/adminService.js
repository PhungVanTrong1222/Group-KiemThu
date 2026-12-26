import { ApiClient, createRequestKey } from '../core/api.js';

const base = '/admin/';
const list = (resource, params) => ApiClient.get(base + resource, params);
const order = number => base + 'orders/' + encodeURIComponent(number);

export const AdminService = {
    categories: () => list('categories'),
    createCategory: data => ApiClient.post(base + 'categories', data),
    updateCategory: (id, data) => ApiClient.patch(base + 'categories/' + id, data),

    products: params => list('products', params),
    product: id => ApiClient.get(base + 'products/' + id),
    createProduct: data => ApiClient.post(base + 'products', data),
    updateProduct: (id, data) => ApiClient.patch(base + 'products/' + id, data),
    createVariant: (id, data) => ApiClient.post(base + 'products/' + id + '/variants', data),
    updateVariant: (id, data) => ApiClient.patch(base + 'variants/' + id, data),
    uploadImage: (id, file) => ApiClient.upload(base + 'products/' + id + '/images', file),
    deleteImage: id => ApiClient.delete(base + 'product-images/' + id),
    setPrimaryImage: id => ApiClient.patch(base + 'product-images/' + id + '/primary'),

    inventory: params => list('inventory', params),
    history: id => ApiClient.get(base + 'inventory/' + id + '/history'),
    receive: (id, quantity, options = {requestKey: createRequestKey()}) => ApiClient.post(base + 'inventory/' + id + '/receive', {quantity}, options),
    adjust: (id, data, options = {requestKey: createRequestKey()}) => ApiClient.post(base + 'inventory/' + id + '/adjust', data, options),

    orders: params => list('orders', params),
    order: number => ApiClient.get(order(number)),
    createWaybill: (number, data, options = {requestKey: createRequestKey()}) =>
        ApiClient.post(order(number) + '/waybill', data, options),
    updateOrder: (number, data, options = {requestKey: createRequestKey()}) =>
        ApiClient.patch(order(number) + '/status', data, options),
    payments: params => list('payments', params),
    revenue: params => list('reports/revenue', params),

    vouchers: params => list('vouchers', params),
    createVoucher: data => ApiClient.post(base + 'vouchers', data),
    updateVoucher: (id, data) => ApiClient.patch(base + 'vouchers/' + encodeURIComponent(id), data),
    users: params => list('users', params),
    setUserStatus: (id, data) => ApiClient.patch(base + 'users/' + id + '/status', data)
};
