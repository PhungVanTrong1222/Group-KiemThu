import { showLoadError } from '../core/ui.js';
import { productCard } from '../components/product-card.js';
import { Utils } from '../core/utils.js';
import { AppAuth } from '../core/auth.js';
import { FavoriteService } from '../services/favoriteService.js';

document.addEventListener('DOMContentLoaded', async () => {
    const page = document.getElementById('favoritesPage');
    if (!page) return;
    const loading = document.getElementById('favoritesLoading');
    const grid = document.getElementById('favoritesGrid');
    const empty = document.getElementById('favoritesEmpty');

    try {
        if (!await AppAuth.requireAuth()) return;
        const response = await FavoriteService.getAll();
        const items = Array.isArray(response?.data) ? response.data : [];
        loading.classList.add('d-none');
        if (!items.length) { empty.classList.remove('d-none'); return; }
        grid.classList.remove('d-none');
        grid.innerHTML = items.map(item => productCard(item, true)).join('');
        grid.querySelectorAll('.favorite-remove-button').forEach((button) => button.addEventListener('click', async () => {
            button.disabled = true;
            try {
                await FavoriteService.remove(button.dataset.variantId);
                const card = button.closest('.favorite-product-card');
                const neighbor = card.nextElementSibling || card.previousElementSibling;
                card.remove();
                neighbor?.querySelector('.product-card-link')?.focus({preventScroll: true});
                if (!grid.children.length) {
                    grid.classList.add('d-none');
                    empty.classList.remove('d-none');
                    empty.querySelector('a').focus();
                }
                Utils.showToast('Đã bỏ khỏi yêu thích.', 'success');
            } catch (error) {
                button.disabled = false;
                Utils.showToast(error?.message || 'Không thể cập nhật yêu thích.', 'error');
            }
        }));
    } catch (error) {
        loading.classList.add('d-none');
        empty.classList.add('d-none');
        grid.classList.remove('d-none');
        showLoadError(grid, 'Không tải được danh sách yêu thích.', () => location.reload());
    }
});
