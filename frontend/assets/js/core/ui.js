// Thông báo lỗi nằm ngay tại phần không tải được và tồn tại cho tới khi thử lại.
export function showLoadError(container, message, retry) {
    const state = document.createElement('div');
    state.className = 'ts-state';
    state.innerHTML = `<i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
        <p role="alert"></p><button type="button" class="btn btn-outline-primary">Thử lại</button>`;
    state.querySelector('p').textContent = message;
    const button = state.querySelector('button');
    button.onclick = async () => {
        button.disabled = true;
        try { await retry(); } finally { button.disabled = false; }
    };
    container.replaceChildren(state);
}

// Chỉ trả dữ liệu khi người dùng xác nhận. Đóng, Hủy và Escape đều trả null.
export function ask({title, message, accept, danger = false, fields = [], validate, notice = false}) {
    return new Promise(resolve => {
        const dialog = document.createElement('dialog');
        dialog.className = 'shop-dialog';
        dialog.setAttribute('aria-label', title);
        dialog.innerHTML = `<form>
            <h2 class="h5 fw-bold"></h2>
            <p class="dialog-message mb-3"></p>
            <div class="row g-3 dialog-fields"></div>
            <div class="small text-danger mt-2" role="alert"></div>
            <div class="dialog-actions">
                <button class="btn btn-outline-secondary" type="button">Quay lại</button>
                <button class="btn" type="submit"></button>
            </div>
        </form>`;
        const form = dialog.querySelector('form');
        form.querySelector('h2').textContent = title;
        form.querySelector('p').textContent = message;
        const cancel = form.querySelector('[type=button]');
        const submit = form.querySelector('[type=submit]');
        submit.classList.add(danger ? 'btn-danger' : 'btn-primary');
        submit.textContent = accept;
        if (notice) cancel.remove();
        else cancel.onclick = () => dialog.close();
        const group = form.querySelector('.dialog-fields');
        for (const field of fields) {
            const label = document.createElement('label');
            label.className = field.full ? 'col-12 small fw-semibold' : 'col-6 small fw-semibold';
            label.textContent = field.label;
            const input = document.createElement('input');
            Object.assign(input, {type: 'number', className: 'form-control mt-1', required: true,
                name: field.name, step: '1', min: field.min ?? 1, value: field.value ?? ''});
            if (field.max != null) input.max = field.max;
            label.append(input);
            group.append(label);
        }
        let result = null;
        form.onsubmit = event => {
            event.preventDefault();
            const data = new FormData(form);
            const error = validate?.(data);
            if (error) {
                form.querySelector('[role=alert]').textContent = error;
                return;
            }
            result = data;
            dialog.close();
        };
        dialog.onclose = () => { dialog.remove(); resolve(result); };
        dialog.onkeydown = event => {
            if (event.key === 'Escape') event.stopPropagation();
            if (danger && event.key === 'Enter' && event.target.tagName === 'INPUT') {
                event.preventDefault();
                if (!event.isComposing) submit.focus();
            }
        };
        // Giữ tiêu điểm bên trong hộp thoại Bootstrap nếu đang mở.
        (document.querySelector('.modal.show') || document.body).append(dialog);
        dialog.showModal();
        (group.querySelector('input') || (notice ? submit : cancel)).focus();
    });
}

// Vuốt ngang để đổi ảnh. Giữ thao tác cuộn dọc và thu phóng của trình duyệt.
export function bindImageSwipe(surface, move) {
    let start;
    surface.addEventListener('touchstart', event => {
        start = event.touches.length === 1 ? event.touches[0] : null;
    }, {passive: true});
    surface.addEventListener('touchcancel', () => { start = null; });
    surface.addEventListener('touchend', event => {
        if (!start) return;
        const end = event.changedTouches[0];
        const dx = end.clientX - start.clientX;
        const dy = end.clientY - start.clientY;
        start = null;
        if (Math.abs(dx) < 44 || Math.abs(dx) <= Math.abs(dy) * 1.5) return;
        if (event.cancelable) event.preventDefault();
        move(dx < 0 ? 1 : -1);
    }, {passive: false});
}
