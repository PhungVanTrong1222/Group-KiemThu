import { showLoadError, bindImageSwipe } from '../core/ui.js';
import { productCard } from '../components/product-card.js';
import { Utils } from '../core/utils.js';
import { AppAuth } from '../core/auth.js';
import { SHOP_LIMITS } from '../config/shop.js';
import { CartService } from '../services/cartService.js';
import { CatalogService } from '../services/catalogService.js';
import { FavoriteService } from '../services/favoriteService.js';

document.addEventListener('DOMContentLoaded', function () {
    ProductDetailApp.init();
});

const ProductDetailApp = {
    slug: '',
    product: null,
    selectedVariant: null,
    allImages: [],

    init() {
        const pageEl = document.getElementById('productDetailPage');
        if (!pageEl) return;

        // Lấy slug từ data attribute hoặc pathname
        this.slug = pageEl.getAttribute('data-slug');
        if (!this.slug) {
            const parts = location.pathname.split('/').filter(Boolean);
            this.slug = parts[parts.length - 1] || '';
        }

        if (!this.slug) {
            this.showError();
            return;
        }

        this.bindEvents();
        this.loadProductDetail();
    },

    // 1. Tải chi tiết sản phẩm từ API
    async loadProductDetail() {
        const loadingEl = document.getElementById('detailLoadingState');
        const containerEl = document.getElementById('detailContainer');
        const errorEl = document.getElementById('detailErrorState');

        try {
            const res = await CatalogService.getProductDetail(this.slug);

            if (!res || !res.success || !res.data) {
                this.showError();
                return;
            }

            this.product = res.data;

            if (loadingEl) loadingEl.style.display = 'none';
            if (errorEl) errorEl.style.display = 'none';
            if (containerEl) containerEl.style.display = 'block';

            this.renderProductInfo();
            this.setupGallery();
            this.setupVariants();
            this.renderSpecifications();
            this.loadRelatedProducts();
        } catch (err) {
            console.error('Lỗi khi tải chi tiết sản phẩm:', err);
            this.showError();
            if (err.status !== 404) showLoadError(errorEl, 'Không tải được thông tin sản phẩm.', () => location.reload());
        }
    },

    showError() {
        const loadingEl = document.getElementById('detailLoadingState');
        const containerEl = document.getElementById('detailContainer');
        const errorEl = document.getElementById('detailErrorState');

        if (loadingEl) loadingEl.style.display = 'none';
        if (containerEl) containerEl.style.display = 'none';
        if (errorEl) errorEl.style.display = 'block';
    },

    // 2. Điền thông tin cơ bản
    renderProductInfo() {
        const p = this.product;

        document.title = `${p.name} - TechShop`;

        // Breadcrumb
        const bcCategoryLink = document.getElementById('bcCategoryLink');
        const bcProductName = document.getElementById('bcProductName');
        if (bcCategoryLink && p.category) {
            bcCategoryLink.textContent = p.category.name;
            bcCategoryLink.href = `/products?category=${encodeURIComponent(p.category.slug)}`;
        }
        if (bcProductName) {
            bcProductName.textContent = p.name;
        }

        // Title & Brand
        const titleEl = document.getElementById('productTitle');
        const brandEl = document.getElementById('productBrand');
        if (titleEl) titleEl.textContent = p.name;
        if (brandEl) {
            if (p.brand) {
                brandEl.textContent = p.brand;
                brandEl.style.display = 'inline-block';
            } else {
                brandEl.style.display = 'none';
            }
        }

        // Description
        const descEl = document.getElementById('productDescription');
        if (descEl) {
            descEl.textContent = p.description || 'Chưa có thông tin mô tả chi tiết cho sản phẩm này.';
        }
    },

    // 3. Cài đặt Thư viện ảnh (Gallery)
    setupGallery() {
        const mainImg = document.getElementById('mainProductImage');
        const track = document.getElementById('thumbnailsTrack');
        if (!mainImg || !track) return;

        // Tập hợp tất cả ảnh (product images + variant images)
        const imagesList = [];

        if (Array.isArray(this.product.images) && this.product.images.length > 0) {
            this.product.images.forEach(img => {
                imagesList.push({
                    url: img.url || img.image_path,
                    is_primary: Boolean(img.is_primary)
                });
            });
        }

        if (Array.isArray(this.product.variants)) {
            this.product.variants.forEach(v => {
                if (Array.isArray(v.images)) {
                    v.images.forEach(vi => {
                        const url = vi.url || vi.image_path;
                        if (!imagesList.some(item => item.url === url)) {
                            imagesList.push({ url, is_primary: false });
                        }
                    });
                }
            });
        }

        // Fallback nếu không có ảnh nào
        if (imagesList.length === 0) {
            imagesList.push({
                url: '/assets/images/placeholder.svg',
                is_primary: true
            });
        }

        this.allImages = imagesList;

        // Chọn ảnh primary hoặc ảnh đầu tiên
        const primaryImg = imagesList.find(img => img.is_primary) || imagesList[0];
        mainImg.alt = this.product.name;
        mainImg.src = primaryImg.url;
        this.bindPhotoViewer(mainImg);

        // Render thumbnails
        if (imagesList.length <= 1) {
            track.style.display = 'none';
            return;
        }

        bindImageSwipe(document.getElementById('openGallery'), step => {
            const current = imagesList.findIndex(image => image.url === mainImg.getAttribute('src'));
            this.setActiveImage(imagesList[(current + step + imagesList.length) % imagesList.length].url);
        });
        track.style.display = 'flex';
        track.innerHTML = imagesList.map((img, idx) => `
            <button type="button" class="thumb-item ${img.url === primaryImg.url ? 'active' : ''}" data-index="${idx}" aria-label="Ảnh sản phẩm ${idx + 1}" aria-pressed="${img.url === primaryImg.url}">
                <img src="${Utils.escapeHtml(img.url)}" alt="" loading="lazy" decoding="async" fetchpriority="low">
            </button>
        `).join('');

        track.querySelectorAll('.thumb-item').forEach(thumb => {
            thumb.addEventListener('click', () => {
                const idx = parseInt(thumb.getAttribute('data-index'), 10);
                this.setActiveImage(imagesList[idx].url);
            });
        });
    },

    bindPhotoViewer(mainImg) {
        const viewer = document.querySelector('.photo-viewer');
        const preview = viewer.querySelector('img');
        const controls = viewer.querySelector('div');
        const images = this.allImages;
        let index = 0;
        const display = position => {
            index = (position + images.length) % images.length;
            preview.src = images[index].url;
            preview.alt = this.product.name + ' · Ảnh ' + (index + 1);
            controls.querySelector('span').textContent = (index + 1) + ' / ' + images.length;
        };
        controls.hidden = images.length < 2;
        if (images.length > 1) bindImageSwipe(preview, step => display(index + step));
        viewer.onclose = () => this.setActiveImage(images[index].url);
        controls.firstElementChild.onclick = () => display(index - 1);
        controls.lastElementChild.onclick = () => display(index + 1);
        viewer.querySelector('.photo-close').onclick = () => viewer.close();
        viewer.onclick = event => {
            if (event.target === viewer) viewer.close();
        };
        viewer.onkeydown = event => {
            if (event.key === 'ArrowLeft') display(index - 1);
            if (event.key === 'ArrowRight') display(index + 1);
        };
        document.getElementById('openGallery').onclick = () => {
            display(Math.max(0, images.findIndex(item => item.url === mainImg.getAttribute('src'))));
            viewer.showModal();
        };
    },

    setActiveImage(url) {
        const mainImg = document.getElementById('mainProductImage');
        const track = document.getElementById('thumbnailsTrack');
        if (mainImg) mainImg.src = url;

        if (track) {
            track.querySelectorAll('.thumb-item').forEach(t => {
                const imgInside = t.querySelector('img');
                const isActive = imgInside && imgInside.getAttribute('src') === url;
                t.classList.toggle('active', isActive);
                t.setAttribute('aria-pressed', String(isActive));
                if (isActive) {
                    const left = t.getBoundingClientRect().left - track.getBoundingClientRect().left;
                    if (left < 0 || left + t.offsetWidth > track.clientWidth) {
                        track.scrollLeft += left - (track.clientWidth - t.offsetWidth) / 2;
                    }
                }
            });
        }
    },

    // 4. Cài đặt danh sách biến thể (Variants)
    setupVariants() {
        const container = document.getElementById('variantSelector');
        const section = document.getElementById('variantSection');
        if (!container) return;

        const variants = this.product.variants || [];
        if (!variants.length) {
            if (section) section.style.display = 'none';
            document.getElementById('selectedStock').textContent = 'Tạm ngừng bán';
            document.querySelector('.action-buttons-group').style.display = 'none';
            document.getElementById('btnAddFavorite').disabled = true;
            document.getElementById('detailQty').disabled = true;
            this.updateQuantityControls();
            return;
        }

        const requested = new URLSearchParams(location.search).get('variant');
        const requestedVariant = variants.find(v => String(v.id) === requested);
        if (requested && !requestedVariant) {
            Utils.showToast('Phiên bản đã chọn không còn bán. Vui lòng kiểm tra phiên bản đang hiển thị.', 'warning');
        }
        const defaultVariant = requestedVariant ||
            [...variants].sort((a,b) => Number(b.quantity > 0) - Number(a.quantity > 0) ||
                (a.sale_price ?? a.price) - (b.sale_price ?? b.price))[0];
        this.favoritesReady = AppAuth.init().then(async () => {
            if (AppAuth.isAuthenticated()) {
                const result = await FavoriteService.getAll();
                this.saved = new Set(result.data.map(item => String(item.variant_id)));
                this.renderFavorite();
            }
        }).catch(() => Utils.showToast('Không thể tải danh sách yêu thích.', 'warning'));
        this.selectVariant(defaultVariant);

    },

    renderOptions(v) {
        const container = document.getElementById('variantSelector');
        const groups = Object.keys(v.options || {});
        if (!container) return;
        document.getElementById('variantSection').hidden = !groups.length;
        if (!groups.length) return;
        const focusedGroup = container.contains(document.activeElement) ? document.activeElement.dataset.group : null;
        container.replaceChildren();
        const variants = this.product.variants;
        for (const [index,group] of groups.entries()) {
            const row = document.createElement('div');
            row.className = 'option-row';
            row.setAttribute('role', 'group');
            row.setAttribute('aria-label', group);
            const title = document.createElement('strong');
            title.textContent = group;
            title.className = 'd-block mb-2';
            row.append(title);
            const candidates = variants.filter(x => groups.slice(0,index).every(key => x.options[key] === v.options[key]));
            for (const value of new Set(candidates.map(x=>x.options[group]))) {
                const matches = candidates.filter(x => x.options[group]===value);
                const button = document.createElement('button');
                button.className = 'variant-pill me-1' + (v.options[group]===value ? ' active' : '');
                button.type = 'button';
                button.setAttribute('aria-pressed', String(v.options[group] === value));
                button.dataset.group = group;
                button.textContent = value;
                const available = matches.some(item => item.quantity > 0);
                if (!available || matches.length === 1) {
                    const detail = document.createElement('small');
                    detail.textContent = available ? Utils.formatPrice(this.unitPrice(matches[0])) : 'Hết hàng';
                    button.append(detail);
                    button.classList.toggle('sold-out', !available);
                }
                button.onclick = () => this.selectVariant(matches.find(x=>groups.slice(index+1).every(key=>x.options[key]===v.options[key])) ||
                    matches.find(x=>x.quantity>0) || matches[0]);
                row.append(button);
            }
            container.append(row);
            if (focusedGroup === group) row.querySelector('.active')?.focus({preventScroll: true});
        }
    },

    unitPrice(variant) {
        return variant.effective_price || variant.sale_price || variant.price;
    },

    // 5. Chọn một biến thể cụ thể
    selectVariant(v) {
        this.selectedVariant = v;
        this.renderOptions(v);
        this.renderFavorite();
        const url = new URL(location.href);
        url.searchParams.set('variant', v.id);
        history.replaceState(null,'',url);

        const nameEl = document.getElementById('selectedVariantName');
        if (nameEl) nameEl.textContent = v.variant_name;

        // SKU
        const skuEl = document.getElementById('selectedSku');
        if (skuEl) skuEl.textContent = v.sku;

        // Giá
        const priceEl = document.getElementById('selectedPrice');
        const originalPriceEl = document.getElementById('selectedOriginalPrice');
        const discountTagEl = document.getElementById('selectedDiscountTag');
        const mainBadgeEl = document.getElementById('mainDiscountBadge');

        const effectivePrice = this.unitPrice(v);
        const hasSale = Boolean(v.sale_price && v.sale_price < v.price);
        const discountPercent = hasSale ? Utils.discountPercent(v.price, v.sale_price) : 0;

        if (priceEl) priceEl.textContent = Utils.formatPrice(effectivePrice);

        if (hasSale && discountPercent > 0) {
            if (originalPriceEl) {
                originalPriceEl.textContent = Utils.formatPrice(v.price);
                originalPriceEl.style.display = 'inline-block';
            }
            if (discountTagEl) {
                discountTagEl.textContent = `Tiết kiệm ${discountPercent}%`;
                discountTagEl.style.display = 'inline-block';
            }
            if (mainBadgeEl) {
                mainBadgeEl.textContent = `-${discountPercent}%`;
                mainBadgeEl.style.display = 'block';
            }
        } else {
            if (originalPriceEl) originalPriceEl.style.display = 'none';
            if (discountTagEl) discountTagEl.style.display = 'none';
            if (mainBadgeEl) mainBadgeEl.style.display = 'none';
        }

        // Tồn kho & Buttons
        const stockEl = document.getElementById('selectedStock');
        const qtyInput = document.getElementById('detailQty');
        const addBtn = document.getElementById('btnAddToCart');
        const buyBtn = document.getElementById('btnBuyNow');

        const isAvailable = (v.quantity > 0);

        if (stockEl) {
            if (isAvailable) {
                stockEl.textContent = `Còn ${v.quantity} sản phẩm`;
                stockEl.className = 'stock-status in-stock';
            } else {
                stockEl.textContent = 'Hết hàng';
                stockEl.className = 'stock-status out-of-stock';
            }
        }

        if (qtyInput) {
            qtyInput.max = isAvailable ? Math.min(SHOP_LIMITS.maxCartQuantity, v.quantity) : 1;
            qtyInput.disabled = !isAvailable;
        }

        if (addBtn && buyBtn) {
            addBtn.disabled = buyBtn.disabled = !isAvailable;
            const label = isAvailable ? 'Thêm vào giỏ hàng' : 'Hết hàng';
            addBtn.querySelector('span').textContent = label;
            addBtn.setAttribute('aria-label', label);
            buyBtn.innerHTML = isAvailable ? '<i class="fa-solid fa-bolt"></i> Mua ngay' : 'Tạm hết hàng';
        }

        this.updateQuantityControls();

        // Nếu biến thể có ảnh riêng, chuyển ảnh chính sang ảnh đó
        if (Array.isArray(v.images) && v.images.length > 0) {
            const vImgUrl = v.images[0].url || v.images[0].image_path;
            if (vImgUrl) {
                this.setActiveImage(vImgUrl);
            }
        } else {
            const image = this.product.images?.find(img=>img.is_primary) || this.product.images?.[0];
            if (image?.url) this.setActiveImage(image.url);
        }
    },

    // 6. Render Bảng thông số kỹ thuật (Specifications)
    renderSpecifications() {
        const tbody = document.getElementById('specsTableBody');
        const table = document.getElementById('specsTable');
        const notice = document.getElementById('noSpecsNotice');
        if (!tbody) return;

        let specs = this.product.specifications;

        if (typeof specs === 'string') {
            try {
                specs = JSON.parse(specs);
            } catch (e) {
                specs = null;
            }
        }

        if (!specs || typeof specs !== 'object' || Object.keys(specs).length === 0) {
            if (table) table.style.display = 'none';
            if (notice) notice.style.display = 'block';
            return;
        }

        if (table) table.style.display = 'table';
        if (notice) notice.style.display = 'none';

        tbody.innerHTML = Object.entries(specs).map(([key, val]) => `
            <tr>
                <th>${Utils.escapeHtml(key)}</th>
                <td>${Utils.escapeHtml(typeof val === 'object' ? JSON.stringify(val) : String(val))}</td>
            </tr>
        `).join('');
    },

    // 7. Tải sản phẩm liên quan (cùng danh mục)
    async loadRelatedProducts() {
        const grid = document.getElementById('relatedProductsGrid');
        const section = document.getElementById('relatedSection');
        if (!grid || !this.product.category) return;

        try {
            let list = [];
            const params = {
                category: this.product.category.slug,
                page_size: 5
            };

            const res = await CatalogService.getProducts(params);
            if (res && res.success && Array.isArray(res.data)) list = res.data;

            // Loại trừ sản phẩm hiện tại
            const filtered = list.filter(p => String(p.id) !== String(this.product.id)).slice(0, 4);

            if (!filtered.length) {
                if (section) section.style.display = 'none';
                return;
            }

            if (section) section.style.display = 'block';

            grid.innerHTML = filtered.map(item => productCard(item)).join('');
        } catch (err) {
            console.error('Lỗi khi tải sản phẩm liên quan:', err);
            if (section) section.style.display = 'none';
        }
    },

    updateQuantityControls() {
        const input = document.getElementById('detailQty');
        const max = Number(input.max);
        const quantity = Math.trunc(input.valueAsNumber) || 1;
        input.value = input.disabled ? 0 : Math.min(max, Math.max(1, quantity));
        document.getElementById('btnQtyMinus').disabled = input.disabled || input.valueAsNumber <= 1;
        document.getElementById('btnQtyPlus').disabled = input.disabled || input.valueAsNumber >= max;
        this.renderSubtotal(input.valueAsNumber);
    },

    renderSubtotal(quantity) {
        const variant = this.selectedVariant;
        if (!variant) return;
        const count = Number.isInteger(quantity) && quantity > 0 ? quantity : 1;
        const total = Utils.formatPrice(this.unitPrice(variant) * count);
        document.getElementById('qty-total').textContent = count > 1 ? 'Tạm tính ' + total : '';
        document.getElementById('quick-price-label').textContent = count > 1 ? 'Tạm tính × ' + count : 'Đơn giá';
        document.getElementById('quick-total').textContent = total;
        const limit = document.getElementById('qty-limit');
        limit.hidden = count <= SHOP_LIMITS.maxOrderItems;
        limit.textContent = limit.hidden ? '' : 'Mua ngay tối đa ' + SHOP_LIMITS.maxOrderItems + ' sản phẩm mỗi đơn.';
    },

    bindEvents() {
        const qtyInput = document.getElementById('detailQty');
        const addBtn = document.getElementById('btnAddToCart');
        const buyBtn = document.getElementById('btnBuyNow');
        const favoriteBtn = document.getElementById('btnAddFavorite');

        for (const [id, step] of [['btnQtyMinus', -1], ['btnQtyPlus', 1]]) {
            document.getElementById(id).onclick = () => {
                qtyInput.value = (qtyInput.valueAsNumber || 1) + step;
                this.updateQuantityControls();
            };
        }
        qtyInput.addEventListener('input', () => {
            if (qtyInput.validity.valid) this.renderSubtotal(qtyInput.valueAsNumber);
        });
        qtyInput.addEventListener('change', () => this.updateQuantityControls());

        // Thêm vào giỏ hàng
        if (addBtn) {
            addBtn.addEventListener('click', () => this.handleAddToCart(false));
        }

        // Mua ngay
        if (buyBtn) {
            buyBtn.addEventListener('click', () => this.handleAddToCart(true));
        }

        if (favoriteBtn) {
            favoriteBtn.addEventListener('click', () => this.handleFavorite());
        }
    },

    saved: new Set(),
    renderFavorite() {
        const button = document.getElementById('btnAddFavorite');
        if (!button) return;
        const saved = this.saved.has(String(this.selectedVariant?.id));
        button.classList.toggle('is-favorite',saved);
        button.setAttribute('aria-pressed', String(saved));
        button.querySelector('i').className = saved ? 'bi bi-heart-fill' : 'bi bi-heart';
        button.querySelector('span').textContent = saved ? 'Đã lưu' : 'Yêu thích';
    },

    async handleFavorite() {
        if (!this.product?.id) return;
        await this.favoritesReady;
        if (!AppAuth.isAuthenticated()) {
            location.href = `/login?redirect=${encodeURIComponent(location.pathname + location.search)}`;
            return;
        }
        const button = document.getElementById('btnAddFavorite');
        try {
            button.disabled = true;
            const id = String(this.selectedVariant.id);
            if (this.saved.has(id)) {
                await FavoriteService.remove(id);
                this.saved.delete(id);
            } else {
                await FavoriteService.add(id);
                this.saved.add(id);
            }
            this.renderFavorite();
        } catch (error) {
            Utils.showToast(error?.message || 'Không thể lưu sản phẩm yêu thích.', 'error');
        } finally {
            button.disabled = false;
        }
    },

    // 9. Xử lý Thêm vào giỏ hàng & Mua ngay
    async handleAddToCart(redirectCheckout = false) {
        if (!this.selectedVariant) {
            Utils.showToast('Vui lòng chọn phiên bản sản phẩm', 'warning');
            return;
        }

        if (this.selectedVariant.quantity <= 0) {
            Utils.showToast('Phiên bản này đã hết hàng', 'warning');
            return;
        }

        const qtyInput = document.getElementById('detailQty');
        const quantity = Number(qtyInput?.value || 1);
        const limit = redirectCheckout ? SHOP_LIMITS.maxOrderItems : SHOP_LIMITS.maxCartQuantity;
        const maximum = Math.min(limit, this.selectedVariant.quantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > maximum) {
            return Utils.showToast(`Vui lòng chọn từ 1 đến ${maximum} sản phẩm.`, 'warning');
        }
        if (redirectCheckout) {
            location.href = '/checkout?' + new URLSearchParams({variant_id:this.selectedVariant.id,quantity});
            return;
        }

        const addBtn = document.getElementById('btnAddToCart');
        const buyBtn = document.getElementById('btnBuyNow');

        try {
            if (addBtn) addBtn.disabled = true;
            if (buyBtn) buyBtn.disabled = true;

            await CartService.addItem(this.selectedVariant.id, quantity);
            Utils.showToast('Đã thêm vào giỏ hàng.', 'success', 4500, {href: '/cart', label: 'Xem giỏ hàng'});
        } catch (err) {
            console.error('Lỗi khi thêm vào giỏ hàng:', err);
            Utils.showToast(err.message || 'Không thể thêm sản phẩm vào giỏ hàng.', 'error');
        } finally {
            if (addBtn && this.selectedVariant.quantity > 0) addBtn.disabled = false;
            if (buyBtn && this.selectedVariant.quantity > 0) buyBtn.disabled = false;
        }
    }
};
