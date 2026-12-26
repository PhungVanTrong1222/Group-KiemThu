import { Utils } from '../core/utils.js';
import { AdminService } from '../services/adminService.js';
import { createRequestKey } from '../core/api.js';
import { stockBadge, pagedList, bindFilters, showModal, hideModal } from './controls.js';

document.addEventListener('DOMContentLoaded', function () {
    let currentPage = 1;
    let currentSelectedVariant = null;

    const searchInput = document.getElementById('invSearchInput');
    const stockFilter = document.getElementById('invStockFilter');
    const btnFilter = document.getElementById('btnFilterInventory');
    const btnReload = document.getElementById('btnReloadInventory');
    const tableBody = document.getElementById('inventoryTableBody');
    const paginationContainer = document.getElementById('paginationInventory');

    const modalAdjust = document.getElementById('modalAdjustInventory');
    const formAdjust = document.getElementById('formAdjustInventory');
    const adjustVariantId = document.getElementById('adjustVariantId');
    const adjustProductName = document.getElementById('adjustProductName');
    const adjustVariantName = document.getElementById('adjustVariantName');
    const adjustSku = document.getElementById('adjustSku');
    const adjustCurrentQty = document.getElementById('adjustCurrentQty');
    const adjustAmount = document.getElementById('adjustAmount');
    const adjustExpectedQty = document.getElementById('adjustExpectedQty');
    const adjustReason = document.getElementById('adjustReason');
    const btnSubmitAdjust = document.getElementById('btnSubmitAdjust');


    // Giữ nguyên mã yêu cầu khi thử lại cùng thao tác sau khi mất kết nối.
    const pendingStock = new Map();
    function clearRequest(key) {
        pendingStock.delete(key);
        try {
            sessionStorage.removeItem(key);
        } catch {
            // Một số trình duyệt chỉ cho phép lưu trong bộ nhớ.
        }
    }

    async function submitStock(operation, variantId, data, send) {
        const key = 'techshop:inventory:' + JSON.stringify([operation, variantId, data]);
        let requestKey = pendingStock.get(key);
        try {
            requestKey ||= sessionStorage.getItem(key) || createRequestKey();
            sessionStorage.setItem(key, requestKey);
        } catch {
            requestKey ||= createRequestKey();
        }
        pendingStock.set(key, requestKey);
        try {
            const response = await send({ requestKey });
            clearRequest(key);
            return response;
        } catch (error) {
            if (error.status >= 400 && error.status < 500 && error.status !== 408) clearRequest(key);
            throw error;
        }
    }

    document.getElementById('btnCloseAdjustModal')?.addEventListener('click', () => hideModal(modalAdjust));
    document.getElementById('btnCancelAdjustModal')?.addEventListener('click', () => hideModal(modalAdjust));

    const fetchList = pagedList({
        tableBody, paginationContainer, entity: 'phiên bản', pageSize: 15,
        fields: {q: searchInput, stock: stockFilter},
        fetchData: params => AdminService.inventory(params),
        render: renderInventoryTable, onPage: loadInventory
    });
    function loadInventory(page = 1) {
        currentPage = page;
        return fetchList(page);
    }

    function renderInventoryTable(items) {
        if (!tableBody) return;

        if (items.length === 0) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="7" class="text-center py-4 text-muted">
                        Không tìm thấy phiên bản nào phù hợp với bộ lọc.
                    </td>
                </tr>`;
            return;
        }

        tableBody.innerHTML = items.map(item => {
            return `
                <tr>
                    <td>
                        <code class="text-dark fw-bold">${Utils.escapeHtml(item.sku)}</code>
                    </td>
                    <td>
                        <strong class="text-dark fs-6">${Utils.escapeHtml(item.product_name)}</strong>
                    </td>
                    <td>
                        <span class="text-muted fw-medium">${Utils.escapeHtml(item.variant_name || 'Mặc định')}</span>
                    </td>
                    <td class="text-end fw-bold text-dark">
                        ${item.sale_price ? `<span class="text-danger">${Utils.formatPrice(item.sale_price)}</span> <br><small class="text-muted text-decoration-line-through">${Utils.formatPrice(item.price)}</small>` : Utils.formatPrice(item.price)}
                    </td>
                    <td class="text-center">
                        ${stockBadge(item)}
                    </td>
                    <td class="text-muted small">
                        ${Utils.formatDate(item.updated_at)}
                    </td>
                    <td class="text-end">
                        <button class="btn btn-sm btn-outline-primary" data-receive="${item.variant_id}">Nhập thêm</button>
                        <button class="btn btn-sm btn-outline-secondary" data-history="${item.variant_id}">Lịch sử</button>
                        <button class="btn btn-sm btn-primary btn-adjust-stock" data-item='${Utils.escapeHtml(JSON.stringify(item))}'>
                            <i class="fas fa-sliders-h me-1"></i> Điều chỉnh
                        </button>
                    </td>
                </tr>
            `;
        }).join('');

        tableBody.querySelectorAll('[data-receive]').forEach((btn, index) => {
            btn.onclick = () => openReceiveDialog(items[index]);
        });
        tableBody.querySelectorAll('[data-history]').forEach(btn => btn.onclick = async () => {
            try {
                const rows = (await AdminService.history(btn.dataset.history)).data;
                const dialog = document.createElement('dialog');
                dialog.className = 'shop-dialog shop-dialog-wide';
                dialog.innerHTML = '<form method="dialog"><button class="btn btn-outline-secondary float-end">Đóng</button></form><h2 class="h5">Lịch sử kho</h2>';
                const content = document.createElement('div');
                content.style.whiteSpace = 'pre-line';
                content.textContent = rows.map(h => [Utils.formatDate(h.created_at),h.actor || 'Hệ thống', h.order_number,h.reason,
                    h.before_quantity + ' → ' + h.after_quantity + ' (' + (h.after_quantity-h.before_quantity) + ')'].filter(Boolean).join(' · ')).join('\n') || 'Chưa có thay đổi.';
                dialog.append(content);
                document.body.append(dialog);
                dialog.onclose = () => dialog.remove();
                dialog.showModal();
            } catch (e) { Utils.showToast(e.message || 'Không tải được lịch sử kho.', 'error'); }
        });
        tableBody.querySelectorAll('.btn-adjust-stock').forEach(btn => {
            btn.addEventListener('click', function () {
                const itemData = JSON.parse(this.getAttribute('data-item'));
                openAdjustModal(itemData);
            });
        });
    }

    function openReceiveDialog(item) {
        const dialog = document.getElementById('receive-dialog');
        const input = dialog.querySelector('input');
        const form = dialog.querySelector('form');
        const cancel = dialog.querySelector('[type=button]');
        const submit = dialog.querySelector('[type=submit]');
        const error = dialog.querySelector('[role=alert]');
        const id = item.variant_id;
        form.reset();
        error.textContent = '';
        document.getElementById('receive-name').textContent = [item.product_name, item.variant_name].filter(Boolean).join(' · ');
        document.getElementById('receive-sku').textContent = item.sku;
        document.getElementById('receive-current').textContent = item.quantity;
        input.oninput = () => {
            dialog.querySelector('output').textContent = input.validity.valid
                ? Number(item.quantity) + input.valueAsNumber : '—';
        };
        input.oninput();
        cancel.onclick = () => dialog.close();
        dialog.oncancel = event => { if (submit.disabled) event.preventDefault(); };
        form.onsubmit = async event => {
            event.preventDefault();
            const quantity = input.valueAsNumber;
            if (submit.disabled || !Number.isSafeInteger(quantity) || quantity < 1) return;
            submit.disabled = cancel.disabled = input.disabled = true;
            try {
                await submitStock('receive', id, quantity, options => AdminService.receive(id, quantity, options));
                dialog.close();
                Utils.showToast('Đã nhập thêm hàng.', 'success');
                await loadInventory(currentPage);
            } catch (e) {
                error.textContent = e.message || 'Không thể nhập hàng.';
            } finally {
                submit.disabled = cancel.disabled = input.disabled = false;
            }
        };
        dialog.showModal();
    }

    function openAdjustModal(item) {
        currentSelectedVariant = item;

        if (adjustVariantId) adjustVariantId.value = item.variant_id;
        if (adjustProductName) adjustProductName.textContent = item.product_name;
        if (adjustVariantName) adjustVariantName.textContent = item.variant_name || 'Mặc định';
        if (adjustSku) adjustSku.textContent = item.sku;
        if (adjustCurrentQty) {
            adjustCurrentQty.textContent = item.quantity;
            adjustCurrentQty.className = 'badge ms-1 px-2 py-1 fs-6 ' + (['low', 'empty'].includes(item.stock_status) ? 'bg-danger' : 'bg-success');
        }

        document.getElementById('adjustTypeAdd').checked = true;
        if (adjustAmount) adjustAmount.value = 1;
        if (adjustReason) adjustReason.value = '';

        calculateExpectedQty();
        showModal(modalAdjust);
    }

    function calculateExpectedQty() {
        if (!currentSelectedVariant) return;
        const currentQty = parseInt(currentSelectedVariant.quantity) || 0;
        const amount = parseInt(adjustAmount?.value) || 0;
        const isAdd = document.getElementById('adjustTypeAdd')?.checked;

        const expected = isAdd ? (currentQty + amount) : (currentQty - amount);
        if (adjustExpectedQty) {
            adjustExpectedQty.textContent = expected;
            if (expected < 0) {
                adjustExpectedQty.className = 'h5 mb-0 text-danger fw-bold';
            } else {
                adjustExpectedQty.className = 'h5 mb-0 text-primary fw-bold';
            }
        }
    }

    document.querySelectorAll('input[name="adjustType"]').forEach(r => {
        r.addEventListener('change', calculateExpectedQty);
    });
    adjustAmount?.addEventListener('input', calculateExpectedQty);

    // Submit Điều chỉnh Tồn kho
    formAdjust?.addEventListener('submit', async function (e) {
        e.preventDefault();
        const variantId = adjustVariantId?.value;
        const amount = parseInt(adjustAmount?.value);
        const reason = (adjustReason?.value || '').trim();
        const isAdd = document.getElementById('adjustTypeAdd')?.checked;

        if (!variantId || isNaN(amount) || amount <= 0) {
            Utils.showToast('Vui lòng nhập số lượng điều chỉnh hợp lệ (> 0)', 'warning');
            return;
        }

        if (!reason) {
            Utils.showToast('Vui lòng nhập lý do điều chỉnh kho', 'warning');
            return;
        }

        const delta = isAdd ? amount : -amount;

        // Kiểm tra nếu giảm quá số lượng hiện tại
        const currentQty = parseInt(currentSelectedVariant?.quantity) || 0;
        if (!isAdd && amount > currentQty) {
            Utils.showToast('Số lượng giảm vượt quá tồn kho hiện tại.', 'warning');
            return;
        }

        btnSubmitAdjust.disabled = true;
        btnSubmitAdjust.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Đang xử lý...';

        try {
            const data = { delta, reason };
            const res = await submitStock('adjust', variantId, data, options => AdminService.adjust(variantId, data, options));

            if (res && res.success) {
                Utils.showToast('Điều chỉnh tồn kho thành công!', 'success');
                hideModal(modalAdjust);
                loadInventory(currentPage);
            } else {
                Utils.showToast(res?.error?.message || 'Không thể điều chỉnh tồn kho', 'error');
            }
        } catch (error) {
            Utils.showToast(error.message || 'Lỗi khi điều chỉnh tồn kho', 'error');
        } finally {
            btnSubmitAdjust.disabled = false;
            btnSubmitAdjust.innerHTML = '<i class="fas fa-check me-1"></i> Xác nhận điều chỉnh';
        }
    });

    bindFilters(searchInput, [stockFilter], btnFilter, () => loadInventory(1));
    btnReload?.addEventListener('click', () => loadInventory(currentPage));

    loadInventory(1);
});
