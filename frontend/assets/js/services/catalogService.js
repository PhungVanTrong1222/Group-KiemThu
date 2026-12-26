import { ApiClient } from '../core/api.js';

let categories;
export const CatalogService = {
    getBrands: (category, q) => ApiClient.get('/brands', {category, q}),
    suggest: (q, signal) => ApiClient.get('/recommendations/products', {q}, {signal}),
    getCategories(force = false) {
        if (force) categories = undefined;
        categories ??= ApiClient.get('/categories').catch(error => {
            categories = undefined;
            throw error;
        });
        return categories;
    },
    getProducts: (params, options) => ApiClient.get('/products', params, options),
    getProductDetail: slug => ApiClient.get('/products/' + encodeURIComponent(slug))
};
