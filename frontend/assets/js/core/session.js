// The rest of the application only deals with API requests, not session cookies.
let pending;

function token() {
    const cookie = document.cookie.split('; ').find(value => value.startsWith('XSRF-TOKEN='));
    return cookie ? decodeURIComponent(cookie.slice('XSRF-TOKEN='.length)) : '';
}

export async function csrfToken(refresh = false) {
    if (!refresh && token()) return token();
    pending ??= fetch('/sanctum/csrf-cookie', {
        credentials: 'same-origin',
        headers: {Accept: 'application/json'},
        cache: 'no-store'
    }).finally(() => { pending = null; });

    const response = await pending;
    if (!response.ok || !token()) {
        throw new Error('Không thể khởi tạo phiên. Vui lòng tải lại trang.');
    }
    return token();
}
