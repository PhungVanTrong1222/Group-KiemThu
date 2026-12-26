import { ApiClient } from '../core/api.js';

let loading;
async function updated(request) {
    const result = await request;
    loading = undefined;
    window.dispatchEvent(new CustomEvent('cart:updated', {detail: result.data}));
    return result;
}

export const CartService = {
    getCart() {
        loading ??= ApiClient.get('/cart').finally(() => { loading = undefined; });
        return loading;
    },
    addItem: (variant_id, quantity = 1) => updated(ApiClient.post('/cart/items', {variant_id, quantity})),
    updateItem: (id, quantity) => updated(ApiClient.patch('/cart/items/' + id, {quantity})),
    removeItem: id => updated(ApiClient.delete('/cart/items/' + id)),
    clearCart: () => updated(ApiClient.delete('/cart'))
};
