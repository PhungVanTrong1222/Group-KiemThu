import { productCard, showLoadingSkeleton } from '../components/product-card.js';
import { showLoadError } from '../core/ui.js';
import { Utils } from '../core/utils.js';
import { CatalogService } from '../services/catalogService.js';

document.addEventListener('DOMContentLoaded', function () {
    CatalogApp.init();
});

const CatalogApp = {
    // Trạng thái bộ lọc
    filters: {
        q: '',
        category: '',
        brand: '',
        min_price: '',
        max_price: '',
        on_sale: '',
        sort: 'newest',
        page: 1,
        page_size: 12
    },

    categories: [],
    requestNumber: 0,

    init() {
        this.parseUrlParams();
        this.updateUrl(true);
        this.bindEvents();
        window.addEventListener('popstate', () => {
            this.parseUrlParams();
            this.fetchProducts();
        });
        this.fetchProducts();
    },

    // 1. Đọc params từ URL
    parseUrlParams() {
        const urlParams = new URLSearchParams(location.search);

        this.filters.q = urlParams.get('q') || '';
        this.filters.category = urlParams.get('category') || '';
        this.filters.brand = urlParams.get('brand') || '';
        this.filters.min_price = urlParams.get('min_price') || '';
        this.filters.max_price = urlParams.get('max_price') || '';
        this.filters.on_sale = urlParams.get('on_sale') || (urlParams.get('sale') === '1' ? '1' : '');
        this.filters.sort = urlParams.get('sort') || 'newest';
        const page = Number(urlParams.get('page'));
        this.filters.page = Number.isSafeInteger(page) && page > 0 ? page : 1;

        // Đồng bộ lên UI ban đầu
        const keywordInput = document.getElementById('header-search-input');
        if (keywordInput) keywordInput.value = this.filters.q;

        const minInput = document.getElementById('minPriceInput');
        if (minInput) minInput.value = this.filters.min_price;

        const maxInput = document.getElementById('maxPriceInput');
        if (maxInput) maxInput.value = this.filters.max_price;

        const onSaleCheckbox = document.getElementById('filterOnSale');
        if (onSaleCheckbox) onSaleCheckbox.checked = this.filters.on_sale === '1';

        const sortSelect = document.getElementById('sortSelect');
        if (sortSelect) sortSelect.value = this.filters.sort;

        // Highlight brand chip
        this.updateBrandChipsUI();

        // Highlight quick price pills
        this.updateQuickPriceUI();
    },

    // 2. Cập nhật query param lên URL
    updateUrl(replace = false) {
        const params = new URLSearchParams();

        if (this.filters.q) params.set('q', this.filters.q);
        if (this.filters.category) params.set('category', this.filters.category);
        if (this.filters.brand) params.set('brand', this.filters.brand);
        if (this.filters.min_price) params.set('min_price', this.filters.min_price);
        if (this.filters.max_price) params.set('max_price', this.filters.max_price);
        if (this.filters.on_sale === '1') params.set('on_sale', '1');
        if (this.filters.sort && this.filters.sort !== 'newest') params.set('sort', this.filters.sort);
        if (this.filters.page && this.filters.page > 1) params.set('page', this.filters.page);

        const newUrl = `${location.pathname}${params.toString() ? '?' + params.toString() : ''}`;
        if (newUrl !== location.pathname + location.search) {
            if (replace) history.replaceState(null, '', newUrl);
            else history.pushState(null, '', newUrl);
        }
    },

    // Các lựa chọn khớp với toàn bộ kết quả, kể cả sản phẩm trên trang khác.
    renderFilterOptions({categories, brands}) {
        const {category, brand} = this.filters;
        const radios = document.getElementById('categoryFilterList');
        const chips = document.getElementById('brandFilterList');
        const focus = document.activeElement;
        const brandFocused = chips.contains(focus);
        const selected = this.categories.find(item => item.slug === category);
        this.categories = [...categories];
        if (category && !categories.some(item => item.slug === category)) {
            this.categories.push(selected || {slug: category, name: category});
        }
        const choices = [{slug: '', name: 'Tất cả danh mục'}, ...this.categories];
        radios.replaceChildren(...choices.map(item => {
            const label = document.createElement('label');
            label.className = 'filter-radio-item';
            const input = document.createElement('input');
            Object.assign(input, {type: 'radio', name: 'categoryFilter', value: item.slug, checked: item.slug === category});
            label.append(input, item.name);
            return label;
        }));

        const options = new Set(['', ...brands, brand]);
        chips.replaceChildren(...Array.from(options, value => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'filter-chip';
            button.dataset.brand = value;
            button.textContent = value || 'Tất cả';
            return button;
        }));
        this.updateBrandChipsUI();
        this.updateBreadcrumb();
        this.renderActiveFilterChips();
        if (focus?.name === 'categoryFilter') radios.querySelector(':checked')?.focus({preventScroll: true});
        if (brandFocused) {
            chips.querySelector('.active')?.focus({preventScroll: true});
        }
    },

    hasFilters() {
        const f = this.filters;
        return Boolean(f.category || f.brand || f.min_price || f.max_price || f.on_sale === '1');
    },

    priceEdited() {
        return ['min', 'max'].some(key => {
            const field = document.getElementById(key + 'PriceInput');
            return field.validity.badInput || field.value !== this.filters[key + '_price'];
        });
    },

    updateFilterActions() {
        const pending = this.priceEdited();
        document.getElementById('clearFiltersBtn').disabled = !pending && !this.hasFilters();
        document.getElementById('closeFilters').textContent = pending
            ? 'Áp dụng giá và xem kết quả'
            : this.resultCount == null ? 'Xem kết quả' : `Xem kết quả (${this.resultCount})`;
    },

    async fetchProducts() {
        const request = ++this.requestNumber;
        const grid = document.getElementById('productsGrid');
        const emptyState = document.getElementById('emptyState');
        const countEl = document.getElementById('resultsCount');
        const paginationBar = document.getElementById('paginationBar');

        if (!grid) return;

        this.pendingProducts?.abort();
        this.pendingProducts = new AbortController();
        grid.style.display = 'grid';
        emptyState.style.display = 'none';
        paginationBar.replaceChildren();
        countEl.textContent = 'Đang tải…';
        this.resultCount = null;
        this.updateFilterActions();
        showLoadingSkeleton(grid, 8);
        this.updateBreadcrumb();
        this.renderActiveFilterChips();
        this.updateUrl();

        try {
            const apiParams = {
                include_filters: 1,
                page: this.filters.page,
                page_size: this.filters.page_size,
                sort: this.filters.sort
            };

            if (this.filters.q) apiParams.q = this.filters.q;
            if (this.filters.category) apiParams.category = this.filters.category;
            if (this.filters.brand) apiParams.brand = this.filters.brand;
            if (this.filters.min_price) apiParams.min_price = this.filters.min_price;
            if (this.filters.max_price) apiParams.max_price = this.filters.max_price;
            if (this.filters.on_sale === '1') apiParams.on_sale = 1;

            const result = await CatalogService.getProducts(apiParams, {signal: this.pendingProducts.signal});
            if (request !== this.requestNumber) return;

            if (!result?.success || !Array.isArray(result.data)) throw new Error('Danh sách sản phẩm không hợp lệ.');
            const products = result.data;
            const meta = result.meta;

            if (this.filters.page > 1 && this.filters.page > meta.total_pages) {
                this.filters.page = Math.max(1, meta.total_pages);
                this.updateUrl(true);
                return this.fetchProducts();
            }
            this.renderFilterOptions(meta.filters);
            if (countEl) {
                countEl.textContent = `${meta.total} sản phẩm`;
                this.resultCount = meta.total;
                this.updateFilterActions();
            }

            if (!products.length) {
                grid.style.display = 'none';
                document.getElementById('btnResetEmptyFilters').textContent = this.hasFilters()
                    ? 'Xóa bộ lọc' : 'Xem tất cả sản phẩm';
                emptyState.style.display = 'block';
                if (paginationBar) paginationBar.innerHTML = '';
            } else {
                grid.style.display = 'grid';
                if (emptyState) emptyState.style.display = 'none';
                this.renderProductCards(products);
                this.renderPagination(meta);
            }
        } catch (err) {
            if (request !== this.requestNumber) return;
            console.error('Lỗi khi lấy danh sách sản phẩm:', err);
            countEl.textContent = '';
            showLoadError(grid, 'Không tải được danh sách sản phẩm.', () => this.fetchProducts());
        }
    },

    // 5. Render thẻ sản phẩm
    renderProductCards(products) {
        const grid = document.getElementById('productsGrid');
        if (!grid) return;

        grid.innerHTML = products.map(item => productCard(item)).join('');
    },

    // 6. Render phân trang
    renderPagination(meta) {
        const bar = document.getElementById('paginationBar');
        if (!bar) return;

        const totalPages = meta.total_pages || Math.ceil((meta.total || 0) / this.filters.page_size) || 1;
        const currentPage = meta.page || this.filters.page || 1;

        if (totalPages <= 1) {
            bar.innerHTML = '';
            return;
        }

        let html = '';

        // Nút Trước
        html += `
            <button type="button" aria-label="Trang trước" class="pagination-btn" ${currentPage <= 1 ? 'disabled' : ''} data-page="${currentPage - 1}">
                <i class="fa-solid fa-chevron-left"></i>
            </button>
        `;

        // Tạo danh sách trang thông minh
        const pages = [];
        for (let i = 1; i <= totalPages; i++) {
            if (i === 1 || i === totalPages || (i >= currentPage - 2 && i <= currentPage + 2)) {
                pages.push(i);
            } else if (pages[pages.length - 1] !== '...') {
                pages.push('...');
            }
        }

        pages.forEach(p => {
            if (p === '...') {
                html += `<span class="pagination-dots">...</span>`;
            } else {
                html += `
                    <button type="button" class="pagination-btn ${p === currentPage ? 'active' : ''}" ${p === currentPage ? 'aria-current="page"' : ''} data-page="${p}">
                        ${p}
                    </button>
                `;
            }
        });

        // Nút Sau
        html += `
            <button type="button" aria-label="Trang sau" class="pagination-btn" ${currentPage >= totalPages ? 'disabled' : ''} data-page="${currentPage + 1}">
                <i class="fa-solid fa-chevron-right"></i>
            </button>
        `;

        bar.innerHTML = html;

        // Gắn sự kiện click trang
        bar.querySelectorAll('.pagination-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const targetPage = parseInt(btn.getAttribute('data-page'), 10);
                if (targetPage && targetPage !== currentPage) {
                    this.filters.page = targetPage;
                    this.fetchProducts();
                    document.getElementById('catalogTitle').focus({preventScroll: true});
                    window.scrollTo({top: 0});
                }
            });
        });
    },

    // 7. Render Active Filter Chips
    renderActiveFilterChips() {
        const bar = document.getElementById('activeFiltersBar');
        const list = document.getElementById('activeChipsList');
        if (!bar || !list) return;

        const chips = [];

        if (this.filters.q) {
            chips.push({type: 'q', label: 'Bỏ từ khóa tìm kiếm'});
        }

        if (this.filters.category) {
            const catObj = this.categories.find(c => c.slug === this.filters.category);
            chips.push({
                type: 'category',
                label: `Danh mục: ${catObj ? catObj.name : this.filters.category}`
            });
        }

        if (this.filters.brand) {
            chips.push({
                type: 'brand',
                label: `Thương hiệu: ${this.filters.brand}`
            });
        }

        if (this.filters.min_price || this.filters.max_price) {
            let priceLabel = 'Giá: ';
            if (this.filters.min_price && this.filters.max_price) {
                priceLabel += `${Utils.formatPrice(this.filters.min_price)} - ${Utils.formatPrice(this.filters.max_price)}`;
            } else if (this.filters.min_price) {
                priceLabel += `Từ ${Utils.formatPrice(this.filters.min_price)}`;
            } else {
                priceLabel += `Đến ${Utils.formatPrice(this.filters.max_price)}`;
            }
            chips.push({ type: 'price', label: priceLabel });
        }

        if (this.filters.on_sale === '1') {
            chips.push({ type: 'on_sale', label: 'Đang giảm giá' });
        }

        if (!chips.length) {
            bar.style.display = 'none';
            list.innerHTML = '';
            return;
        }

        bar.style.display = 'flex';
        list.innerHTML = chips.map(({type, label}) => `
            <button type="button" class="active-chip active-chip-remove" data-type="${type}"
                aria-label="${type === 'q' ? '' : 'Bỏ lọc '}${Utils.escapeHtml(label)}">
                ${Utils.escapeHtml(label)} <i class="fa-solid fa-xmark" aria-hidden="true"></i>
            </button>
        `).join('');

        // Bắt sự kiện xóa từng chip
        list.querySelectorAll('.active-chip-remove').forEach(icon => {
            icon.addEventListener('click', () => {
                const type = icon.getAttribute('data-type');
                this.removeFilter(type);
                document.getElementById('catalogTitle').focus({preventScroll: true});
            });
        });
    },

    removeFilter(type) {
        if (type === 'q') {
            this.filters.q = '';
            const el = document.getElementById('header-search-input');
            if (el) el.value = '';
        } else if (type === 'category') {
            this.filters.category = '';
            const radio = document.querySelector('input[name="categoryFilter"][value=""]');
            if (radio) radio.checked = true;
            this.updateBreadcrumb();
        } else if (type === 'brand') {
            this.filters.brand = '';
            this.updateBrandChipsUI();
        } else if (type === 'price') {
            this.filters.min_price = '';
            this.filters.max_price = '';
            const minEl = document.getElementById('minPriceInput');
            const maxEl = document.getElementById('maxPriceInput');
            if (minEl) minEl.value = '';
            if (maxEl) maxEl.value = '';
            this.updateQuickPriceUI();
        } else if (type === 'on_sale') {
            this.filters.on_sale = '';
            const el = document.getElementById('filterOnSale');
            if (el) el.checked = false;
        }

        this.filters.page = 1;
        this.fetchProducts();
    },

    resetAllFilters() {
        this.filters.category = '';
        this.filters.brand = '';
        this.filters.min_price = '';
        this.filters.max_price = '';
        this.filters.on_sale = '';
        this.filters.sort = 'newest';
        this.filters.page = 1;

        // Reset UI
        const keywordInput = document.getElementById('header-search-input');
        if (keywordInput) keywordInput.value = this.filters.q;

        const minInput = document.getElementById('minPriceInput');
        if (minInput) minInput.value = '';

        const maxInput = document.getElementById('maxPriceInput');
        if (maxInput) maxInput.value = '';

        const onSaleCheckbox = document.getElementById('filterOnSale');
        if (onSaleCheckbox) onSaleCheckbox.checked = false;

        const sortSelect = document.getElementById('sortSelect');
        if (sortSelect) sortSelect.value = 'newest';

        const defaultRadio = document.querySelector('input[name="categoryFilter"][value=""]');
        if (defaultRadio) defaultRadio.checked = true;

        this.updateBrandChipsUI();
        this.updateQuickPriceUI();
        this.updateBreadcrumb();

        this.fetchProducts();
    },

    // 8. Lắng nghe các sự kiện
    bindEvents() {
        // Xóa từ khóa vẫn giữ các bộ lọc.
        const input = document.getElementById('header-search-input');
        input?.addEventListener('search', () => {
            if (!input.value && this.filters.q) this.removeFilter('q');
        });
        input?.form?.addEventListener('submit', event => {
            const keyword = input.value.trim();
            if (keyword && keyword !== this.filters.q) return;
            event.preventDefault();
            this.filters.q = keyword;
            document.getElementById('catalogTitle').focus({preventScroll: true});
            window.scrollTo({top: 0});
            this.filters.page = 1;
            this.fetchProducts();
        });

        // Chọn danh mục
        const catContainer = document.getElementById('categoryFilterList');
        if (catContainer) {
            catContainer.addEventListener('change', (e) => {
                if (e.target && e.target.name === 'categoryFilter') {
                    this.filters.category = e.target.value;
                    this.filters.page = 1;
                    this.updateBreadcrumb();
                    this.fetchProducts();
                }
            });
        }

        // Chọn thương hiệu
        const brandContainer = document.getElementById('brandFilterList');
        if (brandContainer) {
            brandContainer.addEventListener('click', (e) => {
                const chip = e.target.closest('.filter-chip');
                if (chip) {
                    this.filters.brand = chip.getAttribute('data-brand') || '';
                    this.filters.page = 1;
                    this.updateBrandChipsUI();
                    this.fetchProducts();
                }
            });
        }

        // Quick price pills
        document.querySelectorAll('.price-pill').forEach(pill => {
            pill.addEventListener('click', () => {
                const min = pill.getAttribute('data-min');
                const max = pill.getAttribute('data-max');

                this.filters.min_price = min;
                this.filters.max_price = max;

                const minInput = document.getElementById('minPriceInput');
                const maxInput = document.getElementById('maxPriceInput');
                if (minInput) minInput.value = min;
                if (maxInput) maxInput.value = max;

                this.updateQuickPriceUI();
                this.filters.page = 1;
                this.fetchProducts();
            });
        });

        // Áp dụng giá tùy chỉnh
        const applyPriceBtn = document.getElementById('applyPriceBtn');
        if (applyPriceBtn) {
            document.querySelectorAll('.price-inputs input').forEach(field => {
                field.addEventListener('input', () => this.updateFilterActions());
                field.addEventListener('keydown', event => {
                    if (event.key === 'Enter' && !event.isComposing) {
                        event.preventDefault();
                        applyPriceBtn.click();
                    }
                });
            });
            applyPriceBtn.addEventListener('click', () => {
                const minInput = document.getElementById('minPriceInput');
                const maxInput = document.getElementById('maxPriceInput');

                if (minInput.value && maxInput.value && Number(minInput.value) > Number(maxInput.value)) {
                    maxInput.setCustomValidity('Giá tối đa phải lớn hơn hoặc bằng giá tối thiểu.');
                    maxInput.reportValidity();
                    maxInput.setCustomValidity('');
                    return;
                }
                if (!minInput.reportValidity() || !maxInput.reportValidity()) return;
                this.filters.min_price = minInput ? minInput.value.trim() : '';
                this.filters.max_price = maxInput ? maxInput.value.trim() : '';
                this.filters.page = 1;

                this.updateQuickPriceUI();
                this.fetchProducts();
            });
        }

        // Checkbox hàng giảm giá
        const onSaleCheckbox = document.getElementById('filterOnSale');
        if (onSaleCheckbox) {
            onSaleCheckbox.addEventListener('change', (e) => {
                this.filters.on_sale = e.target.checked ? '1' : '';
                this.filters.page = 1;
                this.fetchProducts();
            });
        }

        // Sắp xếp
        const sortSelect = document.getElementById('sortSelect');
        if (sortSelect) {
            sortSelect.addEventListener('change', (e) => {
                this.filters.sort = e.target.value;
                this.filters.page = 1;
                this.fetchProducts();
            });
        }

        // Nút Xóa bộ lọc
        const clearBtn = document.getElementById('clearFiltersBtn');
        if (clearBtn) {
            clearBtn.addEventListener('click', () => this.resetAllFilters());
        }

        const resetEmptyBtn = document.getElementById('btnResetEmptyFilters');
        if (resetEmptyBtn) {
            resetEmptyBtn.addEventListener('click', () => {
                if (!this.hasFilters()) this.filters.q = '';
                this.resetAllFilters();
            });
        }

        // Dùng cùng bộ lọc cho thanh bên desktop và hộp thoại trên điện thoại.
        const toggle = document.getElementById('toggleMobileFilterBtn');
        const dialog = document.getElementById('filterDialog');
        const sidebar = document.getElementById('catalogSidebar');
        const layout = sidebar.parentElement;
        const mobile = matchMedia('(max-width: 992px)');
        toggle.onclick = () => {
            dialog.append(sidebar);
            dialog.showModal();
            toggle.setAttribute('aria-expanded', 'true');
            sidebar.focus({preventScroll: true});
            dialog.scrollTop = 0;
        };
        document.getElementById('closeFilters').onclick = () => {
            if (this.priceEdited()) {
                applyPriceBtn.click();
                if (this.priceEdited()) return;
            }
            dialog.close();
            document.getElementById('catalogTitle').scrollIntoView({block: 'start'});
        };
        sidebar.querySelector('.filter-dismiss').onclick = () => dialog.close();
        dialog.onclick = event => {
            if (event.target === dialog) dialog.close();
        };
        dialog.onclose = () => {
            // Discard only the price draft when dismissing without applying.
            document.getElementById('minPriceInput').value = this.filters.min_price;
            document.getElementById('maxPriceInput').value = this.filters.max_price;
            this.updateFilterActions();
            layout.prepend(sidebar);
            toggle.setAttribute('aria-expanded', 'false');
            if (mobile.matches) toggle.focus({preventScroll: true});
        };
        mobile.addEventListener('change', () => {
            if (dialog.open) dialog.close();
        });
    },

    // UI Helpers
    updateBrandChipsUI() {
        document.querySelectorAll('#brandFilterList .filter-chip').forEach(chip => {
            const b = chip.getAttribute('data-brand') || '';
            chip.classList.toggle('active', b === this.filters.brand);
            chip.setAttribute('aria-pressed', String(b === this.filters.brand));
        });
    },

    updateQuickPriceUI() {
        document.querySelectorAll('.price-pill').forEach(pill => {
            const min = pill.getAttribute('data-min') || '';
            const max = pill.getAttribute('data-max') || '';
            const isActive = (min === (this.filters.min_price || '') && max === (this.filters.max_price || ''));
            pill.classList.toggle('active', isActive);
            pill.setAttribute('aria-pressed', String(isActive));
        });
    },

    updateBreadcrumb() {
        const wrap = document.getElementById('breadcrumbCategory');
        const nameEl = document.getElementById('breadcrumbCategoryName');
        if (!wrap || !nameEl) return;
        const {q, category, on_sale} = this.filters;
        const categoryName = this.categories.find(item => item.slug === category)?.name;
        const title = q ? 'Kết quả cho “' + q + '”' : categoryName ||
            (on_sale === '1' ? 'Sản phẩm giảm giá' : 'Tất cả sản phẩm');
        document.getElementById('catalogTitle').textContent = title;
        document.title = title + ' - TechShop';

        if (this.filters.category) {
            const cat = this.categories.find(c => c.slug === this.filters.category);
            nameEl.textContent = cat ? cat.name : this.filters.category;
            wrap.style.display = 'inline';
        } else {
            wrap.style.display = 'none';
        }
    },

};
