import { CatalogService } from '../services/catalogService.js';
import { Utils } from './utils.js';

document.addEventListener('DOMContentLoaded', function () {
    const form = document.querySelector('.search-bar');
    const input = document.getElementById('header-search-input');
    const panel = document.getElementById('header-ai-suggestions');
    if (!form || !input || !panel) return;

    const compact = matchMedia('(max-width: 1199.98px)');
    const fullHint = input.placeholder;
    const updateHint = () => { input.placeholder = compact.matches ? 'Tìm sản phẩm…' : fullHint; };
    compact.addEventListener('change', updateHint);
    updateHint();

    let timer = null;
    let requestController = null;

    const {escapeHtml: escape, formatPrice: price} = Utils;
    const close = function () {
        clearTimeout(timer);
        requestController?.abort();
        panel.hidden = true;
        panel.innerHTML = '';
        input.setAttribute('aria-expanded', 'false');
    };

    const render = function (query, data) {
        const items = data.items || [];
        if (!items.length) {
            close();
            return;
        }

        const cards = items.map(function (product) {
            const image = product.primary_image
                ? '<img src="' + escape(product.primary_image) + '" alt="" loading="lazy">'
                : '<i class="fa-solid fa-box"></i>';
            return '<a class="header-ai-item" href="/products/' + encodeURIComponent(product.slug) + '">' +
                '<span class="header-ai-image">' + image + '</span>' +
                '<span class="header-ai-content"><strong>' + escape(product.name) + '</strong>' +
                '<small>' + escape(product.brand || '') + '</small>' +
                '<b>' + price(product.min_price) + '</b></span>' +
                '<i class="fa-solid fa-chevron-right"></i></a>';
        }).join('');

        panel.innerHTML = '<div class="header-ai-heading"><span>Gợi ý sản phẩm</span>' +
            '</div>' +
            '<div class="header-ai-list">' + cards + '</div>' +
            '<a class="header-ai-all-results" href="/products?q=' + encodeURIComponent(query) + '">Xem toàn bộ kết quả <i class="fa-solid fa-arrow-right"></i></a>';
        panel.hidden = false;
        input.setAttribute('aria-expanded', 'true');
    };

    const load = async function () {
        const query = input.value.trim();
        if (query.length < 2 || query.length > 255) {
            close();
            return;
        }

        if (requestController) requestController.abort();
        const controller = new AbortController();
        requestController = controller;

        try {
            const payload = await CatalogService.suggest(query, controller.signal);
            if (controller.signal.aborted || !payload.success || input.value.trim() !== query || document.activeElement !== input) return;
            render(query, payload.data);
        } catch (error) {
            if (!controller.signal.aborted && error.name !== 'AbortError') close();
        }
    };

    input.addEventListener('input', function () {
        close();
        timer = window.setTimeout(load, 240);
    });

    input.addEventListener('focus', function () {
        if (panel.hidden && input.value.trim().length >= 2) load();
    });

    form.addEventListener('submit', close);
    form.addEventListener('focusout', event => {
        if (event.relatedTarget && !form.contains(event.relatedTarget)) close();
    });
    form.addEventListener('keydown', event => {
        if (panel.hidden) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            input.focus();
            close();
            return;
        }
        if (!['ArrowDown', 'ArrowUp'].includes(event.key) || event.isComposing) return;
        event.preventDefault();
        const choices = [input, ...panel.querySelectorAll('a')];
        const step = event.key === 'ArrowDown' ? 1 : -1;
        const index = Math.max(0, choices.indexOf(event.target));
        choices[(index + step + choices.length) % choices.length].focus();
    });

    document.addEventListener('click', function (event) {
        if (!form.contains(event.target)) close();
    });

});
