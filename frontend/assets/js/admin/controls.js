import { showLoadError } from '../core/ui.js';
export { getOrderStatusBadge, getPaymentStatusBadge } from '../utils/status.js';

export function showModal(element) {
    window.bootstrap.Modal.getOrCreateInstance(element).show();
}

export function hideModal(element) {
    window.bootstrap.Modal.getInstance(element)?.hide();
}

export function renderPagination(container, meta, entity, onChange) {
    if (!container) return;
    const total = Number(meta?.total) || 0;
    const last = Number(meta?.total_pages) || Math.ceil(total / (meta?.page_size || 15)) || 1;
    const page = Number(meta?.page) || 1;
    container.innerHTML = `<span class="text-muted small">Tổng cộng <strong>${total}</strong> ${entity}</span>`;
    if (last <= 1) return;

    const nav = document.createElement('nav');
    nav.className = 'd-flex flex-wrap gap-1 align-items-center';
    nav.setAttribute('aria-label', 'Phân trang ' + entity);
    function addButton(target, label = target) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-sm btn-page ' + (target === page ? 'btn-primary' : 'btn-outline-secondary');
        button.textContent = label;
        if (typeof label === 'number') button.setAttribute('aria-label', 'Trang ' + target);
        if (typeof label === 'number') button.classList.add('d-none', 'd-sm-inline-block');
        button.disabled = target < 1 || target > last;
        if (target === page) button.setAttribute('aria-current', 'page');
        else button.addEventListener('click', () => onChange(target));
        nav.append(button);
    }
    addButton(page - 1, '‹ Trước');
    const compact = document.createElement('span');
    compact.className = 'd-sm-none small fw-semibold';
    compact.textContent = 'Trang ' + page + ' / ' + last;
    nav.append(compact);
    const gap = () => {
        const dots = document.createElement('span');
        dots.className = 'd-none d-sm-inline';
        dots.textContent = '…';
        nav.append(dots);
    };
    addButton(1);
    if (page > 4) gap();
    for (let i = Math.max(2, page - 2); i <= Math.min(last - 1, page + 2); i++) addButton(i);
    if (page < last - 3) gap();
    addButton(last);
    addButton(page + 1, 'Sau ›');
    container.append(nav);
}
// Bảng danh sách có cùng cách tìm kiếm, phân trang và phục hồi sau lỗi mạng.
export function tableError(body, entity, retry) {
    body.replaceChildren();
    const cell = body.insertRow().insertCell();
    cell.colSpan = body.closest('table').tHead.rows[0].cells.length;
    showLoadError(cell, 'Không tải được danh sách ' + entity + '.', retry);
}

export function labelRows(body) {
    const table = body.closest('table');
    table.classList.add('admin-list');
    const columns = [...table.tHead.rows[0].cells].map(th => th.textContent.trim());
    for (const row of body.rows) {
        if (row.cells.length !== columns.length) continue;
        for (const cell of row.cells) {
            cell.dataset.label = columns[cell.cellIndex];
        }
    }
}

export function pagedList({tableBody, paginationContainer, entity, pageSize, fields, fetchData, render, onPage}) {
    const table = tableBody.closest('table');
    const region = table.parentElement;
    region.tabIndex = -1;
    region.setAttribute('role', 'region');
    region.setAttribute('aria-label', 'Danh sách ' + entity);
    paginationContainer.setAttribute('aria-live', 'polite');

    // Đọc bộ lọc sau khi các lựa chọn động (danh mục) đã tải xong.
    let latest = 0;
    return async function load(page = 1) {
        const url = new URL(location.href);
        if (!latest) {
            for (const [key, field] of Object.entries(fields)) {
                const value = url.searchParams.get(key);
                if (value === null) continue;
                if (field instanceof HTMLSelectElement && ![...field.options].some(opt => opt.value === value)) continue;
                field.value = value;
            }
        }
        const request = ++latest;
        const params = new URLSearchParams({page, page_size: pageSize});
        for (const [key, field] of Object.entries(fields)) {
            const value = field.value.trim();
            if (value) params.set(key, value);
            // Không ghi tên, email hoặc số điện thoại tìm kiếm vào thanh địa chỉ.
            if (key === 'q') {
                if (url.searchParams.get(key) !== value) url.searchParams.delete(key);
            } else if (value) url.searchParams.set(key, value);
            else url.searchParams.delete(key);
        }
        if (url.href !== location.href) history.replaceState(history.state, '', url);
        paginationContainer.replaceChildren();
        tableBody.replaceChildren();
        const cell = tableBody.insertRow().insertCell();
        cell.colSpan = tableBody.closest('table').tHead.rows[0].cells.length;
        cell.className = 'text-center py-4 text-muted';
        cell.innerHTML = '<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>';
        cell.append('Đang tải danh sách ' + entity + '…');
        tableBody.setAttribute('aria-busy', 'true');
        try {
            const res = await fetchData(params);
            if (request !== latest) return;
            if (!res?.success || !Array.isArray(res.data)) throw new Error('Dữ liệu không hợp lệ');
            if (!res.data.length && page > 1 && Number(res.meta?.total_pages) < page) {
                return onPage(Math.max(1, Number(res.meta.total_pages)));
            }
            render(res.data);
            labelRows(tableBody);
            renderPagination(paginationContainer, res.meta, entity, target => {
                region.focus({preventScroll: true});
                const update = onPage(target);
                region.scrollIntoView({block: 'start', behavior: 'instant'});
                Promise.resolve(update).then(() => {
                    if (document.activeElement === region) region.scrollIntoView({block: 'start', behavior: 'instant'});
                });
            });
        } catch (error) {
            if (request !== latest) return;
            console.error(error);
            tableError(tableBody, entity, () => onPage(page));
        } finally {
            if (request === latest) tableBody.removeAttribute('aria-busy');
        }
    };
}

export function addFilterReset(search, filters, button, apply) {
    const actions = document.createElement('div');
    actions.className = 'filter-actions';
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'btn btn-outline-secondary';
    reset.title = 'Xóa bộ lọc';
    reset.setAttribute('aria-label', reset.title);
    reset.innerHTML = '<i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i> <span>Xóa lọc</span>';
    reset.onclick = () => {
        search.value = '';
        filters.forEach(field => field.value = '');
        search.focus();
        apply();
    };
    button.before(actions);
    actions.append(button, reset);
    search.type = 'search';
}

export function bindFilters(search, filters, button, apply) {
    addFilterReset(search, filters, button, apply);
    search.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.isComposing) {
            event.preventDefault();
            apply();
        }
    });
    search.addEventListener('search', () => { if (!search.value) apply(); });
    filters.forEach(field => field.addEventListener('change', apply));
    button.addEventListener('click', apply);
}
export function stockBadge(item) {
    if (item.stock_status === 'empty') return '<span class="ts-status ts-status-error">Hết hàng · 0</span>';
    if (item.stock_status === 'low') return '<span class="ts-status ts-status-wait">Sắp hết · ' + Number(item.quantity) + '</span>';
    return '<span class="ts-status ts-status-success">' + Number(item.quantity) + '</span>';
}
