import { addFilterReset, labelRows, tableError, showModal, hideModal } from './controls.js';
import { ask } from '../core/ui.js';
import { Utils } from '../core/utils.js';
import { AdminService } from '../services/adminService.js';

document.addEventListener('DOMContentLoaded', function () {
    let categoriesList = [];
    const tableBody = document.getElementById('categoryTableBody');
    const searchInput = document.getElementById('categorySearchInput');
    const statusFilter = document.getElementById('categoryStatusFilter');
    const btnReload = document.getElementById('btnReloadCategories');
    const btnOpenCreate = document.getElementById('btnOpenCreateModal');

    const categoryModal = document.getElementById('categoryModal');
    const categoryForm = document.getElementById('categoryForm');
    const categoryModalTitle = document.getElementById('categoryModalTitle');
    const categoryIdInput = document.getElementById('categoryId');
    const categoryNameInput = document.getElementById('categoryName');
    const categoryDescInput = document.getElementById('categoryDescription');
    const categoryStatusInput = document.getElementById('categoryStatus');
    const btnSaveCategory = document.getElementById('btnSaveCategory');

    const openModal = () => showModal(categoryModal);
    const closeModal = () => hideModal(categoryModal);

    document.getElementById('btnCloseCategoryModal')?.addEventListener('click', closeModal);
    document.getElementById('btnCancelCategoryModal')?.addEventListener('click', closeModal);

    let loading = false;
    async function loadCategories() {
        if (loading) return;
        loading = true;
        categoriesList = null;
        tableBody.innerHTML = '<tr><td colspan="6" class="text-center py-4 text-muted" role="status">Đang tải danh mục…</td></tr>';
        try {
            const res = await AdminService.categories();
            if (!res?.success || !Array.isArray(res.data)) throw new Error('Dữ liệu không hợp lệ');
            categoriesList = res.data;
            renderCategories();
        } catch (error) {
            tableError(tableBody, 'danh mục', loadCategories);
        } finally {
            loading = false;
        }
    }

    function renderCategories() {
        if (!tableBody || !categoriesList) return;

        const keyword = (searchInput?.value || '').trim().toLowerCase();
        const statusVal = statusFilter?.value || '';

        const filtered = categoriesList.filter(cat => {
            const matchName = (cat.name || '').toLowerCase().includes(keyword) || (cat.slug || '').toLowerCase().includes(keyword);
            const matchStatus = !statusVal || cat.status === statusVal;
            return matchName && matchStatus;
        });

        if (filtered.length === 0) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="6" class="text-center py-4 text-muted">
                        Không tìm thấy danh mục nào phù hợp.
                    </td>
                </tr>`;
            return;
        }

        tableBody.innerHTML = filtered.map(cat => {
            const isActive = cat.status === 'Active';
            const statusBadge = isActive
                ? '<span class="ts-status ts-status-success"><i class="fas fa-check-circle me-1"></i>Đang hiện</span>'
                : '<span class="ts-status"><i class="fas fa-eye-slash me-1"></i>Tạm ẩn</span>';

            const toggleBtnText = isActive ? 'Ẩn' : 'Hiện';
            const toggleBtnClass = isActive ? 'btn-outline-warning' : 'btn-outline-success';

            return `
                <tr>
                    <td><span class="text-muted fw-bold">#${Utils.escapeHtml(cat.id)}</span></td>
                    <td>
                        <strong class="text-dark fs-6">${Utils.escapeHtml(cat.name)}</strong>
                    </td>
                    <td class="text-muted small" style="max-width: 250px;">
                        ${Utils.escapeHtml(cat.description || 'Chưa có mô tả')}
                    </td>
                    <td class="text-center fw-bold">
                        ${cat.product_count == null ? '—' : `<a href="/admin/products?category_id=${encodeURIComponent(cat.id)}" title="Xem các mẫu, gồm cả mẫu ẩn">${Number(cat.product_count)}</a>`}
                    </td>
                    <td class="text-center">
                        ${statusBadge}
                    </td>
                    <td class="text-end">
                        <button class="btn btn-sm btn-outline-primary me-1 btn-edit-category" data-id="${cat.id}">
                            <i class="fas fa-edit me-1"></i> Sửa
                        </button>
                        <button class="btn btn-sm ${toggleBtnClass} btn-toggle-category" data-id="${cat.id}" data-current="${cat.status}">
                            ${toggleBtnText}
                        </button>
                    </td>
                </tr>
            `;
        }).join('');
        labelRows(tableBody);

        // Gán sự kiện cho các nút Sửa & Toggle
        tableBody.querySelectorAll('.btn-edit-category').forEach(btn => {
            btn.addEventListener('click', function () {
                const id = this.getAttribute('data-id');
                const cat = categoriesList.find(c => String(c.id) === String(id));
                if (cat) {
                    openEditModal(cat);
                }
            });
        });

        tableBody.querySelectorAll('.btn-toggle-category').forEach(btn => {
            btn.addEventListener('click', function () {
                const id = this.getAttribute('data-id');
                const currentStatus = this.getAttribute('data-current');
                const newStatus = currentStatus === 'Active' ? 'Inactive' : 'Active';
                toggleCategoryStatus(id, newStatus);
            });
        });
    }

    function openCreateModal() {
        document.getElementById('category-path').hidden = true;
        if (categoryModalTitle) categoryModalTitle.textContent = 'Thêm danh mục mới';
        if (categoryIdInput) categoryIdInput.value = '';
        if (categoryNameInput) categoryNameInput.value = '';
        if (categoryDescInput) categoryDescInput.value = '';
        if (categoryStatusInput) categoryStatusInput.value = 'Active';
        openModal();
    }

    function openEditModal(cat) {
        const path = document.getElementById('category-path');
        path.hidden = false;
        path.textContent = 'Đường dẫn danh mục · /products?category=' + cat.slug;
        if (categoryModalTitle) categoryModalTitle.textContent = 'Chỉnh sửa danh mục #' + cat.id;
        if (categoryIdInput) categoryIdInput.value = cat.id;
        if (categoryNameInput) categoryNameInput.value = cat.name || '';
        if (categoryDescInput) categoryDescInput.value = cat.description || '';
        if (categoryStatusInput) categoryStatusInput.value = cat.status || 'Active';
        openModal();
    }

    async function toggleCategoryStatus(id, newStatus) {
        const cat = categoriesList.find(c => String(c.id) === String(id));
        const actionText = newStatus === 'Active' ? 'hiển thị' : 'tạm ẩn';
        if (!await ask({
            title: newStatus === 'Active' ? 'Hiển thị danh mục?' : 'Tạm ẩn danh mục?',
            message: cat?.name || String(id), accept: newStatus === 'Active' ? 'Hiển thị' : 'Tạm ẩn',
            danger: newStatus !== 'Active'
        })) {
            return;
        }

        try {
            const res = await AdminService.updateCategory(id, {
                status: newStatus
            });
            if (res && res.success) {
                Utils.showToast(`Đã ${actionText} danh mục thành công`, 'success');
                loadCategories();
            } else {
                Utils.showToast(res?.error?.message || 'Không thể cập nhật trạng thái', 'error');
            }
        } catch (error) {
            Utils.showToast(error.message || 'Lỗi khi cập nhật trạng thái', 'error');
        }
    }

    if (categoryForm) {
        categoryForm.addEventListener('submit', async function (e) {
            e.preventDefault();

            const id = categoryIdInput?.value;
            const name = (categoryNameInput?.value || '').trim();
            const description = (categoryDescInput?.value || '').trim();
            const status = categoryStatusInput?.value || 'Active';

            if (!name) {
                Utils.showToast('Vui lòng nhập tên danh mục', 'warning');
                return;
            }

            const payload = {
                name: name,
                description: description || null,
                status: status
            };

            btnSaveCategory.disabled = true;
            btnSaveCategory.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Đang lưu...';

            try {
                let res;
                if (id) {
                    // Update
                    res = await AdminService.updateCategory(id, payload);
                } else {
                    // Create
                    res = await AdminService.createCategory(payload);
                }

                if (res && res.success) {
                    Utils.showToast(id ? 'Cập nhật danh mục thành công' : 'Tạo danh mục mới thành công', 'success');
                    closeModal();
                    loadCategories();
                } else {
                    Utils.showToast(res?.error?.message || 'Không thể lưu danh mục', 'error');
                }
            } catch (error) {
                Utils.showToast(error.message || 'Lỗi hệ thống khi lưu danh mục', 'error');
            } finally {
                btnSaveCategory.disabled = false;
                btnSaveCategory.innerHTML = '<i class="fas fa-save me-1"></i> Lưu thông tin';
            }
        });
    }

    addFilterReset(searchInput, [statusFilter], btnReload, renderCategories);
    searchInput?.addEventListener('input', renderCategories);
    statusFilter?.addEventListener('change', renderCategories);
    btnReload?.addEventListener('click', loadCategories);
    btnOpenCreate?.addEventListener('click', openCreateModal);

    loadCategories();
});
