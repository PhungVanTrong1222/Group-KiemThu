import { SHOP_LIMITS, API_BASE } from './assets/js/config/shop.js';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { SourceTextModule } from 'node:vm';
import { readdirSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const read = file => readFileSync(file, 'utf8');
// Vendor assets are built once. Nginx never exposes node_modules or source templates.
cpSync('assets', 'dist/assets', {recursive: true});
const limits = {
    maxOrderItems: 'MAX_ORDER_ITEMS',
    maxCartQuantity: 'MAX_CART_QUANTITY',
    vietQrMinutes: 'VIETQR_MINUTES',
    maxImageMB: 'MAX_IMAGE_MB'
};
const shopFile = 'dist/assets/js/config/shop.js';
const settings = {...SHOP_LIMITS};
for (const [key, env] of Object.entries(limits)) {
    if (!process.env[env]) continue;
    const value = Number(process.env[env]);
    if (!Number.isSafeInteger(value) || value < 1) throw new Error('Invalid ' + env);
    settings[key] = value;
}
writeFileSync(shopFile, [
    `export const API_BASE = ${JSON.stringify(API_BASE)};`,
    `export const SHOP_LIMITS = Object.freeze(${JSON.stringify(settings, null, 4)});`,
    ''
].join('\n'));

// Resolve every ES import at build time without executing browser code.
const modules = new Map();
function loadModule(file) {
    if (!modules.has(file)) modules.set(file, new SourceTextModule(read(file), {identifier: file}));
    return modules.get(file);
}
for (const file of readdirSync('dist/assets/js', {recursive: true})) {
    if (!file.endsWith('.js') || file === 'core/qrcode.js') continue;
    const mod = loadModule(resolve('dist/assets/js', file));
    if (mod.status === 'unlinked') {
        await mod.link((name, from) => loadModule(resolve(dirname(from.identifier), name)));
    }
}

function vendor(pkg, files) {
    for (const file of files) {
        cpSync('node_modules/' + pkg + '/' + file, 'dist/assets/vendor/' + pkg + '/' + file, {recursive: true});
    }
}
vendor('bootstrap', ['dist/css/bootstrap.min.css', 'dist/js/bootstrap.bundle.min.js', 'LICENSE']);
vendor('bootstrap-icons', ['font/bootstrap-icons.min.css', 'font/fonts', 'LICENSE']);
vendor('@fortawesome/fontawesome-free', ['css/all.min.css', 'webfonts', 'LICENSE.txt']);
vendor('leaflet', ['dist/leaflet.css', 'dist/leaflet.js', 'dist/images', 'LICENSE']);
const font = '@fontsource/be-vietnam-pro';
const weights = [400, 500, 600, 700, 800, 900];
vendor(font, ['files', 'LICENSE']);
writeFileSync('dist/assets/vendor/' + font + '/font.css',
    weights.map(weight => read('node_modules/' + font + '/' + weight + '.css')).join('\n'));

// Cùng một đường dẫn theo phiên bản cho cả tập tin chính và các import tương đối.
const digest = createHash('sha256');
for (const dir of ['dist/assets/js', 'dist/assets/css']) {
    for (const file of readdirSync(dir, {recursive: true}).sort()) {
        if (/\.(js|css)$/.test(file)) digest.update(file).update(readFileSync(resolve(dir, file)));
    }
}
const revision = digest.digest('hex').slice(0, 16);
// Tách phiên bản thư viện để thay đổi mã trang không làm tải lại phông chữ.
const vendorHash = createHash('sha256');
for (const file of readdirSync('dist/assets/vendor', {recursive: true, withFileTypes: true})
    .filter(entry => entry.isFile()).map(entry => resolve(entry.parentPath, entry.name)).sort()) {
    vendorHash.update(file).update(readFileSync(file));
}
const vendorRevision = vendorHash.digest('hex').slice(0, 16);
const routes = [];
const pages = JSON.parse(read('src/pages.json'));

function render(template, values) {
    return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
        if (values[key] === undefined) throw new Error('Missing template value ' + key);
        return values[key];
    });
}

for (const page of pages) {
    const { group, name, route, styles, scripts } = page;
    const file = 'pages/' + group + '/' + name + '.html';
    const content = render(read('src/' + file), {
        delivery_map: render(read('src/components/delivery-map.html'), {
            address_input: name === 'account' ? 'prof-address' : 'address'
        })
    });
    const html = render(read('src/layouts/' + (page.layout || group) + '.html'), {
        ...page, content,
        styles: styles.map(src => `<link rel="stylesheet" href="${src}">`).join('\n'),
        scripts: scripts.map(src => src.startsWith('/assets/vendor/') || src === '/assets/js/core/qrcode.js'
            ? `<script src="${src}"></script>`
            : `<script type="module" src="${src}"></script>`).join('\n')
    });
    for (const [, asset] of html.matchAll(/(?:src|href)="(\/assets\/[^"?]+)/g)) {
        if (!existsSync('dist' + asset)) throw new Error(file + ' requires ' + asset);
    }
    mkdirSync('dist/pages/' + group, { recursive: true });
    const versioned = html
        .replace(/((?:src|href)="\/assets\/)(?=js\/|css\/)/g, `$1v-${revision}/`)
        .replace(/((?:src|href)="\/assets\/)(?=vendor\/)/g, `$1v-${vendorRevision}/`);
    writeFileSync('dist/' + file, versioned);

    const pattern = route.includes(':') ? '~ ^' + route.replace(/:\w+/g, '[^/]+') + '$' : '= ' + route;
    const guard = group === 'admin' ? 'auth_request /_admin_access; error_page 401 = @login; ' : '';
    routes.push(`location ${pattern} { ${guard}add_header Cache-Control no-store; try_files /${file} =404; }`);
}
writeFileSync('dist/routes.conf', routes.join('\n') + '\n');
console.log('Generated ' + pages.length + ' HTML pages and Nginx routes');
