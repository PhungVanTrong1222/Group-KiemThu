import { Utils } from '../core/utils.js';
import { AppAuth } from '../core/auth.js';
import { AdminService } from '../services/adminService.js';
import { pagedList, bindFilters } from './controls.js';

document.addEventListener('DOMContentLoaded', function () {
    let currentPage = 1;
    let currentAdminId = null;

    const searchInput = document.getElementById('userSearchInput');
    const roleFilter = document.getElementById('userRoleFilter');
    const statusFilter = document.getElementById('userStatusFilter');
    const btnFilter = document.getElementById('btnFilterUsers');
    const btnReload = document.getElementById('btnReloadUsers');
    const tableBody = document.getElementById('usersTableBody');
    const paginationContainer = document.getElementById('paginationUsers');

    async function loadCurrentAdminInfo() {
        try {
            const user = await AppAuth.init();
            if (user) {
                currentAdminId = String(user.id);
            }
        } catch (e) {
            console.warn('Chưa lấy được ID tài khoản admin hiện tại:', e);
        }
    }

    function getUserRoleBadge(role) {
        if (role === 'admin' || role === 'Admin') {
            return '<span class="ts-status ts-status-active"><i class="fas fa-user-shield me-1"></i>Chủ cửa hàng</span>';
        }
        return '<span class="ts-status"><i class="fas fa-user me-1"></i>Khách hàng</span>';
    }

    function getUserStatusBadge(status) {
        if (status === 'Active') {
            return '<span class="ts-status ts-status-success"><i class="fas fa-check-circle me-1"></i>Hoạt động</span>';
        } else if (status === 'Suspended') {
            return '<span class="ts-status ts-status-error"><i class="fas fa-lock me-1"></i>Bị khóa</span>';
        }
        return `<span class="ts-status">${Utils.escapeHtml(status || 'N/A')}</span>`;
    }

    const fetchList = pagedList({
        tableBody, paginationContainer, entity: 'tài khoản', pageSize: 15,
        fields: {q: searchInput, role: roleFilter, status: statusFilter},
        fetchData: params => AdminService.users(params),
        render: renderUsersTable, onPage: loadUsers
    });
    function loadUsers(page = 1) {
        currentPage = page;
        return fetchList(page);
    }

    function renderUsersTable(users) {
        if (!tableBody) return;

        if (users.length === 0) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="8" class="text-center py-4 text-muted">
                        Không tìm thấy người dùng nào phù hợp.
                    </td>
                </tr>`;
            return;
        }

        tableBody.innerHTML = users.map(u => {
            const isCurrentAdmin = currentAdminId && String(u.id) === String(currentAdminId);
            const actionHtml = isCurrentAdmin || u.role !== 'customer'
                ? '<span aria-label="Không có thao tác">—</span>'
                : `<button class="btn btn-sm btn-outline-primary btn-view-user" data-id="${u.id}">Xem chi tiết</button>`;

            return `
                <tr>
                    <td><span class="text-muted fw-bold">#${Utils.escapeHtml(u.id)}</span></td>
                    <td>
                        <strong class="text-dark fs-6">${Utils.escapeHtml(u.fullname)}</strong>
                    </td>
                    <td>
                        <span class="text-dark fw-medium">${Utils.escapeHtml(u.email)}</span>
                    </td>
                    <td>
                        <span class="text-muted">${Utils.escapeHtml(u.phone || 'Chưa cập nhật')}</span>
                    </td>
                    <td class="text-center">
                        ${getUserRoleBadge(u.role_name || u.role)}
                    </td>
                    <td class="text-center">
                        ${getUserStatusBadge(u.status)}
                    </td>
                    <td class="text-muted small">
                        ${Utils.formatDate(u.created_at)}
                    </td>
                    <td class="text-end">
                        ${actionHtml}
                    </td>
                </tr>
            `;
        }).join('');

        tableBody.querySelectorAll('.btn-view-user').forEach(btn => {
            btn.onclick = () => openUser(users.find(user => String(user.id) === btn.dataset.id));
        });
    }

    function openUser(user) {
        if (!user || user.role !== 'customer') return;
        const dialog = document.getElementById('user-detail');
        const form = dialog.querySelector('form');
        const suspend = user.status === 'Active';
        const input = dialog.querySelector('textarea');
        const close = dialog.querySelector('[type=button]');
        const submit = dialog.querySelector('[type=submit]');
        const error = dialog.querySelector('[role=alert]');
        form.reset();
        error.textContent = '';
        document.getElementById('user-detail-name').textContent = user.fullname;
        document.getElementById('user-detail-status').textContent = user.email + ' · ' + (suspend ? 'Đang hoạt động' : 'Đã khóa');
        document.getElementById('user-history').textContent = (user.history || []).map(h =>
            [h.created_at + ' UTC', h.actor, h.to_status === 'Active' ? 'Mở khóa' : 'Khóa', h.reason]
                .filter(Boolean).join(' · ')).join('\n') || 'Chưa có thay đổi.';
        dialog.querySelector('label').textContent = suspend ? 'Lý do khóa tài khoản' : 'Lý do mở khóa (không bắt buộc)';
        input.required = suspend;
        submit.className = suspend ? 'btn btn-danger' : 'btn btn-success';
        submit.textContent = suspend ? 'Xác nhận khóa' : 'Xác nhận mở khóa';
        close.onclick = () => dialog.close();
        dialog.oncancel = event => { if (submit.disabled) event.preventDefault(); };
        form.onsubmit = async event => {
            event.preventDefault();
            if (submit.disabled) return;
            const reason = input.value.trim();
            if (suspend && !reason) {
                error.textContent = 'Vui lòng nhập lý do khóa.';
                return input.focus();
            }
            submit.disabled = close.disabled = input.disabled = true;
            try {
                const res = await AdminService.setUserStatus(user.id, {status: suspend ? 'Suspended' : 'Active', reason});
                if (!res?.success) throw new Error(res?.error?.message);
                dialog.close();
                Utils.showToast(suspend ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.', 'success');
                await loadUsers(currentPage);
            } catch (e) {
                error.textContent = e.message || 'Không thể cập nhật tài khoản.';
            } finally {
                submit.disabled = close.disabled = input.disabled = false;
            }
        };
        dialog.showModal();
    }

    bindFilters(searchInput, [roleFilter, statusFilter], btnFilter, () => loadUsers(1));
    btnReload?.addEventListener('click', () => loadUsers(currentPage));

    // Khởi tạo
    loadCurrentAdminInfo().then(() => {
        loadUsers(1);
    });
});
