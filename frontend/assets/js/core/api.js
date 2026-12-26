import { API_BASE } from '../config/shop.js';
import { csrfToken } from './session.js';

export function createRequestKey() {
    return Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
}

async function request(method, path, body, options = {}) {
    const {requestKey, headers: extra, ...config} = options;
    const headers = new Headers(extra);
    headers.set('Accept', 'application/json');
    if (requestKey) headers.set('Idempotency-Key', requestKey);

    if (body != null && !(body instanceof FormData)) {
        headers.set('Content-Type', 'application/json');
        body = JSON.stringify(body);
    }
    const send = async refresh => {
        if (method !== 'GET') headers.set('X-XSRF-TOKEN', await csrfToken(refresh));
        return fetch(API_BASE + path, {...config, method, credentials: 'same-origin', headers, body});
    };

    let response;
    try {
        response = await send(false);
        if (response.status === 419 && method !== 'GET') response = await send(true);
    } catch (error) {
        if (error.name === 'AbortError') throw error;
        throw {code: 'NETWORK_ERROR', status: 0, message: 'Không thể kết nối. Vui lòng kiểm tra đường truyền.'};
    }
    if (response.status === 204) return {success: true, data: null, meta: {}};
    const json = await response.json().catch(() => null);
    if (response.ok && json?.success === true) return json;
    const fallback = response.status === 413 ? 'Tệp tải lên quá lớn.' : 'Không thể xử lý yêu cầu. Vui lòng thử lại.';
    throw {
        status: response.status,
        code: json?.error?.code ?? (response.ok ? 'INVALID_RESPONSE' : 'HTTP_' + response.status),
        message: json?.error?.message || fallback,
        details: json?.error?.details ?? []
    };
}

export const ApiClient = {
    get(path, params = {}, options) {
        const search = new URLSearchParams();
        const entries = params instanceof URLSearchParams ? params : Object.entries(params ?? {});
        for (const [key, value] of entries) {
            if (value != null && value !== '') search.append(key, value);
        }
        if (search.size) path += (path.includes('?') ? '&' : '?') + search.toString();
        return request('GET', path, undefined, options);
    },
    post: (path, body = {}, options) => request('POST', path, body, options),
    patch: (path, body = {}, options) => request('PATCH', path, body, options),
    delete: (path, body, options) => request('DELETE', path, body, options),
    upload: (path, file, options) => request('POST', path, file, options)
};
