import { ask } from '../core/ui.js';
import { Utils } from '../core/utils.js';
import { AdminService } from '../services/adminService.js';

import { appendOption, readOptions, hasCombination } from './variant-fields.js';

export function initVariants(editProductId, refresh) {
    const editVariantsTableBody = document.getElementById('editVariantsTableBody');
    const editVariantsCount = document.getElementById('editVariantsCount');
    const btnToggleAddNewVariant = document.getElementById('btnToggleAddNewVariant');
    const cardAddNewVariant = document.getElementById('cardAddNewVariant');
    const formAddNewVariant = document.getElementById('formAddNewVariant');
    const btnCancelAddNewVariant = document.getElementById('btnCancelAddNewVariant');

    const optionBox = document.getElementById('newVarOptions');
    let siblings = [];
    const editor = document.getElementById('edit-version');
    function renderEditVariantsTab(variants, images) {
        editor.hidden = true;
        siblings = variants;
        const names = Object.keys(variants[0]?.options || {});
        optionBox.replaceChildren();
        names.forEach(name => appendOption(optionBox, name));
        btnToggleAddNewVariant.hidden = variants.length > 0 && names.length === 0;
        formAddNewVariant?.reset();
        cardAddNewVariant?.classList.add('d-none');
        if (editVariantsCount) editVariantsCount.textContent = variants.length;
        if (!editVariantsTableBody) return;

        if (variants.length === 0) {
            editVariantsTableBody.innerHTML = `
                <tr><td colspan="7" class="text-center py-3 text-muted">Chưa có phiên bản nào.</td></tr>`;
            return;
        }

        editVariantsTableBody.innerHTML = variants.map(v => `
            <tr>
                <td><code>${Utils.escapeHtml(v.sku)}</code></td>
                <td><strong>${Utils.escapeHtml(v.variant_name)}</strong></td>
                <td>${Utils.formatPrice(v.price)}</td>
                <td>${v.sale_price ? `<span class="text-danger fw-bold">${Utils.formatPrice(v.sale_price)}</span>` : '<span class="text-muted">-</span>'}</td>
                <td class="text-center fw-bold ${v.stock_quantity === 0 ? 'text-danger' : ''}">${v.stock_quantity ?? 0}</td>
                <td class="text-center">
                    <span class="ts-status ${v.status === 'Active' ? 'ts-status-success' : ''}">
                        ${v.status === 'Active' ? 'Đang bán' : 'Tạm ẩn'}
                    </span>
                </td>
                <td class="text-end">
                    <button type="button" class="btn btn-sm btn-outline-primary btn-quick-edit-variant">
                        <i class="fas fa-edit"></i> Sửa
                    </button>
                </td>
            </tr>
        `).join('');

        editVariantsTableBody.querySelectorAll('.btn-quick-edit-variant').forEach((btn,index) => {
            const selected = variants[index];
            btn.addEventListener('click', () => editVariant(selected));
            const info = document.createElement('small');
            info.className = 'd-block';
            info.textContent = Object.entries(selected.options || {}).map(([k,v])=> k+' · '+v).join(' / ');
            btn.after(info);
            if (!images.length) return;
            const select = document.createElement('select');
            select.className = 'form-select form-select-sm mt-2';
            select.add(new Option('Ảnh mặc định',''));
            images.forEach((img,i) => select.add(new Option('Ảnh ' + (i+1),img.id,false,selected.images?.[0]?.image_path===img.image_path)));
            select.onchange = async () => {
                try { await AdminService.updateVariant(selected.id, {image_id:select.value || null}); }
                catch (e) { Utils.showToast(e.message,'error'); }
            };
            info.after(select);
        });

    }

    function editVariant(variant) {
        cardAddNewVariant.classList.add('d-none');
        editor.hidden = false;
        editor.querySelector('h3').textContent = 'Sửa phiên bản · ' + variant.sku;
        const error = editor.querySelector('[role=alert]');
        const submit = editor.querySelector('[type=submit]');
        const cancel = editor.querySelector('[type=button]');
        error.textContent = '';
        for (const name of ['variant_name', 'price', 'sale_price', 'status']) {
            editor.elements[name].value = variant[name] ?? '';
        }
        editor.elements.variant_name.focus();
        cancel.onclick = () => { editor.hidden = true; };
        editor.onsubmit = async event => {
            event.preventDefault();
            if (submit.disabled) return;
            const data = new FormData(editor);
            const payload = {
                sku: variant.sku,
                variant_name: data.get('variant_name').trim(),
                price: Number(data.get('price')),
                sale_price: data.get('sale_price') ? Number(data.get('sale_price')) : null,
                status: data.get('status')
            };
            if (!payload.variant_name) {
                error.textContent = 'Vui lòng nhập tên phiên bản.';
                return;
            }
            if (payload.status === 'Inactive' && variant.status === 'Active'
                && siblings.filter(row => row.status === 'Active').length === 1
                && !await ask({title: 'Ẩn phiên bản cuối cùng?', message: 'Khách sẽ không còn thấy mẫu này trong cửa hàng.', accept: 'Tạm ẩn', danger: true})) return;
            submit.disabled = cancel.disabled = true;
            try {
                const res = await AdminService.updateVariant(variant.id, payload);
                if (!res?.success) throw new Error(res?.error?.message);
                editor.hidden = true;
                Utils.showToast('Đã lưu phiên bản.', 'success');
                await refresh();
            } catch (e) {
                error.textContent = e.message || 'Không thể lưu phiên bản.';
            } finally {
                submit.disabled = cancel.disabled = false;
            }
        };
    }

    // Toggle Form thêm phiên bản mới
    btnToggleAddNewVariant?.addEventListener('click', () => {
        editor.hidden = true;
        cardAddNewVariant?.classList.toggle('d-none');
    });
    btnCancelAddNewVariant?.addEventListener('click', () => {
        cardAddNewVariant?.classList.add('d-none');
    });

    formAddNewVariant?.addEventListener('submit', async function (e) {
        e.preventDefault();
        const pId = editProductId?.value;
        if (!pId) return;

        const sku = (document.getElementById('newVarSku')?.value || '').trim();
        const name = (document.getElementById('newVarName')?.value || '').trim();
        const price = parseFloat(document.getElementById('newVarPrice')?.value);
        const salePriceVal = document.getElementById('newVarSalePrice')?.value;
        const salePrice = salePriceVal !== '' ? parseFloat(salePriceVal) : null;
        const initialQuantity = parseInt(document.getElementById('newVarQty')?.value) || 0;

        const options = readOptions(optionBox);
        if (!options) return Utils.showToast('Nhập đủ giá trị thuộc tính.', 'warning');
        if (hasCombination(siblings, options)) return Utils.showToast('Mẫu đã có phiên bản này.', 'warning');
        const payload = {
            options,
            sku: sku,
            variant_name: name,
            price: price,
            sale_price: salePrice,
            initial_quantity: initialQuantity
        };

        try {
            const res = await AdminService.createVariant(pId, payload);
            if (res && res.success) {
                Utils.showToast('Đã thêm phiên bản ở trạng thái tạm ẩn.', 'success');
                formAddNewVariant.reset();
                cardAddNewVariant.classList.add('d-none');
                await refresh();
            } else {
                Utils.showToast(res?.error?.message || 'Không thể thêm phiên bản', 'error');
            }
        } catch (error) {
            Utils.showToast(error.message || 'Lỗi khi thêm phiên bản', 'error');
        }
    });

    return renderEditVariantsTab;
}
