import { productCard, showLoadingSkeleton } from '../components/product-card.js';
import { Utils } from '../core/utils.js';
import { HomeCampaigns } from '../config/home-campaigns.js';
import { CatalogService } from '../services/catalogService.js';

import { bindImageSwipe } from '../core/ui.js';

const hero = document.querySelector('.spotlight');
const categoryGrid = document.getElementById('categoryGrid');
const errorNotice = document.getElementById('home-load-error');
errorNotice.querySelector('button').onclick = () => location.reload();

async function campaignModel(config) {
    const {data} = await CatalogService.getProductDetail(config.slug);
    const image = data.images.find(item => item.is_primary)?.url || data.images[0]?.url;
    const offers = data.variants.filter(item => item.in_stock && Number(item.effective_price) > 0)
        .sort((a, b) => a.effective_price - b.effective_price);
    if (!image || !offers.length) return null;
    return {...config, name: data.name, offer: offers[0], hasOptions: offers.length > 1, image};
}

async function setupSpotlight() {
    const controls = hero.querySelector('.spotlight-controls');
    const dots = controls.querySelector('.spotlight-dots');
    const visual = hero.querySelector('.spotlight-visual');
    const category = hero.querySelector('.spotlight-category');
    const slides = [];
    let active = 0;

    function show(index) {
        active = (index + slides.length) % slides.length;
        const slide = slides[active];
        const {offer} = slide;
        hero.dataset.theme = slide.theme;
        hero.setAttribute('aria-busy', 'false');
        hero.querySelector('h1').textContent = slide.name;
        category.textContent = slide.label;
        category.href = '/products?category=' + encodeURIComponent(slide.category);
        const price = hero.querySelector('.spotlight-price');
        price.textContent = (slide.hasOptions ? 'Từ ' : '') + Utils.formatPrice(offer.effective_price);
        if (Number(offer.price) > Number(offer.effective_price)) {
            const original = document.createElement('del');
            original.textContent = Utils.formatPrice(offer.price);
            price.append(original);
        }
        visual.href = hero.querySelector('.spotlight-link').href = '/products/' + encodeURIComponent(slide.slug)
            + '?variant=' + encodeURIComponent(offer.id);
        const img = new Image();
        img.alt = '';
        img.fetchPriority = 'high';
        img.src = slide.image;
        visual.replaceChildren(img);
        Array.from(dots.children).forEach((dot, i) => dot.setAttribute('aria-current', String(i === active)));
    }

    bindImageSwipe(hero, step => {
        if (slides.length > 1) show(active + step);
    });
    controls.firstElementChild.onclick = () => show(active - 1);
    controls.lastElementChild.onclick = () => show(active + 1);
    // Giữ thứ tự ưu tiên khi các yêu cầu hoàn tất ở thời điểm khác nhau.
    const requests = HomeCampaigns.map(config => campaignModel(config).catch(() => null));
    for (const request of requests) {
        const slide = await request;
        if (!slide) continue;
        const index = slides.push(slide) - 1;
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.setAttribute('aria-label', slide.name);
        dot.onclick = () => show(index);
        dots.append(dot);
        if (!index) show(0);
        controls.hidden = slides.length < 2;
    }
    hero.hidden = !slides.length;
}

async function loadCategories() {
    const images = {
        'dien-thoai': 'jpg', laptop: 'jpg', 'may-tinh-bang': 'jpg', 'phu-kien': 'webp',
        'dong-ho-thong-minh': 'jpg', 'am-thanh': 'webp', 'man-hinh': 'jpg',
    };
    try {
        const {data} = await CatalogService.getCategories();
        categoryGrid.innerHTML = [...data, {name:'Tất cả', slug:''}].map(({name, slug}) => {
            const url = slug ? '/products?category=' + encodeURIComponent(slug) : '/products';
            const icon = Object.hasOwn(images, slug)
                ? '<img src="/assets/images/categories/' + slug + '.' + images[slug] + '" alt="">'
                : '<i class="bi bi-grid" aria-hidden="true"></i>';
            const label = name === 'Đồng hồ thông minh' ? 'Đồng hồ' : name;
            return '<a href="' + url + '"><span>' + icon + '</span>' + Utils.escapeHtml(label) + '</a>';
        }).join('');
    } catch {
        categoryGrid.hidden = true;
        errorNotice.hidden = false;
    }
}

async function collection(id, params) {
    const grid = document.getElementById(id + 'Grid');
    showLoadingSkeleton(grid, 8);
    // Ưu tiên phần đầu trang, tải sẵn các nhóm bên dưới khi sắp cuộn tới.
    if (id !== 'flashSale' && 'IntersectionObserver' in window) {
        await new Promise(resolve => {
            const observer = new IntersectionObserver(entries => {
                if (!entries.some(entry => entry.isIntersecting)) return;
                observer.disconnect();
                resolve();
            }, {rootMargin: '600px 0px'});
            observer.observe(grid);
        });
    }
    try {
        const {data} = await CatalogService.getProducts({...params, page_size: 8});
        grid.closest('section').hidden = !data.length;
        grid.innerHTML = data.map(item => productCard(item)).join('');
    } catch {
        grid.closest('section').hidden = true;
        errorNotice.hidden = false;
    }
}

categoryGrid.innerHTML = '<span aria-hidden="true"></span>'.repeat(8);
setupSpotlight();
loadCategories();
collection('flashSale', {on_sale: 1});
collection('newProducts', {sort: 'newest'});
collection('premiumProducts', {sort: 'price_desc'});
