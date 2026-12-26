import { ask } from '../core/ui.js';
import { AppAuth } from '../core/auth.js';

document.addEventListener('DOMContentLoaded', function () {
    // Bắt sự kiện đăng xuất
    const logoutBtn = document.getElementById('adminLogoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', async function(e) {
            e.preventDefault();
            setSidebarOpen(false);
            if (await ask({title: 'Đăng xuất', message: 'Bạn muốn kết thúc phiên quản trị này?', accept: 'Đăng xuất'})) {
                await AppAuth.logout();
            }
        });
    }

    const sidebar = document.getElementById('adminSidebar');
    const toggle = document.getElementById('adminNavToggle');
    const overlay = document.getElementById('adminSidebarOverlay');
    const mobileQuery = window.matchMedia('(max-width: 991.98px)');

    if (!sidebar || !toggle || !overlay) {
        return;
    }

    const content = document.querySelector('.admin-content');
    const activePage = sidebar.querySelector('a.active');
    if (activePage) document.getElementById('admin-section').textContent = activePage.textContent.trim();
    sidebar.querySelector('.admin-close').onclick = () => setSidebarOpen(false);

    function setSidebarOpen(open) {
        const shouldOpen = Boolean(open) && mobileQuery.matches;

        sidebar.classList.toggle('is-open', shouldOpen);
        overlay.classList.toggle('is-visible', shouldOpen);
        document.body.classList.toggle('admin-nav-open', shouldOpen);
        toggle.setAttribute('aria-expanded', String(shouldOpen));
        toggle.setAttribute('aria-label', shouldOpen ? 'Đóng menu quản trị' : 'Mở menu quản trị');
        content.inert = shouldOpen;
        if (!shouldOpen && mobileQuery.matches && sidebar.contains(document.activeElement)) toggle.focus();
        sidebar.setAttribute('aria-hidden', String(mobileQuery.matches && !shouldOpen));
        sidebar.inert = mobileQuery.matches && !shouldOpen;
    }

    toggle.addEventListener('click', function () {
        setSidebarOpen(!sidebar.classList.contains('is-open'));
        if (sidebar.classList.contains('is-open')) (sidebar.querySelector('a.active') || sidebar.querySelector('a'))?.focus();
    });

    overlay.addEventListener('click', function () {
        setSidebarOpen(false);
    });

    sidebar.querySelectorAll('a').forEach(function (link) {
        link.addEventListener('click', function () {
            setSidebarOpen(false);
        });
    });

    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && sidebar.classList.contains('is-open')) {
            setSidebarOpen(false);
            toggle.focus();
        }
    });

    mobileQuery.addEventListener('change', function () {
        setSidebarOpen(false);
    });

    setSidebarOpen(false);
});

document.addEventListener('DOMContentLoaded', async function() {
    try {
        // Kiểm tra quyền Admin, redirect về /login nếu không đủ quyền
        if (!await AppAuth.requireAdmin()) return;
        const user = AppAuth.getUser();
        if (user) {
            const nameEl = document.getElementById('adminUserName');
            const roleEl = document.getElementById('adminUserRole');
            const avatarEl = document.getElementById('adminAvatarInitial');

            const displayName = user.fullname || user.full_name || user.email || 'Admin';
            if (nameEl) nameEl.textContent = displayName;
            if (roleEl) roleEl.textContent = 'Chủ cửa hàng';
            if (avatarEl) avatarEl.textContent = displayName.charAt(0).toUpperCase();
        }
    } catch (e) {
        console.error('Lỗi khởi tạo Admin:', e);
    }


});
