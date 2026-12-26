export function appendOption(container, name, value = '') {
    const label = document.createElement('label');
    label.className = 'small d-block mt-1';
    const title = document.createElement('span');
    title.textContent = name;
    const input = document.createElement('input');
    input.className = 'form-control form-control-sm';
    input.maxLength = 255;
    input.required = true;
    input.value = value;
    label.append(title, input);
    container.append(label);
}

export function readOptions(container) {
    const pairs = [...container.querySelectorAll('label')].map(label =>
        [label.querySelector('span').textContent.trim(), label.querySelector('input').value.trim()]);
    if (pairs.some(([key, value]) => !key || !value)) return null;
    return Object.fromEntries(pairs);
}

export function hasCombination(variants, options) {
    const normalize = obj => JSON.stringify(Object.values(obj).map(value => value.trim().toLowerCase()));
    return variants.some(v => normalize(v.options || {}) === normalize(options));
}

export function initGroups(table) {
    const groups = document.getElementById('option-groups');
    const add = document.getElementById('add-option-group');
    const containers = () => table.querySelectorAll('.var-options');
    const names = () => [...groups.querySelectorAll('input')].map(field => field.value.trim());
    add.onclick = () => {
        if (groups.childElementCount >= 3) return;
        const group = document.createElement('div');
        group.className = 'input-group input-group-sm';
        group.innerHTML = `<input class="form-control" aria-label="Tên nhóm thuộc tính" required maxlength="100" placeholder="Màu, RAM…">
            <button type="button" class="btn btn-outline-secondary" aria-label="Xóa nhóm">×</button>`;
        groups.append(group);
        const index = () => [...groups.children].indexOf(group);
        const field = group.querySelector('input');
        containers().forEach(box => appendOption(box, 'Giá trị'));
        field.oninput = () => containers().forEach(box => {
            box.children[index()].querySelector('span').textContent = field.value.trim() || 'Giá trị';
        });
        group.querySelector('button').onclick = () => {
            containers().forEach(box => box.children[index()].remove());
            group.remove();
            add.disabled = false;
        };
        add.disabled = groups.childElementCount >= 3;
        field.focus();
    };
    return {
        reset() { groups.replaceChildren(); add.disabled = false; },
        fill(box, values) { names().forEach((key, i) => appendOption(box, key || 'Giá trị', values[i])); },
        valid() {
            const keys = names().map(key => key.toLowerCase());
            return keys.every(key => key && !/^\d+$/.test(key) && new TextEncoder().encode(key).length <= 100)
                && new Set(keys).size === keys.length;
        }
    };
}
