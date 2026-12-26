import { Utils } from '../core/utils.js';
import { AdminService } from '../services/adminService.js';
import { pagedList, bindFilters, showModal, hideModal } from './controls.js';
import { initVariants } from './product-variants.js';
import { initGroups, readOptions, hasCombination } from './variant-fields.js';
import { initImages } from './product-images.js';

document.addEventListener('DOMContentLoaded', function () {
    let currentPage = 1;

    // Elements
    const searchInput = document.getElementById('productSearchInput');
    const categoryFilter = document.getElementById('productCategoryFilter');
    const statusFilter = document.getElementById('productStatusFilter');
    const btnFilter = document.getElementById('btnFilterProducts');
    const tableBody = document.getElementById('productTableBody');
    const paginationContainer = document.getElementById('paginationProducts');

    // Create Modal Elements
    const modalCreateProduct = document.getElementById('modalCreateProduct');
    const btnOpenCreateModal = document.getElementById('btnOpenCreateProductModal');
    const formCreateProduct = document.getElementById('formCreateProduct');
    const createProductCategory = document.getElementById('createProductCategory');
    const createProductSpecsContainer = document.getElementById('createProductSpecsContainer');
    const btnAddSpecRow = document.getElementById('btnAddSpecRow');
    const createVariantsTableBody = document.getElementById('createVariantsTableBody');
    const btnAddVariantRow = document.getElementById('btnAddVariantRow');

    // Edit Modal Elements
    const modalEditProduct = document.getElementById('modalEditProduct');
    const editProductId = document.getElementById('editProductId');
    const editProductCategory = document.getElementById('editProductCategory');
    const editProductBrand = document.getElementById('editProductBrand');
    const editProductName = document.getElementById('editProductName');
    const editProductStatus = document.getElementById('editProductStatus');
    const editProductDesc = document.getElementById('editProductDesc');
    const editProductSpecsContainer = document.getElementById('editProductSpecsContainer');
    const btnEditAddSpecRow = document.getElementById('btnEditAddSpecRow');
    const formUpdateGeneral = document.getElementById('formUpdateGeneralProduct');

    const renderEditVariantsTab = initVariants(editProductId, refreshProduct);
    const renderEditImagesTab = initImages(editProductId, refreshProduct);

    async function refreshProduct() {
        await Promise.all([openProductDetailModal(editProductId.value, true), loadProducts(currentPage)]);
    }

    // 1. Tải Categories ban đầu
    async function loadCategories() {
        try {
            const res = await AdminService.categories();
            if (res && res.success && Array.isArray(res.data)) {
                const categoriesList = res.data;
                const optionsHtml = '<option value="">-- Chọn danh mục --</option>' +
                    categoriesList.map(c => `<option value="${c.id}">${Utils.escapeHtml(c.name)}</option>`).join('');

                if (categoryFilter) {
                    categoryFilter.innerHTML = '<option value="">Tất cả danh mục</option>' +
                        categoriesList.map(c => `<option value="${c.id}">${Utils.escapeHtml(c.name)}</option>`).join('');
                }
                if (createProductCategory) createProductCategory.innerHTML = optionsHtml;
                if (editProductCategory) editProductCategory.innerHTML = optionsHtml;
            }
        } catch (e) {
            Utils.showToast('Không tải được danh mục.', 'error');
        }
    }

    // 2. Tải danh sách sản phẩm phân trang
    const fetchList = pagedList({
        tableBody, paginationContainer, entity: 'sản phẩm', pageSize: 10,
        fields: {q: searchInput, category_id: categoryFilter, status: statusFilter},
        fetchData: params => AdminService.products(params),
        render: renderProductsTable, onPage: loadProducts
    });
    function loadProducts(page = 1) {
        currentPage = page;
        return fetchList(page);
    }

    function renderProductsTable(products) {
        if (!tableBody) return;

        if (products.length === 0) {
            tableBody.innerHTML = `
                <tr><td colspan="7" class="text-center py-4 text-muted">Không có sản phẩm nào phù hợp.</td></tr>`;
            return;
        }

        tableBody.innerHTML = products.map(p => {
            const imgSrc = p.primary_image || '/assets/images/placeholder.svg';
            const isActive = p.status === 'Active';
            const statusBadge = isActive
                ? '<span class="ts-status ts-status-success">Đang bán</span>'
                : '<span class="ts-status">Tạm ẩn</span>';
            const catName = p.category?.name || p.category_name || 'N/A';

            return `
                <tr>
                    <td class="text-center">
                        <img src="${Utils.escapeHtml(imgSrc)}" alt="${Utils.escapeHtml(p.name)}"
                             class="rounded border" loading="lazy" decoding="async" width="50" height="50" style="object-fit: cover;">
                    </td>
                    <td>
                        <div class="fw-bold text-dark fs-6">${Utils.escapeHtml(p.name)}</div>
                    </td>
                    <td>
                        <div><span class="badge text-bg-light border text-dark">${Utils.escapeHtml(catName)}</span></div>
                        <small class="text-muted fw-medium">${Utils.escapeHtml(p.brand || '—')}</small>
                    </td>
                    <td class="text-center fw-bold">
                        ${p.variant_count ?? 0}
                    </td>
                    <td class="text-center fw-bold">
                        ${p.total_stock ?? 0}
                    </td>
                    <td class="text-center">
                        ${statusBadge}
                    </td>
                    <td class="text-end">
                        <button class="btn btn-sm btn-outline-primary btn-edit-product" data-id="${p.id}">
                            <i class="fas fa-edit me-1"></i> Chi tiết
                        </button>
                    </td>
                </tr>
            `;
        }).join('');

        tableBody.querySelectorAll('.btn-edit-product').forEach(btn => {
            btn.addEventListener('click', function () {
                const id = this.getAttribute('data-id');
                openProductDetailModal(id);
            });
        });
    }

    // ==========================================
    // 3. XỬ LÝ TẠO SẢN PHẨM MỚI (Modal 1)
    // ==========================================
    function addSpecRow(container, key = '', val = '') {
        const row = document.createElement('div');
        row.className = 'row spec-row mb-2 align-items-center';
        row.innerHTML = `
            <div class="col-5">
                <input type="text" class="form-control form-control-sm spec-key" placeholder="Tên thông số (RAM, Bộ nhớ, Chip...)" value="${Utils.escapeHtml(key)}">
            </div>
            <div class="col-6">
                <input type="text" class="form-control form-control-sm spec-val" placeholder="Giá trị (8GB, 256GB...)" value="${Utils.escapeHtml(val)}">
            </div>
            <div class="col-1 text-end">
                <button type="button" class="btn btn-sm btn-outline-danger btn-remove-spec p-1" title="Xóa dòng">
                    <i class="fas fa-times"></i>
                </button>
            </div>
        `;
        row.querySelector('.btn-remove-spec').addEventListener('click', () => row.remove());
        container.appendChild(row);
    }

    const groups = initGroups(createVariantsTableBody);
    function addVariantRow(name = '', price = '', salePrice = '', options = []) {
        if (!createVariantsTableBody) return;
        const tr = document.createElement('tr');
        tr.className = 'variant-input-row';
        tr.innerHTML = `
            <td>
                <input type="text" class="form-control form-control-sm var-sku" aria-label="Mã SKU" required placeholder="SKU-...">
            </td>
            <td>
                <input type="text" class="form-control form-control-sm var-name" aria-label="Tên phiên bản" required placeholder="Tên phiên bản" value="${Utils.escapeHtml(name)}">
                <div class="var-options"></div>
            </td>
            <td>
                <input type="number" class="form-control form-control-sm var-price" aria-label="Giá niêm yết" required min="1" step="1" placeholder="0" value="${price}">
            </td>
            <td>
                <input type="number" class="form-control form-control-sm var-saleprice" aria-label="Giá khuyến mãi" min="1" step="1" placeholder="0" value="${salePrice}">
            </td>
            <td>
                <input type="number" class="form-control form-control-sm var-qty" aria-label="Tồn ban đầu" min="0" value="0">
            </td>
            <td class="text-center">
                <button type="button" class="btn btn-sm btn-outline-primary btn-copy-var mb-1">Sao chép</button>
                <button type="button" aria-label="Xóa phiên bản" class="btn btn-sm btn-outline-danger p-1 btn-del-var" title="Xóa">
                    <i class="fas fa-trash-alt"></i>
                </button>
            </td>
        `;
        groups.fill(tr.querySelector('.var-options'), options);
        tr.querySelector('.btn-copy-var').onclick = () => {
            const values = [...tr.querySelectorAll('.var-options input')].map(input => input.value);
            addVariantRow(tr.querySelector('.var-name').value, tr.querySelector('.var-price').value,
                tr.querySelector('.var-saleprice').value, values);
            createVariantsTableBody.lastElementChild.querySelector('.var-sku').focus();
        };
        tr.querySelector('.btn-del-var').addEventListener('click', function () {
            if (createVariantsTableBody.querySelectorAll('tr').length <= 1) {
                Utils.showToast('Sản phẩm cần có ít nhất 1 phiên bản!', 'warning');
                return;
            }
            tr.remove();
        });
        createVariantsTableBody.appendChild(tr);
    }

    btnOpenCreateModal?.addEventListener('click', function () {
        if (formCreateProduct) formCreateProduct.reset();
        if (createProductSpecsContainer) createProductSpecsContainer.innerHTML = '';
        if (createVariantsTableBody) createVariantsTableBody.innerHTML = '';
        addSpecRow(createProductSpecsContainer);
        groups.reset();
        addVariantRow('Mặc định');
        showModal(modalCreateProduct);
    });

    btnAddSpecRow?.addEventListener('click', () => addSpecRow(createProductSpecsContainer));
    btnAddVariantRow?.addEventListener('click', () => addVariantRow());

    // Submit Tạo Sản Phẩm Mới
    formCreateProduct?.addEventListener('submit', async function (e) {
        e.preventDefault();

        const categoryId = createProductCategory?.value;
        const name = (document.getElementById('createProductName')?.value || '').trim();
        const brand = (document.getElementById('createProductBrand')?.value || '').trim();
        const status = document.getElementById('createProductStatus')?.value || 'Active';
        const description = (document.getElementById('createProductDesc')?.value || '').trim();

        if (!categoryId || !name) {
            Utils.showToast('Vui lòng nhập danh mục và tên sản phẩm', 'warning');
            return;
        }

        // Thu thập specifications
        const specifications = {};
        createProductSpecsContainer.querySelectorAll('.spec-row').forEach(row => {
            const k = (row.querySelector('.spec-key')?.value || '').trim();
            const v = (row.querySelector('.spec-val')?.value || '').trim();
            if (k && v) specifications[k] = v;
        });

        // Thu thập variants
        const variants = [];
        const varRows = createVariantsTableBody.querySelectorAll('tr');
        if (varRows.length === 0) {
            Utils.showToast('Vui lòng thêm ít nhất 1 phiên bản sản phẩm', 'warning');
            return;
        }

        if (!groups.valid()) return Utils.showToast('Nhập tên nhóm khác nhau và có chữ.', 'warning');
        for (const row of varRows) {
            const sku = (row.querySelector('.var-sku')?.value || '').trim();
            const varName = (row.querySelector('.var-name')?.value || '').trim();
            const price = parseFloat(row.querySelector('.var-price')?.value);
            const salePriceVal = row.querySelector('.var-saleprice')?.value;
            const salePrice = salePriceVal !== '' ? parseFloat(salePriceVal) : null;
            const initialQuantity = parseInt(row.querySelector('.var-qty')?.value) || 0;

            if (!sku || !varName || isNaN(price)) {
                Utils.showToast('Vui lòng điền đầy đủ SKU, Tên phiên bản và Giá bán', 'warning');
                return;
            }

            const options = readOptions(row.querySelector('.var-options'));
            if (!options) return Utils.showToast('Nhập đủ giá trị thuộc tính của từng phiên bản.', 'warning');
            if (variants.some(v => v.sku.toLowerCase() === sku.toLowerCase())) {
                return Utils.showToast('Mỗi phiên bản cần một SKU riêng.', 'warning');
            }
            if (hasCombination(variants, options)) {
                return Utils.showToast(Object.keys(options).length ? 'Có hai phiên bản trùng thuộc tính.'
                    : 'Thêm nhóm thuộc tính để phân biệt các phiên bản.', 'warning');
            }
            variants.push({
                options,
                sku: sku,
                variant_name: varName,
                price: price,
                sale_price: salePrice,
                initial_quantity: initialQuantity
            });
        }

        const payload = {
            category_id: parseInt(categoryId),
            name: name,
            brand: brand || null,
            status: status,
            description: description || null,
            specifications: Object.keys(specifications).length > 0 ? specifications : null,
            variants: variants
        };

        const btnSubmit = document.getElementById('btnSubmitCreateProduct');
        btnSubmit.disabled = true;
        btnSubmit.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Đang tạo...';

        try {
            const res = await AdminService.createProduct(payload);
            if (res && res.success) {
                Utils.showToast('Tạo sản phẩm mới thành công!', 'success');
                if (res.data?.id) {
                    modalCreateProduct.addEventListener('hidden.bs.modal', () =>
                        openProductDetailModal(res.data.id, false, 'tabImagesLink'), {once: true});
                }
                hideModal(modalCreateProduct);
                loadProducts(1);
            } else {
                Utils.showToast(res?.error?.message || 'Không thể tạo sản phẩm', 'error');
            }
        } catch (error) {
            Utils.showToast(error.message || 'Lỗi khi tạo sản phẩm', 'error');
        } finally {
            btnSubmit.disabled = false;
            btnSubmit.innerHTML = '<i class="fas fa-save me-1"></i> Tạo và thêm ảnh';
        }
    });

    // ==========================================
    // 4. CHI TIẾT & CHỈNH SỬA SẢN PHẨM (Modal 2)
    // ==========================================
    async function openProductDetailModal(productId, refresh = false, tab = 'tabGeneralLink') {
        try {
            const res = await AdminService.product(productId);
            if (!res || !res.success) {
                Utils.showToast(res?.error?.message || 'Không thể lấy thông tin sản phẩm', 'error');
                return;
            }

            const p = res.data;

            document.getElementById('editProductModalTitle').innerHTML = `
                <i class="fas fa-box-open me-1"></i> Chi tiết Sản phẩm #${p.id} - ${Utils.escapeHtml(p.name)}
            `;

            // Tab 1: General Info
            if (editProductId) editProductId.value = p.id;
            if (editProductCategory) editProductCategory.value = p.category_id;
            if (editProductBrand) editProductBrand.value = p.brand || '';
            document.getElementById('edit-product-slug').textContent = p.slug ? 'Đường dẫn · ' + p.slug : '';
            if (editProductName) editProductName.value = p.name || '';
            if (editProductStatus) editProductStatus.value = p.status || 'Active';
            if (editProductDesc) editProductDesc.value = p.description || '';

            // Specs
            if (editProductSpecsContainer) {
                editProductSpecsContainer.innerHTML = '';
                const specs = p.specifications || {};
                const keys = Object.keys(specs);
                if (keys.length === 0) {
                    addSpecRow(editProductSpecsContainer, '', '');
                } else {
                    keys.forEach(k => addSpecRow(editProductSpecsContainer, k, specs[k]));
                }
            }

            // Tab 2: Variants
            renderEditVariantsTab(p.variants || [],p.images || []);

            // Tab 3: Images
            renderEditImagesTab(p.images || []);

            if (!refresh) {
                document.getElementById(tab)?.click();
                showModal(modalEditProduct);
            }
        } catch (error) {
            console.error(error);
            Utils.showToast('Lỗi khi tải chi tiết sản phẩm', 'error');
        }
    }

    btnEditAddSpecRow?.addEventListener('click', () => addSpecRow(editProductSpecsContainer));

    // Submit Tab 1: Cập nhật thông tin chung
    formUpdateGeneral?.addEventListener('submit', async function (e) {
        e.preventDefault();
        const id = editProductId?.value;
        if (!id) return;

        const specs = {};
        editProductSpecsContainer.querySelectorAll('.spec-row').forEach(row => {
            const k = (row.querySelector('.spec-key')?.value || '').trim();
            const v = (row.querySelector('.spec-val')?.value || '').trim();
            if (k && v) specs[k] = v;
        });

        const payload = {
            category_id: parseInt(editProductCategory?.value),
            name: (editProductName?.value || '').trim(),
            brand: (editProductBrand?.value || '').trim() || null,
            status: editProductStatus?.value || 'Active',
            description: (editProductDesc?.value || '').trim() || null,
            specifications: Object.keys(specs).length > 0 ? specs : null
        };

        const btnSubmit = document.getElementById('btnSubmitUpdateGeneral');
        btnSubmit.disabled = true;
        btnSubmit.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Đang lưu...';

        try {
            const res = await AdminService.updateProduct(id, payload);
            if (res && res.success) {
                Utils.showToast('Cập nhật thông tin sản phẩm thành công!', 'success');
                loadProducts(currentPage);
            } else {
                Utils.showToast(res?.error?.message || 'Lỗi khi cập nhật sản phẩm', 'error');
            }
        } catch (error) {
            Utils.showToast(error.message || 'Lỗi cập nhật', 'error');
        } finally {
            btnSubmit.disabled = false;
            btnSubmit.innerHTML = '<i class="fas fa-save me-1"></i> Lưu thông tin chung';
        }
    });

    // Gán sự kiện lọc
    bindFilters(searchInput, [categoryFilter, statusFilter], btnFilter, () => loadProducts(1));

    // Khởi động
    loadCategories().then(() => loadProducts(1));
});
