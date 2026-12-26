import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {verify, sign, checkAdmin, callShop, command, deliver, journal, requireThat} from './protocol.mjs';

const files = new Map([['/', 'index.html'], ['/app.js','app.js'], ['/style.css','style.css']]);
const site = new Map([...files].map(([url,name]) => [url, readFileSync('./public/'+name)]));
const port = Number(process.env.SHOP_PORT) || 8000;

async function read(req) {
    requireThat(req.headers['content-type']?.split(';')[0] === 'application/json', 415);
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        size += chunk.length;
        requireThat(size <= 16384, 413);
        chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
}

createServer(async (req,res) => {
    const send = (status, data) => {
        res.writeHead(status, {'Content-Type':'application/json; charset=utf-8'});
        res.end(JSON.stringify(data));
    };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    res.setHeader('Referrer-Policy','no-referrer');
    try {
        const path = req.url;
        if (path === '/health') return send(200,{ok:true});
        if (path.startsWith('/internal/') && req.method === 'POST') {
            const body = await read(req);
            verify(path,req.headers,body);
            const response = command(path.slice(10),body);
            res.setHeader('X-Signature',sign('RESULT',path,req.headers['x-signature'],JSON.stringify(response)));
            return send(200,response);
        }
        const host = req.headers.host;
        requireThat(/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host), 403);
        if (req.method === 'GET' && site.has(path)) {
            res.setHeader('Content-Type', (path==='/' ? 'text/html' : path.endsWith('.js') ? 'text/javascript' : 'text/css')+'; charset=utf-8');
            return res.end(site.get(path));
        }
        if (path === '/api/config') return send(200,{port});
        requireThat(req.headers['x-provider-panel'] === '1',403);
        if (req.method === 'POST') requireThat(req.headers.origin === 'http://'+host,403);
        try {
            await checkAdmin(req.headers.cookie);
        } catch (error) {
            if (error.status) throw error;
            return send(503,{message:'Chưa xác minh được phiên quản trị. Hãy thử lại.'});
        }
        if (path === '/api/journal' && req.method === 'GET') {
            return send(200,{data:journal.map(({pending, ...entry})=>entry)});
        }
        if (path.startsWith('/api/tasks?') && req.method === 'GET') {
            const params = new URLSearchParams(path.split('?')[1]);
            const query = new URLSearchParams({group:params.get('group') || 'vietqr',page:params.get('page') || '1'});
            if (params.get('number')) query.set('number',params.get('number'));
            return send(200,await callShop('/api/v1/provider/tasks?'+query));
        }
        if (path === '/api/events' && req.method === 'POST') {
            const body = await read(req);
            let input;
            try { input = JSON.parse(body); }
            catch { return send(400,{message:'Nội dung yêu cầu không hợp lệ.'}); }
            return send(200,await deliver(input));
        }
        send(404,{message:'Không tìm thấy đường dẫn.'});
    } catch (error) {
        if (!error.status) console.error('Provider request failed', error.name, error.cause?.code || error.code || '');
        const fallback = req.method === 'POST' ? 'Chưa nhận được phản hồi. Hãy xem nhật ký trước khi gửi lại.'
            : 'Không tải được danh sách. Vui lòng chọn Tải lại.';
        send(error.status || 502,{message:error.status ? error.message : fallback});
    }
}).listen(8080,'0.0.0.0');
