import { ask } from '../core/ui.js';
import { Utils } from '../core/utils.js';
import { AdminService } from '../services/adminService.js';
import { SHOP_LIMITS } from '../config/shop.js';

export function initImages(editProductId, refresh) {
    const editImagesCount = document.getElementById('editImagesCount');
    const productImagesGallery = document.getElementById('productImagesGallery');
    const formUploadProductImage = document.getElementById('formUploadProductImage');
    const uploadImageFile = document.getElementById('uploadImageFile');
    const uploadImageIsPrimary = document.getElementById('uploadImageIsPrimary');

    function renderEditImagesTab(images) {
        formUploadProductImage?.reset();
        if (editImagesCount) editImagesCount.textContent = images.length;
        if (!productImagesGallery) return;

        if (images.length === 0) {
            productImagesGallery.innerHTML = `
                <div class="col-12 text-center py-4 text-muted">
                    Sản phẩm chưa có hình ảnh nào.
                </div>`;
            return;
        }

        productImagesGallery.innerHTML = images.map(img => `
            <div class="col-md-3 col-sm-6 mb-3">
                <div class="card h-100 border shadow-sm">
                    <img src="${Utils.escapeHtml(img.url || img.image_path)}" class="card-img-top p-2"
                         style="height: 180px; object-fit: contain;" alt="Ảnh sản phẩm">
                    <div class="card-body p-2 text-center border-top">
                        ${img.is_primary ? '<span class="badge text-bg-success mb-1">Ảnh chính</span>' : '<span class="badge text-bg-light border mb-1">Ảnh phụ</span>'}
                        <div>
                            ${img.is_primary ? '' : `<button type="button" class="btn btn-sm btn-outline-primary btn-set-primary-image mt-1" data-id="${img.id}">
                                <i class="fas fa-star me-1"></i> Đặt làm ảnh chính
                            </button>`}
                            <button type="button" class="btn btn-sm btn-outline-danger btn-delete-image mt-1" data-id="${img.id}">
                                <i class="fas fa-trash-alt me-1"></i> Xóa ảnh
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `).join('');

        productImagesGallery.querySelectorAll('.btn-delete-image').forEach(btn => {
            btn.addEventListener('click', async function () {
                const imgId = this.getAttribute('data-id');
                if (!await ask({title: 'Xóa ảnh sản phẩm?', message: 'Ảnh này sẽ bị xóa khỏi sản phẩm.', accept: 'Xóa ảnh', danger: true})) return;

                try {
                    const res = await AdminService.deleteImage(imgId);
                    if (res && res.success) {
                        Utils.showToast('Đã xóa hình ảnh!', 'success');
                        await refresh();
                    } else {
                        Utils.showToast(res?.error?.message || 'Không thể xóa ảnh', 'error');
                    }
                } catch (e) {
                    Utils.showToast(e.message || 'Lỗi khi xóa ảnh', 'error');
                }
            });
        });

        productImagesGallery.querySelectorAll('.btn-set-primary-image').forEach(btn => {
            btn.addEventListener('click', async function () {
                const imgId = this.getAttribute('data-id');
                try {
                    const res = await AdminService.setPrimaryImage(imgId);
                    if (res?.success) {
                        Utils.showToast('Đã đổi ảnh chính!', 'success');
                        await refresh();
                    } else {
                        Utils.showToast(res?.error?.message || 'Không thể đổi ảnh chính', 'error');
                    }
                } catch (e) {
                    Utils.showToast(e.message || 'Lỗi khi đổi ảnh chính', 'error');
                }
            });
        });
    }

    // Submit tải ảnh mới
    formUploadProductImage?.addEventListener('submit', async function (e) {
        e.preventDefault();
        const pId = editProductId?.value;
        const file = uploadImageFile?.files?.[0];
        if (!pId || !file) {
            Utils.showToast('Vui lòng chọn ảnh', 'warning');
            return;
        }

        if (file.size > SHOP_LIMITS.maxImageMB * 1024 ** 2) {
            Utils.showToast(`Ảnh không được vượt quá ${SHOP_LIMITS.maxImageMB} MB.`, 'warning');
            return;
        }
        const isPrimary = uploadImageIsPrimary?.checked ? 1 : 0;
        const formData = new FormData();
        formData.append('image', file);
        formData.append('is_primary', isPrimary);

        const btnSubmit = document.getElementById('btnSubmitUploadImage');
        btnSubmit.disabled = true;
        btnSubmit.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Đang tải...';

        try {
            const res = await AdminService.uploadImage(pId, formData);
            if (res && res.success) {
                Utils.showToast('Tải ảnh lên thành công!', 'success');
                formUploadProductImage.reset();
                await refresh();
            } else {
                Utils.showToast(res?.error?.message || 'Không thể tải ảnh', 'error');
            }
        } catch (error) {
            Utils.showToast(error.message || 'Lỗi tải ảnh', 'error');
        } finally {
            btnSubmit.disabled = false;
            btnSubmit.innerHTML = '<i class="fas fa-upload me-1"></i> Tải ảnh lên';
        }
    });

    return renderEditImagesTab;
}
