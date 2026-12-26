import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';

const keyFile = '/run/provider/signing.key';
if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(32).toString('hex'), {flag: 'wx', mode: 0o600});
const key = readFileSync(keyFile, 'utf8').trim();
if (!/^[0-9a-f]{64}$/.test(key)) throw Error('Invalid provider key');

const journalFile = '/var/lib/provider/events.json';
export const journal = existsSync(journalFile) ? JSON.parse(readFileSync(journalFile, 'utf8')) : [];
export const digest = body => createHash('sha256').update(body).digest('hex');
export const sign = (...parts) => createHmac('sha256', key).update(parts.join('\n')).digest('hex');
const equal = (a, b) => typeof b === 'string' && /^[0-9a-f]{64}$/.test(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export function requireThat(ok, status = 422, message = 'Dữ liệu không hợp lệ.') {
    if (!ok) throw Object.assign(Error(message), {status});
}
export function verify(path, headers, body) {
    const time = headers['x-time'];
    requireThat(/^\d{10}$/.test(time) && Math.abs(Date.now()/1000 - Number(time)) < 60 &&
        equal(sign('POST', path, time, body), headers['x-signature']), 403, 'Chữ ký không hợp lệ.');
}

// Chỉ lưu mã, số tiền, kết quả và nội dung cần thiết để gửi lại sự kiện chưa rõ kết quả.
export function record(entry) {
    const previous = journal.filter(row => row.id !== entry.id);
    const next = [{...entry, time: new Date().toISOString()}, ...previous];
    const retained = next.filter((row, index) => index < 300 || row.pending);
    writeFileSync(journalFile + '.tmp', JSON.stringify(retained), {mode: 0o600});
    renameSync(journalFile + '.tmp', journalFile);
    journal.splice(0, journal.length, ...retained);
}

const shop = 'http://frontend:8081';
export async function checkAdmin(cookie) {
    requireThat(cookie, 401, 'Hãy đăng nhập tài khoản chủ cửa hàng.');
    const result = await fetch(shop + '/api/v1/admin/provider-access', {
        headers: {cookie, Accept: 'application/json'}, redirect: 'error', signal: AbortSignal.timeout(10000)
    });
    if ([401,403].includes(result.status)) {
        requireThat(false, result.status, 'Cần phiên đăng nhập quản trị còn hiệu lực.');
    }
    requireThat(result.status === 204, 503, 'Chưa xác minh được phiên quản trị. Hãy thử lại.');
}

export async function callShop(path, payload) {
    const method = payload ? 'POST' : 'GET';
    const body = payload ? JSON.stringify(payload) : '';
    const time = String(Math.floor(Date.now()/1000));
    const signature = sign(method, path, time, body);
    const response = await fetch(shop + path, {
        method, body: body || undefined, signal: AbortSignal.timeout(12000), redirect: 'error',
        headers: {'Content-Type':'application/json', Accept:'application/json', 'X-Time':time, 'X-Signature':signature}
    });
    const contents = await response.text();
    const json = JSON.parse(contents);
    requireThat(response.ok, response.status, json.error?.message || 'TechShop từ chối yêu cầu.');
    requireThat(json.success && equal(sign('RESULT', path, signature, contents), response.headers.get('x-signature')),
        502, 'Không xác thực được phản hồi của TechShop.');
    return json;
}

// Cùng lệnh luôn cho cùng mã. Việc gửi lại không tạo vận đơn hay hoàn tiền lần hai.
export function command(operation, body) {
    if (operation === 'status') return {result:'ready'};
    const data = JSON.parse(body);
    const {number, amount, tracking, cod} = data;
    requireThat(/^ORD-\d{1,18}$/.test(number));
    const id = digest(operation + '\n' + body);
    let result;
    switch (operation) {
        case 'qr':
        case 'refund':
            requireThat(Number.isSafeInteger(amount) && amount > 0);
            result = operation === 'qr' ? ['TECHSHOP-SIM', number, amount].join('|') : 'REF-' + id.slice(0, 32);
            break;
        case 'waybill':
            requireThat(Number.isSafeInteger(cod) && cod >= 0 && ['weight_g','length_cm','width_cm','height_cm'].every(k =>
                Number.isSafeInteger(data.package?.[k]) && data.package[k] > 0));
            result = 'SIM-' + id.slice(0, 16).toUpperCase();
            break;
        case 'cancel':
            requireThat(typeof tracking === 'string' && tracking.length > 0 && tracking.length <= 60);
            result = tracking;
            break;
        default: requireThat(false, 404);
    }
    record({id, event:operation, direction:'command', orders:[number], amount:amount ?? cod,
        reference: operation === 'qr' ? number : result, state:'answered'});
    return {result};
}

const inflight = new Set();
export async function deliver(input) {
    requireThat(typeof input?.id === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(input.id));
    requireThat(!inflight.has(input.id), 409, 'Đợt này đang được xử lý.');
    const previous = journal.find(row => row.id === input.id);
    let payload = previous?.pending;
    if (!payload) {
        const {event, lines, id} = input;
        requireThat(!previous, 409, 'Sự kiện đã có kết quả. Hãy tải lại danh sách.');
        requireThat(['vietqr','picked_up','delivered','refused','return_arrived','cod'].includes(event));
        requireThat(Array.isArray(lines) && lines.length && lines.length <= (event === 'cod' ? 25 : 1));
        payload = {id, event, lines:lines.map(line => {
            requireThat(typeof line?.number === 'string' && /^ORD-\d{1,18}$/.test(line.number));
            const item = {number:line.number};
            if (event !== 'vietqr') {
                requireThat(typeof line.tracking === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(line.tracking));
                item.tracking = line.tracking;
            }
            if (event === 'cod' || event === 'vietqr') {
                requireThat(Number.isSafeInteger(line.amount) && line.amount > 0);
                item.amount = line.amount;
            }
            return item;
        })};
        if (event === 'cod') payload.transferred_at = new Date().toISOString().slice(0,19) + '+00:00';
    }
    const entry = {id:payload.id, event:payload.event, direction:'webhook',
        orders:payload.lines.map(line=>line.number), amount:payload.lines.reduce((sum,line)=>sum+(line.amount||0),0)};
    inflight.add(payload.id);
    try {
        record({...entry, state:'pending', pending:payload});
        const response = await callShop('/api/v1/provider/events', payload);
        record({...entry, state:'accepted'});
        return response;
    } catch (error) {
        const retry = !error.status || error.status >= 500 || error.status === 429;
        record({...entry, state:retry ? 'pending' : 'rejected', pending:retry ? payload : undefined,
            message:error.status ? error.message : 'Chưa nhận được phản hồi.'});
        throw error;
    } finally {
        inflight.delete(payload.id);
    }
}
