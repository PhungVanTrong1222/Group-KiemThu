import { ApiClient } from '../core/api.js';

export const FavoriteService = {
    getAll: () => ApiClient.get('/favorites'),
    add: (variantId) => ApiClient.post(`/favorites/${encodeURIComponent(variantId)}`),
    remove: (variantId) => ApiClient.delete(`/favorites/${encodeURIComponent(variantId)}`),
};
