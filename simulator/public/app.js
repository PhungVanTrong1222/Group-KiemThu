const $ = id => document.getElementById(id);
const make = (tag, text, cls = '') => {
    const element = document.createElement(tag);
    element.textContent = text;
    element.className = cls;
    return element;
};
const money = value => Number(value).toLocaleString('vi-VN') + ' ₫';
const date = time => new Date(time).toLocaleString('vi-VN', {timeZone:'Asia/Ho_Chi_Minh'});
const groups = {
    vietqr:'Chỉ hiển thị đơn còn hạn thanh toán. Không chuyển tiền thật.',
    shipping:'Xác nhận lấy kiện trước khi báo giao thành công hoặc khách từ chối nhận.',
    returns:'Báo trả kiện cho cửa hàng. Chủ cửa hàng xác nhận nhận đủ hàng trên TechShop để nhập lại kho.',
    cod:'Chọn các đơn đã giao để chuyển tiền thu hộ trong cùng một đợt.',
    refunds:'TechShop yêu cầu hoàn tiền tự động khi đơn VietQR đủ điều kiện. Danh sách hiển thị các khoản đã hoàn.',
    journal:'Lệnh do TechShop gửi và kết quả gửi về TechShop. Chỉ gửi lại những sự kiện chưa rõ kết quả.'
};
const labels = {
    qr:'Cấp mã VietQR', waybill:'Tạo vận đơn', cancel:'Hủy vận đơn', refund:'Hoàn tiền',
    vietqr:'Xác nhận thanh toán', picked_up:'Đã lấy hàng', delivered:'Giao thành công',
    refused:'Khách từ chối nhận', return_arrived:'Đã trả kiện', cod:'Chuyển tiền COD'
};
const states = {answered:'Đã trả kết quả', accepted:'Đã ghi nhận', pending:'Chưa rõ kết quả', rejected:'Bị từ chối'};
const tab = () => Object.hasOwn(groups, location.hash.slice(1)) ? location.hash.slice(1) : 'vietqr';
let group = tab(), page = 1, query = '', latest = 0, sending = false;
const selected = new Set();
let rows = [];
const api = async (path, body) => {
    const response = await fetch('/api/'+path, {
        method:body ? 'POST' : 'GET', headers:{'X-Provider-Panel':'1','Content-Type':'application/json'},
        body:body ? JSON.stringify(body) : undefined, signal:AbortSignal.timeout(25000)
    });
    const result = await response.json();
    if (!response.ok) throw Object.assign(Error(result.message), {status:response.status});
    return result;
};
function notice(text = '', error = false) {
    $('notice').hidden = !text;
    $('notice').textContent = text;
    $('notice').className = error ? 'error' : '';
}
function button(title, action, cls) {
    const el = make('button', title, cls);
    el.type = 'button';
    el.onclick = action;
    return el;
}
function summary() {
    $('all').checked = selected.size > 0 && selected.size === rows.length;
    $('all').indeterminate = selected.size > 0 && selected.size < rows.length;
    $('transfer').disabled = !selected.size;
    $('total').textContent = selected.size + ' đơn · ' + money([...selected].reduce((sum,r)=>sum+r.amount,0));
}
function confirmEvent(event, lines, retry) {
    if (sending || !lines.length) return;
    const dialog = document.querySelector('dialog');
    $('title').textContent = (retry ? 'Gửi lại · ' : '') + labels[event];
    $('confirmBody').textContent = lines.map(r=>r.number + (r.tracking ? ' · '+r.tracking : '')).join('\n');
    if (['vietqr','cod'].includes(event)) {
        const total = retry?.amount ?? lines.reduce((sum,r)=>sum+r.amount,0);
        $('confirmBody').textContent += '\nTổng tiền ' + money(total);
    }
    dialog.returnValue = '';
    dialog.onclose = async () => {
        if (dialog.returnValue !== 'ok' || sending) return;
        sending = true;
        $('workspace').inert = true;
        notice('Đang gửi kết quả…');
        try {
            const data = retry ? {id:retry.id} : {id:crypto.randomUUID(),event,
                lines:lines.map(({number,tracking,amount})=>({number,tracking,amount}))};
            await api('events', data);
            await load('TechShop đã ghi nhận ' + lines.length + ' đơn.');
        } catch (e) {
            await load(e.status ? e.message : 'Chưa rõ kết quả. Hãy kiểm tra nhật ký.', true);
        } finally {
            sending = false;
            $('workspace').inert = false;
        }
    };
    dialog.showModal();
}
function rowCard(row) {
    const line = make('article','','line');
    const info = make('div','','info');
    const actions = make('div','','actions');
    const action = (key, cls='primary') => button(labels[key],()=>confirmEvent(key,[row]),cls);
    if (group === 'journal') {
        info.append(make('strong',labels[row.event]), make('small',row.orders.join(', ')),
            make('small',date(row.time) + ' · ' + (row.reference || row.id)));
        if (row.message) info.append(make('small',row.message));
        actions.append(make('span',states[row.state],'badge '+row.state));
        if (row.state === 'pending') actions.append(button('Gửi lại',()=>confirmEvent(row.event,row.orders.map(number=>({number})),row)));
    } else {
        info.append(make('strong',row.number),make('small',[row.method,row.tracking,row.reference].filter(Boolean).join(' · ')));
        if (group === 'cod') {
            const check = make('input','');
            check.type = 'checkbox';
            check.setAttribute('aria-label','Chọn '+row.number);
            check.checked = selected.has(row);
            check.onchange = () => { if (check.checked) selected.add(row); else selected.delete(row); summary(); };
            line.append(check);
        } else if (group === 'vietqr') {
            info.append(make('small','Hết hạn lúc '+date(row.expires)));
            const pay = action('vietqr');
            pay.dataset.expires = row.expires;
            actions.append(pay);
        } else if (group === 'returns') {
            actions.append(row.shipment === 'AwaitingReceipt' ? make('span','Chờ cửa hàng xác nhận','badge') : action('return_arrived'));
        } else if (group === 'shipping') {
            if (row.shipment === 'Created') actions.append(action('picked_up'));
            else actions.append(action('refused','danger'),action('delivered'));
        } else actions.append(make('span','Đã hoàn tiền','badge accepted'));
    }
    line.append(info);
    if (row.amount) line.append(make('strong', money(row.amount)));
    if (actions.childElementCount) line.append(actions);
    return line;
}
function updateExpiry() {
    for (const btn of document.querySelectorAll('[data-expires]')) {
        if (Date.parse(btn.dataset.expires) <= Date.now()) {
            btn.disabled = true;
            btn.textContent = 'Đã hết hạn';
        }
    }
}
function render() {
    $('list').replaceChildren(...rows.map(rowCard));
    if (!rows.length) $('list').append(make('div',query ? 'Không tìm thấy mã đơn phù hợp.' : 'Chưa có dữ liệu trong mục này.','empty'));
    $('batch').hidden = group !== 'cod' || !rows.length;
    summary();
    updateExpiry();
}
async function load(message='', error=false) {
    const current = ++latest;
    selected.clear();
    $('workspace').hidden = $('auth').hidden = true;
    for (const btn of document.querySelectorAll('nav button')) {
        if (btn.dataset.group === group) {
            btn.setAttribute('aria-current','page');
            document.querySelector('h1').textContent = btn.textContent;
        } else btn.removeAttribute('aria-current');
    }
    $('intro').textContent = groups[group];
    notice('Đang tải…');
    try {
        const log = group === 'journal';
        const data = await api(log ? 'journal' : 'tasks?'+new URLSearchParams({group,page,number:query}));
        if (current !== latest) return;
        const entries = log ? data.data.filter(item=>!query || item.orders.includes(query)) : data.data;
        const total = log ? entries.length : data.meta.total;
        const pages = Math.ceil(total/25) || 1;
        if (page > pages) { page = pages; return load(message,error); }
        rows = log ? entries.slice((page-1)*25,page*25) : entries;
        $('workspace').hidden = false;
        $('prev').disabled = page <= 1;
        $('next').disabled = page >= pages;
        $('count').textContent = total + (log?' sự kiện':' đơn') + ' · Trang '+page+'/'+pages;
        render();
        notice(message,error);
    } catch (e) {
        if (current !== latest) return;
        $('auth').hidden = ![401,403].includes(e.status);
        notice(e.status ? e.message : 'Chưa kết nối được dịch vụ.',true);
    }
}
$('all').onchange = () => {selected.clear(); if ($('all').checked) rows.forEach(r=>selected.add(r)); render();};
$('transfer').onclick = () => confirmEvent('cod',[...selected]);
$('search').onsubmit = event => { event.preventDefault(); page=1; query=$('number').value.trim().toUpperCase(); load(); };
$('reset').onclick = () => {page=1; query=$('number').value=''; load();};
$('reload').onclick = () => load();
$('prev').onclick = () => {page--;load();};
$('next').onclick = () => {page++;load();};
for (const btn of document.querySelectorAll('nav button')) btn.onclick = () => {location.hash = btn.dataset.group;};
window.addEventListener('hashchange',()=>{group=tab(); $('reset').click();});
window.addEventListener('focus',()=>{if (!$('auth').hidden && !sending) load();});
setInterval(updateExpiry, 1000);
api('config').then(({port})=>{
    const shop = 'http://'+location.hostname+':'+port;
    $('shop').href=shop+'/admin';
    $('login').href=shop+'/login';
    load();
}).catch(()=>notice('Không tải được cấu hình.',true));
