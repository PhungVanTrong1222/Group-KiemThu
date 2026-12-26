import { ApiClient, createRequestKey } from '../core/api.js';

const order = number => '/orders/' + encodeURIComponent(number);
export const OrderService = {
    preview: data => ApiClient.post('/orders/preview', data),
    checkout: (data, options = {requestKey: createRequestKey()}) => ApiClient.post('/orders/checkout', data, options),
    getOrders: params => ApiClient.get('/orders', params),
    getOrderDetail: (number, options) => ApiClient.get(order(number), {}, options),
    cancelOrder: (number, data, options = {requestKey: createRequestKey()}) =>
        ApiClient.post(order(number) + '/cancel', data, options)
};
