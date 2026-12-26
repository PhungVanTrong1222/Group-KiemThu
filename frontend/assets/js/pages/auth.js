import { ask } from '../core/ui.js';
import { canAccessAdmin } from '../core/auth.js';
import { AuthService } from '../services/authService.js';

document.addEventListener('DOMContentLoaded', function () {
    const urlParams = new URLSearchParams(location.search);
    const token = location.hash.slice(1);
    const returnKey = 'techshop:resume-shopping';
    let redirectUrl = urlParams.get('redirect');
    const shoppingPath = /^\/(checkout|cart|favorites|products)(\/|\?|$)/;
    if (!redirectUrl && token && location.pathname === '/register') {
        try {
            const saved = JSON.parse(localStorage.getItem(returnKey) || 'null');
            if (saved?.expires > Date.now() && shoppingPath.test(saved.path)) redirectUrl = saved.path;
        } catch { /* Storage may be disabled. */ }
    }
    // Nginx chuyển trang quản trị và các tham số lọc thành những tham số riêng.
    if (redirectUrl?.startsWith('/admin/')) {
        const page = new URL(redirectUrl, location.origin);
        for (const key of ['status', 'payment_method', 'category_id', 'stock', 'role', 'method', 'q']) {
            if (urlParams.has(key)) page.searchParams.set(key, urlParams.get(key));
        }
        redirectUrl = page.pathname + page.search;
    }
    const nextLogin = redirectUrl ? '/login?redirect=' + encodeURIComponent(redirectUrl) : '/login';
    if (redirectUrl) {
        for (const link of document.querySelectorAll('a[href^="/register"],a[href="/login"]')) {
            const url = new URL(link.href);
            url.searchParams.set('redirect', redirectUrl);
            link.href = url.href;
        }
        const hint = document.getElementById('login-context');
        if (hint) {
            if (redirectUrl.startsWith('/checkout')) hint.textContent = 'Đăng nhập để tiếp tục đặt hàng.';
            else if (redirectUrl.startsWith('/favorites')) hint.textContent = 'Đăng nhập để xem sản phẩm yêu thích.';
            else if (redirectUrl.startsWith('/orders/')) hint.textContent = 'Đăng nhập để xem chi tiết đơn hàng.';
            else if (redirectUrl.startsWith('/account')) hint.textContent = 'Đăng nhập để xem tài khoản của bạn.';
        }
    }

    const notice = document.getElementById('auth-alert');
    const fieldMessage = (input, text = '') => {
        document.getElementById(input.id + '-error').textContent = text;
        input.setAttribute('aria-invalid', String(Boolean(text)));
    };

    function validate(form) {
        let firstError;
        for (const input of form.querySelectorAll('input:enabled')) {
            let error = '';
            if (input.name === 'email' && !input.value.trim()) error = 'Vui lòng nhập email.';
            else if (input.name === 'email' && !input.validity.valid) error = 'Địa chỉ email không hợp lệ.';
            else if (input.name === 'fullname' && !input.value.trim()) error = 'Vui lòng nhập họ và tên.';
            else if (input.name === 'password' && !input.value) error = 'Vui lòng nhập mật khẩu.';
            else if (input.name === 'password' && input.value.length < input.minLength) error = 'Mật khẩu cần ít nhất 15 ký tự.';
            else if (input.name === 'password_confirmation' && input.value !== form.elements.password.value) error = 'Mật khẩu nhập lại chưa khớp.';
            else if (!input.validity.valid) error = input.validationMessage;
            fieldMessage(input, error);
            if (error) firstError ||= input;
        }
        firstError?.focus();
        return !firstError;
    }

    document.querySelectorAll('#login-form input, #register-form input').forEach(input => {
        input.addEventListener('input', () => {
            fieldMessage(input);
            if (!notice.classList.contains('success')) notice.textContent = '';
            if (input.name === 'password' && input.form.elements.password_confirmation) {
                fieldMessage(input.form.elements.password_confirmation);
            }
        });
    });

    document.querySelectorAll('.btn-toggle-pwd').forEach(btn => {
        const input = document.getElementById(btn.getAttribute('aria-controls'));
        btn.addEventListener('click', () => {
            const visible = input.type === 'password';
            input.type = visible ? 'text' : 'password';
            btn.setAttribute('aria-pressed', String(visible));
            btn.querySelector('i').className = visible ? 'bi bi-eye-slash' : 'bi bi-eye';
        });
    });

    // 1. Xử lý Form Đăng nhập
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
        const btnSubmit = document.getElementById('btn-login-submit');
        const loginLabel = btnSubmit.innerHTML;
        loginForm.addEventListener('submit', async function (e) {
            e.preventDefault();
            if (btnSubmit.disabled) return;
            notice.textContent = '';
            if (!validate(loginForm)) return;
            const email = loginForm.elements.email.value.trim();
            const password = loginForm.elements.password.value;
            btnSubmit.disabled = true;
            btnSubmit.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span> Đang đăng nhập...';

            try {
                const { data: user } = await AuthService.login(email, password);

                if (user.cart_adjustments?.length) {
                    await ask({
                        title: 'Đã điều chỉnh số lượng trong giỏ',
                        message: 'Số lượng sau khi gộp giỏ đã được điều chỉnh theo tồn kho và giới hạn mỗi phiên bản.\n' +
                            user.cart_adjustments.map(line => line.sku + ' · ' + line.quantity).join('\n'),
                        accept: 'Tiếp tục', notice: true
                    });
                }
                try { localStorage.removeItem(returnKey); } catch { /* optional */ }
                let target;
                try { target = new URL(redirectUrl || '/', location.origin); }
                catch { target = new URL('/', location.origin); }
                const adminPage = target.pathname === '/admin' || target.pathname.startsWith('/admin/');
                if (canAccessAdmin(user)) location.href = adminPage && target.origin === location.origin ? target.href : '/admin';
                else location.href = !adminPage && target.origin === location.origin ? target.href : '/';
            } catch (error) {
                console.error('Lỗi đăng nhập:', error);
                const msg = error?.message || error?.error?.message || 'Email hoặc mật khẩu không chính xác.';
                notice.textContent = msg;
                btnSubmit.disabled = false;
                btnSubmit.innerHTML = loginLabel;
            }
        });
    }

    const form = document.getElementById('register-form');
    if (!form) return;
    const purpose = urlParams.get('mode') === 'reset' ? 'reset' : 'register';
    const reset = purpose === 'reset';
    if (reset) {
        const title = token ? 'Đặt lại mật khẩu' : 'Quên mật khẩu?';
        document.title = title + ' - TechShop';
        document.getElementById('register-title').textContent = title;
        document.getElementById('auth-switch-label').hidden = true;
        document.querySelector('.auth-switch a').textContent = 'Quay lại đăng nhập';
        document.getElementById('reg-password-label').textContent = 'Mật khẩu mới';
    }
    if (token) {
        document.getElementById('register-hint').textContent = reset
            ? 'Nhập email đã xác minh và mật khẩu mới.'
            : 'Dùng email đã xác minh để hoàn tất đăng ký.';
        form.elements.email.autocomplete = 'username';
    } else if (reset) {
        document.getElementById('register-hint').textContent = 'Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu.';
    }
    if (token) history.replaceState(null, '', location.pathname + location.search);
    const button = document.getElementById('btn-register-submit');
    for (const name of ['fullname','phone','password','password_confirmation']) {
        const field = form.elements[name];
        field.disabled = !token || (reset && ['fullname','phone'].includes(name));
        field.closest('.auth-field').hidden = field.disabled;
    }
    const submitLabel = token
        ? (reset ? 'Đặt lại mật khẩu' : 'Tạo tài khoản')
        : (reset ? 'Gửi liên kết đặt lại mật khẩu' : 'Gửi liên kết xác minh');
    button.textContent = submitLabel;

    function startResendTimer() {
        const until = Date.now() + 60000;
        const tick = () => {
            const remaining = Math.ceil((until - Date.now()) / 1000);
            if (remaining > 0) {
                button.textContent = 'Gửi lại sau ' + remaining + ' giây';
                setTimeout(tick, 1000);
            } else {
                button.disabled = false;
                button.textContent = 'Gửi lại liên kết';
            }
        };
        tick();
    }
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (button.disabled) return;
        notice.textContent = '';
        notice.classList.remove('success');
        if (!validate(form)) return;
        button.disabled = true;
        button.textContent = token ? 'Đang xử lý…' : 'Đang gửi…';
        try {
            const data = Object.fromEntries(new FormData(form));
            if (!token) {
                await AuthService.sendLink({email: data.email, purpose});
                try {
                    if (shoppingPath.test(redirectUrl)) {
                        localStorage.setItem(returnKey, JSON.stringify({path: redirectUrl, expires: Date.now() + 1800000}));
                    } else localStorage.removeItem(returnKey);
                } catch { /* Same-tab navigation still keeps the query. */ }
                notice.classList.add('success');
                notice.textContent = 'Kiểm tra hộp thư của ' + data.email + '. Liên kết có hiệu lực trong 30 phút.';
                startResendTimer();
                return;
            }
            if (purpose === 'reset') await AuthService.resetPassword({...data, token});
            else await AuthService.register({...data, token});
            try { localStorage.removeItem(returnKey); } catch { /* Trình duyệt chặn lưu trữ. */ }
            notice.classList.add('success');
            notice.textContent = reset ? 'Đã đổi mật khẩu. Vui lòng đăng nhập.' : 'Đã tạo tài khoản. Vui lòng đăng nhập.';
            setTimeout(() => location.href = nextLogin, 900);
        } catch (error) {
            let firstError;
            const otherErrors = [];
            for (const [key, messages] of Object.entries(error.details || {})) {
                const text = [messages].flat().join(' ');
                const input = form.elements.namedItem(key);
                if (input instanceof HTMLInputElement && !input.disabled) {
                    fieldMessage(input, text);
                    firstError ||= input;
                } else otherErrors.push(text);
            }
            notice.textContent = otherErrors.join(' ') || (firstError ? '' : error.message || 'Vui lòng thử lại.');
            firstError?.focus();
            button.textContent = submitLabel;
            button.disabled = false;
        }
    });
});
