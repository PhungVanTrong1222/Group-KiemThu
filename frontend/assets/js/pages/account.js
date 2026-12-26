import { ask, showLoadError } from '../core/ui.js';
import { AppAuth, canAccessAdmin } from '../core/auth.js';
import { Utils } from '../core/utils.js';
import { getOrderStatusBadge, paymentStatusLabel, paymentStatusClass } from '../utils/status.js';
import { AuthService } from '../services/authService.js';
import { OrderService } from '../services/orderService.js';
import { createDeliveryPoint } from './delivery-point.js';

document.addEventListener('DOMContentLoaded', async function () {
    const deliveryPoint = createDeliveryPoint();
    const elements = {
        loading: document.getElementById('account-loading'),
        content: document.getElementById('account-content'),
        avatarText: document.getElementById('user-avatar-text'),
        displayName: document.getElementById('user-display-name'),
        displayEmail: document.getElementById('user-display-email'),
        displayRole: document.getElementById('user-display-role'),
        btnLogout: document.getElementById('btn-logout'),
        ordersList: document.getElementById('orders-list'),
        ordersLoading: document.getElementById('orders-loading'),
        ordersEmpty: document.getElementById('orders-empty'),
        ordersPagination: document.getElementById('orders-pagination'),
        paginationUl: document.getElementById('pagination-ul'),
        statusFilter: document.getElementById('order-status-filters'),
        profileForm: document.getElementById('profile-form'),
        profFullname: document.getElementById('prof-fullname'),
        profEmail: document.getElementById('prof-email'),
        profPhone: document.getElementById('prof-phone'),
        profAddress: document.getElementById('prof-address'),
        btnSaveProfile: document.getElementById('btn-save-profile'),
        passwordForm: document.getElementById('password-form'),
        pwdCurrent: document.getElementById('pwd-current'),
        pwdNew: document.getElementById('pwd-new'),
        pwdConfirm: document.getElementById('pwd-confirm'),
        btnSavePassword: document.getElementById('btn-save-password')
    };

    let currentUser = null;
    const initial = new URLSearchParams(location.search);
    let currentFilterStatus = [...elements.statusFilter.options].find(option =>
        option.value === initial.get('status'))?.value || '';
    const initialPage = Number(initial.get('page'));
    let orderRequest = 0;

    /**
     * Khởi tạo trang Account
     */
    async function initAccount() {
        try {
            const { data: user } = await AuthService.me();

            if (!user || (!user.id && !user.email)) {
                throw new Error('Chưa đăng nhập');
            }

            currentUser = user;
            renderUserInfo(currentUser);

            elements.loading.classList.add('d-none');
            elements.content.classList.remove('d-none');

            // Xử lý hash URL để mở đúng tab nếu có
            const tab = location.hash.slice(1) || new URLSearchParams(location.search).get('tab');
            switchTab(tab);

        } catch (error) {
            if (error.status !== 401) {
                showLoadError(elements.loading, 'Không tải được thông tin tài khoản.', () => location.reload());
                return;
            }
            location.href = '/login?redirect=' + encodeURIComponent(location.pathname + location.search + location.hash);
        }
    }

    /**
     * Render thông tin người dùng vào sidebar và form
     */
    function renderUserInfo(user) {
        elements.displayName.textContent = user.fullname || 'Người dùng';
        elements.displayEmail.textContent = user.email || '';
        elements.avatarText.textContent = (user.fullname || 'U').charAt(0).toUpperCase();

        if (canAccessAdmin(user)) {
            elements.displayRole.textContent = 'Chủ cửa hàng';
            elements.displayRole.className = 'ts-status ts-status-active mt-2';
        } else {
            elements.displayRole.textContent = 'Khách hàng';
            elements.displayRole.className = 'ts-status mt-2';
        }

        // Form profile
        elements.profFullname.value = user.fullname || '';
        elements.profEmail.value = user.email || '';
        elements.profPhone.value = user.phone || '';
        elements.profAddress.value = user.address || '';
        deliveryPoint.restore(user);
    }

    /**
     * Chuyển tab giữa: orders, profile, password
     */
    function switchTab(tabName) {
        if (!document.getElementById(`pane-${tabName}`)) tabName = 'orders';
        document.querySelectorAll('.tab-nav-link').forEach(link => {
            if (link.getAttribute('data-tab') === tabName) {
                link.classList.add('active');
                link.setAttribute('aria-current', 'page');
            } else {
                link.classList.remove('active');
                link.removeAttribute('aria-current');
            }
        });

        document.querySelectorAll('.tab-pane-content').forEach(pane => {
            pane.classList.add('d-none');
        });

        const targetPane = document.getElementById(`pane-${tabName}`);
        if (targetPane) {
            targetPane.classList.remove('d-none');
        }
        if (tabName !== 'password') hidePasswords();
        if (tabName === 'orders' && currentUser && !orderRequest) {
            loadOrders(Number.isSafeInteger(initialPage) && initialPage > 0 ? initialPage : 1);
        }
    }

    window.addEventListener('hashchange', () => switchTab(location.hash.slice(1) || initial.get('tab')));

    /**
     * Tải danh sách đơn hàng của người dùng
     */
    async function loadOrders(page = 1) {
        const request = ++orderRequest;
        const url = new URL(location.href);
        if (currentFilterStatus) url.searchParams.set('status', currentFilterStatus);
        else url.searchParams.delete('status');
        if (page > 1) url.searchParams.set('page', page);
        else url.searchParams.delete('page');
        history.replaceState(null, '', url);
        elements.ordersLoading.classList.remove('d-none');
        elements.ordersEmpty.classList.add('d-none');
        elements.ordersList.innerHTML = '';
        elements.ordersPagination.classList.add('d-none');

        try {
            const res = await OrderService.getOrders({page, page_size: 5, status: currentFilterStatus});
            if (request !== orderRequest) return;
            const items = res.data || [];
            const meta = res?.meta || {};

            if (!items.length && page > 1) return loadOrders(Math.max(1, Math.min(page - 1, Number(meta.total_pages) || 1)));
            if (items.length === 0) {
                elements.ordersEmpty.querySelector('h6').textContent = currentFilterStatus
                    ? 'Không có đơn hàng ở trạng thái này' : 'Bạn chưa có đơn hàng';
                elements.ordersEmpty.querySelector('p').textContent = currentFilterStatus
                    ? 'Chọn Tất cả để xem những đơn khác.' : 'Các đơn đã đặt sẽ xuất hiện tại đây.';
                const action = elements.ordersEmpty.querySelector('a');
                action.textContent = currentFilterStatus ? 'Xem tất cả đơn hàng' : 'Xem sản phẩm';
                action.href = currentFilterStatus ? '/account#orders' : '/products';
                elements.ordersEmpty.classList.remove('d-none');
            } else {
                renderOrdersList(items, page);
                if (meta.total_pages > 1) {
                    renderPagination(meta.page, meta.total_pages);
                }
            }
        } catch (error) {
            if (request !== orderRequest) return;
            console.error('Lỗi tải danh sách đơn hàng:', error);
            if (error?.status === 401) {
                location.href = '/login?redirect=' + encodeURIComponent(location.pathname + location.search + location.hash);
                return;
            }
            showLoadError(elements.ordersList, 'Không tải được lịch sử đơn hàng.', () => loadOrders(page));
        } finally {
            if (request === orderRequest) elements.ordersLoading.classList.add('d-none');
        }
    }

    /**
     * Render danh sách card đơn hàng
     */
    function renderOrdersList(orders, page) {
        const list = new URLSearchParams();
        if (currentFilterStatus) list.set('status', currentFilterStatus);
        if (page > 1) list.set('page', page);
        const suffix = list.size ? '?' + list.toString() : '';
        orders.forEach(order => {
            const card = document.createElement('div');
            card.className = 'ts-card mb-3';

            const status = order.order_status;
            const payment = order.payment_status;
            const label = payment === 'Pending' && order.payment_method === 'COD'
                ? 'Trả khi nhận hàng' : paymentStatusLabel(payment);

            card.innerHTML = `
                <div class="ts-card-header py-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
                    <div>
                        <span class="fw-bold text-dark">#${Utils.escapeHtml(order.order_number)}</span>
                        <span class="text-muted small d-block d-sm-inline ms-sm-2 text-nowrap">${Utils.formatDate(order.created_at)}</span>
                    </div>
                    <div class="d-flex flex-wrap gap-2">
                        ${getOrderStatusBadge(status)}
                        <span class="${paymentStatusClass(payment)}">Thanh toán · ${Utils.escapeHtml(label)}</span>
                    </div>
                </div>
                <div class="ts-card-body p-3">
                    <div class="d-flex flex-wrap gap-2 justify-content-between align-items-center">
                        <div class="text-break">
                            <div class="text-muted small">Phương thức: <strong class="text-dark">${Utils.escapeHtml(order.payment_method || 'COD')}</strong></div>
                            <div class="text-muted small mt-1">Người nhận: ${Utils.escapeHtml(order.receiver_name || order.shipping_address?.fullname || '--')}</div>
                        </div>
                        <div class="text-end ms-auto">
                            <div class="text-muted small">Tổng tiền:</div>
                            <div class="fw-bold text-danger fs-5">${Utils.formatPrice(order.total_amount)}</div>
                        </div>
                    </div>
                </div>
                <div class="card-footer bg-white py-2 text-end border-top">
                    <a href="/orders/${encodeURIComponent(order.order_number)}${Utils.escapeHtml(suffix)}" class="btn btn-outline-primary btn-sm px-3 fw-medium rounded-pill">
                        Xem chi tiết <i class="fa-solid fa-chevron-right ms-1"></i>
                    </a>
                </div>
            `;

            elements.ordersList.appendChild(card);
        });
    }

    /**
     * Render phân trang
     */
    function renderPagination(currentPage, totalPages) {
        elements.paginationUl.innerHTML = '';
        elements.ordersPagination.classList.remove('d-none');

        function addPage(page, title, label) {
            const li = document.createElement('li');
            const active = page === currentPage;
            li.className = 'page-item' + (active ? ' active' : '');
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'page-link';
            button.textContent = title;
            button.setAttribute('aria-label', label);
            button.disabled = page < 1 || page > totalPages;
            if (active) button.setAttribute('aria-current', 'page');
            else button.onclick = () => {
                elements.statusFilter.focus({preventScroll: true});
                elements.statusFilter.closest('.ts-card-header').scrollIntoView({block: 'start'});
                loadOrders(page);
            };
            li.append(button);
            elements.paginationUl.append(li);
        }
        addPage(currentPage - 1, '«', 'Trang trước');
        const first = Math.max(1, Math.min(currentPage - 1, totalPages - 2));
        for (let page = first; page <= Math.min(first + 2, totalPages); page++) {
            addPage(page, page, 'Trang ' + page);
        }
        addPage(currentPage + 1, '»', 'Trang sau');
    }

    elements.profFullname.addEventListener('input', () => elements.profFullname.classList.remove('is-invalid'));
    elements.statusFilter.value = currentFilterStatus;
    elements.statusFilter.addEventListener('change', () => {
        currentFilterStatus = elements.statusFilter.value;
        loadOrders(1);
    });

    function setVisibility(button, visible) {
        const field = document.getElementById(button.getAttribute('aria-controls'));
        field.type = visible ? 'text' : 'password';
        button.setAttribute('aria-pressed', String(visible));
        button.querySelector('i').className = visible ? 'bi bi-eye-slash' : 'bi bi-eye';
    }

    function hidePasswords() {
        elements.passwordForm.querySelectorAll('.password-field button').forEach(button => setVisibility(button, false));
    }

    elements.passwordForm.querySelectorAll('.password-field button').forEach(button => {
        const field = document.getElementById(button.getAttribute('aria-controls'));
        button.setAttribute('aria-label', 'Hiện ' + field.labels[0].textContent.replace('*', '').trim().toLowerCase());
        button.onclick = () => setVisibility(button, field.type === 'password');
        field.oninput = () => field.classList.remove('is-invalid');
    });

    /**
     * Cập nhật thông tin cá nhân
     */
    elements.profileForm.addEventListener('submit', async function (e) {
        e.preventDefault();

        const fullname = elements.profFullname.value.trim();
        const phone = elements.profPhone.value.trim();
        const address = elements.profAddress.value.trim();

        if (!fullname) {
            elements.profFullname.classList.add('is-invalid');
            elements.profFullname.focus();
            return;
        }
        elements.profFullname.classList.remove('is-invalid');

        elements.btnSaveProfile.disabled = true;
        elements.btnSaveProfile.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span> Đang lưu...';

        try {
            const res = await AuthService.updateProfile({
                fullname,
                phone: phone || null,
                address: address || null,
                ...deliveryPoint.values()
            });
            const updatedData = res.data;

            Utils.showToast('Cập nhật thông tin cá nhân thành công!', 'success');
            const back = new URL(new URLSearchParams(location.search).get('return') || '/',location.origin);
            if (back.origin === location.origin && back.pathname === '/checkout') location.href = back.href;
            if (updatedData) {
                currentUser = { ...currentUser, ...updatedData };
                renderUserInfo(currentUser);
                AppAuth.updateDisplayName(currentUser.fullname);
            }
        } catch (error) {
            console.error('Lỗi cập nhật profile:', error);
            let errMsg = error?.message || error?.error?.message || 'Không thể cập nhật thông tin.';
            if (error?.details && typeof error.details === 'object') {
                const detailMsgs = Object.values(error.details).flat().join(' ');
                if (detailMsgs) errMsg = detailMsgs;
            }
            Utils.showToast(errMsg, 'error');
        } finally {
            elements.btnSaveProfile.disabled = false;
            elements.btnSaveProfile.textContent = 'Lưu thay đổi';
        }
    });

    /**
     * Cập nhật mật khẩu
     */
    elements.passwordForm.addEventListener('submit', async function (e) {
        e.preventDefault();

        elements.pwdCurrent.classList.remove('is-invalid');
        elements.pwdNew.classList.remove('is-invalid');
        elements.pwdConfirm.classList.remove('is-invalid');

        const currentPassword = elements.pwdCurrent.value;
        const newPassword = elements.pwdNew.value;
        const confirmPassword = elements.pwdConfirm.value;

        let isValid = true;
        if (!currentPassword) {
            elements.pwdCurrent.classList.add('is-invalid');
            isValid = false;
        }
        if (!newPassword || newPassword.length < 15) {
            elements.pwdNew.classList.add('is-invalid');
            isValid = false;
        }
        if (newPassword !== confirmPassword) {
            elements.pwdConfirm.classList.add('is-invalid');
            isValid = false;
        }

        if (!isValid) return elements.passwordForm.querySelector('.is-invalid').focus();

        elements.btnSavePassword.disabled = true;
        elements.btnSavePassword.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span> Đang xử lý...';

        try {
            await AuthService.changePassword({
                current_password: currentPassword,
                new_password: newPassword,
                new_password_confirmation: confirmPassword
            });

            Utils.showToast('Đổi mật khẩu thành công!', 'success');
            hidePasswords();
            elements.passwordForm.reset();
        } catch (error) {
            console.error('Lỗi đổi mật khẩu:', error);
            let errMsg = error?.message || error?.error?.message || 'Không thể đổi mật khẩu. Vui lòng kiểm tra lại mật khẩu hiện tại.';
            if (error?.details && typeof error.details === 'object') {
                const detailMsgs = Object.values(error.details).flat().join(' ');
                if (detailMsgs) errMsg = detailMsgs;
            }
            Utils.showToast(errMsg, 'error');
        } finally {
            elements.btnSavePassword.disabled = false;
            elements.btnSavePassword.textContent = 'Cập nhật mật khẩu';
        }
    });

    /**
     * Xử lý Đăng xuất
     */
    elements.btnLogout.addEventListener('click', async function () {
        if (!await ask({title: 'Đăng xuất', message: 'Bạn muốn kết thúc phiên đăng nhập này?', accept: 'Đăng xuất'})) {
            return;
        }

        await AppAuth.logout('/');
    });

    // Khởi chạy
    initAccount();
});
