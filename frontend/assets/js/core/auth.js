import { Utils } from './utils.js';
import { AuthService } from '../services/authService.js';
import { CartService } from '../services/cartService.js';
import { CatalogService } from '../services/catalogService.js';

let currentUser = null;
let initPromise = null;

export function canAccessAdmin(user) {
    return user?.permissions?.includes('admin.dashboard') === true;
}

export const AppAuth = {
    /**
     * Lấy user hiện tại đã cache trong session
     */
    getUser: function () {
        return currentUser;
    },

    /**
     * Kiểm tra user đã đăng nhập chưa
     */
    isAuthenticated: function () {
        return !!currentUser;
    },

    async logout(redirect = '/login') {
        try {
            await AuthService.logout();
        } catch (error) {
            // An expired session is already signed out.
            if (error.status !== 401) {
                Utils.showToast('Không thể đăng xuất. Vui lòng thử lại.', 'error');
                return;
            }
        }
        currentUser = null;
        location.replace(redirect);
    },

    updateDisplayName(name) {
        if (!currentUser || !name) return;
        currentUser.fullname = name;
        const menu = document.getElementById('headerUserArea');
        if (!menu?.querySelector('#btnUserMenu')) return;
        menu.querySelector('.user-name-text').textContent = name;
        menu.querySelector('.user-avatar-circle').textContent = name.charAt(0).toUpperCase();
        menu.querySelector('.user-dropdown-header > div').textContent = name;
        menu.querySelector('#btnUserMenu').setAttribute('aria-label', 'Tài khoản của ' + name);
    },

    isAdmin() {
        return canAccessAdmin(currentUser);
    },

    /**
     * Khởi tạo Auth: tải thông tin me(), cập nhật UI Header & Cart Badge
     */
    init: function () {
        if (initPromise) {
            return initPromise;
        }

        initPromise = (async () => {
            this.initCategoryMenu();

            // Không để phản hồi giỏ hàng ban đầu ghi đè thay đổi mới hơn.
            window.addEventListener('cart:updated', (e) => {
                this.cartRevision++;
                const cart = e.detail;
                const qty = cart?.data?.total_quantity ?? cart?.total_quantity ?? 0;
                this.updateCartBadge(qty);
            });

            // Các trang cần quyền truy cập chỉ chờ thông tin đăng nhập.
            const identity = AuthService.me();
            if (document.getElementById('headerCartBadge')) this.refreshCartBadge();
            this.renderCategoryNav();
            try {
                currentUser = (await identity).data;
            } catch {
                currentUser = null;
            }
            this.renderHeaderUser();
            return currentUser;
        })();

        return initPromise;
    },

    /**
     * Cập nhật giao diện khu vực người dùng trên Header (#headerUserArea)
     */
    renderHeaderUser: function () {
        const userArea = document.getElementById('headerUserArea');
        if (!userArea) return;

        if (this.isAuthenticated()) {
            const rawName = currentUser.fullname || currentUser.full_name || currentUser.email || 'Tài khoản';
            const name = Utils.escapeHtml(rawName);
            const initial = Utils.escapeHtml(rawName.charAt(0).toUpperCase());
            const isAdmin = this.isAdmin();

            userArea.innerHTML = `
                <div class="user-menu-dropdown position-relative d-inline-block">
                    <button type="button" id="btnUserMenu" class="header-user-pill" aria-expanded="false" aria-controls="userDropdownContent" aria-label="Tài khoản của ${name}">
                        <span class="user-avatar-circle">${initial}</span>
                        <span class="user-name-text">${name}</span>
                        <i class="fa-solid fa-chevron-down caret-icon"></i>
                    </button>
                    <div id="userDropdownContent" class="user-dropdown-menu">
                        <div class="user-dropdown-header">
                            <div class="fw-semibold text-truncate">${name}</div>
                            <div class="text-muted small text-truncate">${Utils.escapeHtml(currentUser.email || '')}</div>
                        </div>
                        <a href="/account#profile" class="dropdown-item-link">
                            <i class="fa-solid fa-id-card"></i> Tài khoản của tôi
                        </a>
                        <a href="/account?tab=orders" class="dropdown-item-link">
                            <i class="fa-solid fa-box-archive"></i> Đơn hàng của tôi
                        </a>
                        <a href="/favorites" class="dropdown-item-link">
                            <i class="fa-regular fa-heart"></i> Sản phẩm yêu thích
                        </a>
                        ${isAdmin ? `
                        <a href="/admin" class="dropdown-item-link admin-entry-link">
                            <i class="fa-solid fa-gauge-high"></i> Trang quản trị
                        </a>
                        ` : ''}
                        <div class="dropdown-divider-line"></div>
                        <button type="button" id="btnLogout" class="dropdown-item-link text-danger border-0 bg-transparent w-100 text-start">
                            <i class="fa-solid fa-arrow-right-from-bracket"></i> Đăng xuất
                        </button>
                    </div>
                </div>
            `;

            const btn = document.getElementById('btnUserMenu');
            const dropdown = document.getElementById('userDropdownContent');
            if (btn && dropdown) {
                btn.addEventListener('click', () => {
                    btn.setAttribute('aria-expanded', String(dropdown.classList.toggle('show')));
                });

                const hideDropdown = () => {
                    dropdown.classList.remove('show');
                    btn.setAttribute('aria-expanded', 'false');
                };
                document.addEventListener('click', event => {
                    if (!btn.contains(event.target)) hideDropdown();
                });
                userArea.addEventListener('focusout', event => {
                    if (!userArea.contains(event.relatedTarget)) hideDropdown();
                });
                userArea.addEventListener('keydown', event => {
                    if (event.key !== 'Escape') return;
                    hideDropdown();
                    btn.focus();
                });
            }

            document.getElementById('btnLogout')?.addEventListener('click', () => this.logout());
        } else {
            userArea.innerHTML = `
                <div class="header-auth-actions">
                    <a href="/login" class="header-auth-btn header-login-btn" aria-label="Đăng nhập">
                        <i class="fa-regular fa-user" aria-hidden="true"></i>
                        <span>Đăng nhập</span>
                    </a>
                    <a href="/register" class="header-auth-btn header-register-btn">Đăng ký</a>
                </div>
            `;
        }
    },

    /**
     * Cập nhật số lượng hiển thị trên Badge giỏ hàng (#headerCartBadge)
     */
    updateCartBadge: function (count) {
        const badge = document.getElementById('headerCartBadge');
        if (!badge) return;

        const qty = parseInt(count, 10) || 0;
        badge.closest('a').setAttribute('aria-label', qty > 0 ? 'Giỏ hàng, ' + qty + ' sản phẩm' : 'Giỏ hàng');
        if (qty > 0) {
            badge.textContent = qty > 99 ? '99+' : qty;
            badge.style.display = 'inline-flex';
        } else {
            badge.textContent = '0';
            badge.style.display = 'none';
        }
    },

    /**
     * Lấy giỏ hàng và làm mới Badge
     */
    cartRevision: 0,
    refreshCartBadge: async function () {
        const revision = ++this.cartRevision;
        try {
            const cart = await CartService.getCart();
            if (revision !== this.cartRevision) return;
            const qty = cart?.data?.total_quantity ?? cart?.total_quantity ?? 0;
            this.updateCartBadge(qty);
        } catch (e) {
            if (revision === this.cartRevision) this.updateCartBadge(0);
        }
    },

    /**
     * Khởi tạo bảng Danh mục ở header. Menu chỉ mở khi người dùng bấm,
     * giúp header gọn trên mọi kích thước màn hình.
     */
    initCategoryMenu: function () {
        const toggle = document.getElementById('headerCategoryToggle');
        const panel = document.getElementById('headerCategoryPanel');
        if (!toggle || !panel) return;

        const closeMenu = () => {
            panel.hidden = true;
            toggle.setAttribute('aria-expanded', 'false');
        };

        toggle.addEventListener('click', event => {
            const willOpen = panel.hidden;
            panel.hidden = !willOpen;
            toggle.setAttribute('aria-expanded', String(willOpen));
            if (willOpen && !event.detail) panel.querySelector('a')?.focus();
        });

        document.addEventListener('focusin', event => {
            if (!panel.hidden && !panel.contains(event.target) && !toggle.contains(event.target)) closeMenu();
        });
        panel.addEventListener('click', (event) => {
            if (event.target.closest('a')) closeMenu();
        });

        document.addEventListener('click', (event) => {
            if (!panel.hidden && !panel.contains(event.target) && !toggle.contains(event.target)) {
                closeMenu();
            }
        });

        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && !panel.hidden) {
                closeMenu();
                toggle.focus();
            }
        });
    },

    /**
     * Nạp danh mục động vào bảng Danh mục ở header (#headerCategoryMenu).
     */
    renderCategoryNav: async function () {
        const menu = document.getElementById('headerCategoryMenu');
        if (!menu) return;

        try {
            const res = await CatalogService.getCategories();
            const categories = Array.isArray(res) ? res : (res?.data || []);

            const iconsBySlug = {
                'dien-thoai': 'phone',
                'laptop': 'laptop',
                'may-tinh-bang': 'tablet',
                'phu-kien': 'usb-plug',
                'dong-ho-thong-minh': 'smartwatch',
                'am-thanh': 'headphones',
                'man-hinh': 'display'
            };
            if (!Array.isArray(categories)) return;
            const items = document.createDocumentFragment();
            for (const cat of categories) {
                const link = document.createElement('a');
                link.className = 'category-menu-link';
                link.href = '/products?category=' + encodeURIComponent(cat.slug);
                const icon = document.createElement('i');
                icon.className = 'bi bi-' + (iconsBySlug[cat.slug] || 'box');
                icon.setAttribute('aria-hidden', 'true');
                link.append(icon, cat.name);
                items.append(link);
            }
            menu.append(items);
        } catch (err) {
            console.warn('Không thể nạp danh mục header:', err);
        }
    },

    /**
     * Yêu cầu người dùng phải đăng nhập trước khi xem trang
     * @param {string} redirectUrl Trang chuyển hướng khi chưa login
     */
    requireAuth: async function (redirectUrl = '/login') {
        await this.init();
        if (!this.isAuthenticated()) {
            const current = encodeURIComponent(window.location.pathname + window.location.search + window.location.hash);
            window.location.href = `${redirectUrl}?redirect=${current}`;
            return false;
        }
        return true;
    },

    /**
     * Yêu cầu quyền quản trị viên (Admin)
     * @param {string} redirectUrl Trang chuyển hướng khi không có quyền
     */
    requireAdmin: async function (redirectUrl = '/') {
        await this.init();
        if (!this.isAuthenticated()) {
            const current = encodeURIComponent(window.location.pathname + window.location.search + window.location.hash);
            window.location.href = `/login?redirect=${current}`;
            return false;
        }
        if (!this.isAdmin()) {
            Utils.showToast('Bạn không có quyền truy cập khu vực Quản trị', 'error');
            setTimeout(() => {
                window.location.href = redirectUrl;
            }, 1000);
            return false;
        }
        return true;
    }
};
