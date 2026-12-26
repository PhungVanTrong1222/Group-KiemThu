import { Utils } from '../core/utils.js';
import { AdminService } from '../services/adminService.js';
import { getOrderStatusBadge, labelRows, stockBadge } from './controls.js';

document.addEventListener('DOMContentLoaded', function () {
    const kpiRevenue = document.getElementById('kpiRevenue');
    const kpiOrders = document.getElementById('kpiOrders');
    const kpiProducts = document.getElementById('kpiProducts');
    const kpiUsers = document.getElementById('kpiUsers');
    const tableRecentOrders = document.getElementById('tableRecentOrders')?.querySelector('tbody');
    const tableLowStock = document.getElementById('tableLowStock')?.querySelector('tbody');
    const btnRefresh = document.getElementById('btnRefreshDashboard');

    const reportForm = document.getElementById('report-period');
    const {from_date: from, to_date: to} = reportForm.elements;
    const reportButton = reportForm.querySelector('button');
    const reportStatus = document.getElementById('report-status');
    const reportResults = document.getElementById('report-results');
    let appliedPeriod = {};
    let pendingReport;

    if (btnRefresh) {
        btnRefresh.addEventListener('click', function () {
            loadDashboardData();
        });
    }

    async function loadDashboardData() {
        if (btnRefresh.disabled) return;
        btnRefresh.disabled = true;
        const update = document.getElementById('dashboard-update');
        update.textContent = 'Đang cập nhật…';
        const counters = document.querySelectorAll('[data-work]');
        counters.forEach(el => {
            el.classList.remove('has-work');
            el.textContent = '…';
        });
        if (kpiRevenue) kpiRevenue.innerHTML = '<span class="spinner-border spinner-border-sm" role="status"></span>';
        if (kpiOrders) kpiOrders.innerHTML = '<span class="spinner-border spinner-border-sm" role="status"></span>';
        if (kpiProducts) kpiProducts.innerHTML = '<span class="spinner-border spinner-border-sm" role="status"></span>';
        if (kpiUsers) kpiUsers.innerHTML = '<span class="spinner-border spinner-border-sm" role="status"></span>';

        if (tableRecentOrders) {
            tableRecentOrders.innerHTML = `
                <tr>
                    <td colspan="6" class="text-center py-4 text-muted">
                        <div class="spinner-border spinner-border-sm text-primary" role="status"></div>
                        <span class="ms-2">Đang tải dữ liệu đơn hàng...</span>
                    </td>
                </tr>`;
        }

        if (tableLowStock) {
            tableLowStock.innerHTML = `
                <tr>
                    <td colspan="3" class="text-center py-4 text-muted">
                        <div class="spinner-border spinner-border-sm text-danger" role="status"></div>
                        <span class="ms-2">Đang kiểm tra kho hàng...</span>
                    </td>
                </tr>`;
        }

        try {
            // Gọi song song 5 APIs theo đúng hợp đồng thiết kế
            const [ordersRes, paymentsRes, productsRes, inventoryRes, usersRes] = await Promise.all([
                AdminService.orders({page_size: 10, include_work_counts: 1}).catch(() => null),
                pendingReport || loadReport(appliedPeriod),
                AdminService.products({page_size: 1}).catch(() => null),
                AdminService.inventory({stock: 'both', page_size: 10}).catch(() => null),
                AdminService.users({page_size: 1}).catch(() => null),
            ]);
            counters.forEach(el => {
                const key = el.dataset.work;
                const value = key === 'stock' ? inventoryRes?.meta?.total : ordersRes?.meta?.work_counts?.[key];
                el.textContent = value ?? '—';
                el.classList.toggle('has-work', Number(value) > 0);
            });

            if (!paymentsRes && kpiRevenue) kpiRevenue.textContent = 'Không tải được';

            // 2. Tổng đơn hàng
            const totalOrders = ordersRes?.meta?.total ?? ordersRes?.data?.length ?? 0;
            if (kpiOrders) kpiOrders.textContent = ordersRes ? Number(totalOrders).toLocaleString('vi-VN') : 'Không tải được';

            // 3. Tổng sản phẩm
            const totalProducts = productsRes?.meta?.total ?? productsRes?.data?.length ?? 0;
            if (kpiProducts) kpiProducts.textContent = productsRes ? Number(totalProducts).toLocaleString('vi-VN') : 'Không tải được';

            // 4. Tổng người dùng
            const totalUsers = usersRes?.meta?.total ?? usersRes?.data?.length ?? 0;
            if (kpiUsers) kpiUsers.textContent = usersRes ? Number(totalUsers).toLocaleString('vi-VN') : 'Không tải được';

            // 5. Render Bảng Đơn hàng gần đây
            if (tableRecentOrders) {
                const recentOrders = ordersRes?.data || [];
                if (!ordersRes) {
                    tableRecentOrders.innerHTML = '<tr><td colspan="6" class="text-center py-4 text-danger">Không tải được đơn hàng.</td></tr>';
                } else if (recentOrders.length === 0) {
                    tableRecentOrders.innerHTML = `
                        <tr>
                            <td colspan="6" class="text-center py-4 text-muted">
                                Chưa có đơn hàng.
                            </td>
                        </tr>`;
                } else {
                    tableRecentOrders.innerHTML = recentOrders.map(order => `
                        <tr>
                            <td>
                                <a href="/admin/orders?q=${encodeURIComponent(order.order_number)}" class="fw-bold text-primary text-decoration-none">
                                    ${Utils.escapeHtml(order.order_number)}
                                </a>
                            </td>
                            <td>
                                <div class="fw-semibold text-dark">${Utils.escapeHtml(order.user_fullname || 'Khách chưa đăng nhập')}</div>
                                <small class="text-muted">${Utils.escapeHtml(order.user_email || '')}</small>
                            </td>
                            <td class="fw-bold text-dark">
                                ${Utils.formatPrice(order.total_amount)}
                            </td>
                            <td>
                                <span class="badge bg-light text-dark border">${Utils.escapeHtml(order.payment_method)}</span>
                            </td>
                            <td>
                                ${getOrderStatusBadge(order.order_status || order.status)}
                            </td>
                            <td class="text-muted small">
                                ${Utils.formatDate(order.created_at)}
                            </td>
                        </tr>
                    `).join('');
                    labelRows(tableRecentOrders);
                }
            }

            // 6. Render Bảng Cảnh báo tồn kho thấp
            if (tableLowStock) {
                const lowStockItems = inventoryRes?.data || [];
                if (!inventoryRes) {
                    tableLowStock.innerHTML = '<tr><td colspan="3" class="text-center py-4 text-danger">Không tải được tồn kho.</td></tr>';
                } else if (lowStockItems.length === 0) {
                    tableLowStock.innerHTML = `
                        <tr>
                            <td colspan="3" class="text-center py-4 text-success fw-bold">
                                <i class="fas fa-check-circle me-1"></i> Không có sản phẩm cần nhập thêm.
                            </td>
                        </tr>`;
                } else {
                    tableLowStock.innerHTML = lowStockItems.map(item => `
                        <tr>
                            <td>
                                <code class="text-dark fw-bold">${Utils.escapeHtml(item.sku)}</code>
                            </td>
                            <td>
                                <div class="fw-bold">
                                    ${Utils.escapeHtml(item.product_name)}
                                </div>
                                <small class="text-muted">${Utils.escapeHtml(item.variant_name || '')}</small>
                            </td>
                            <td class="text-center">
                                ${stockBadge(item)}
                            </td>
                        </tr>
                    `).join('');
                    labelRows(tableLowStock);
                }
            }
            update.textContent = [ordersRes, paymentsRes, productsRes, inventoryRes, usersRes].every(Boolean)
                ? 'Cập nhật lúc ' + new Date().toLocaleTimeString('vi-VN')
                : 'Một số số liệu chưa tải được.';
        } catch (error) {
            update.textContent = 'Chưa cập nhật được số liệu.';
            console.error('Lỗi khi tải dữ liệu dashboard:', error);
            Utils.showToast('Không tải được dữ liệu tổng quan.', 'error');
        } finally {
            btnRefresh.disabled = false;
        }
    }

    function setReportStatus(message, error = false) {
        reportStatus.classList.toggle('text-danger', error);
        reportStatus.classList.toggle('text-secondary', !error);
        reportStatus.textContent = message;
    }

    function renderReport(report) {
        const {from_date, to_date} = report;
        appliedPeriod = {from_date, to_date};
        from.value = from_date;
        to.value = to_date;
        if (kpiRevenue) kpiRevenue.textContent = Utils.formatPrice(report.all_time_received);
        document.getElementById('report-total').textContent = Utils.formatPrice(report.total_received);
        document.getElementById('report-rows').innerHTML = report.summary_by_category_brand.map(row =>
            '<tr><td>' + Utils.escapeHtml(row.CategoryName) + '</td><td>' + Utils.escapeHtml(row.BrandName) +
            '</td><td>' + row.TotalPaidOrders + '</td><td>' + row.TotalUnitsSold + '</td><td>' +
            Utils.formatPrice(row.TotalRevenue) + '</td></tr>').join('') || '<tr><td colspan="5">Chưa có giao dịch.</td></tr>';
        labelRows(document.getElementById('report-rows'));
        const date = value => value.split('-').reverse().join('/');
        const period = from_date === to_date ? date(from_date) : date(from_date) + ' – ' + date(to_date);
        setReportStatus(period + ' · Đã cập nhật lúc ' + new Date().toLocaleTimeString('vi-VN'));
        reportResults.hidden = false;
    }

    function loadReport(params) {
        to.removeAttribute('aria-invalid');
        reportButton.disabled = from.disabled = to.disabled = true;
        reportButton.textContent = 'Đang tải…';
        reportResults.classList.add('invisible');
        setReportStatus('Đang tải báo cáo…');
        pendingReport = AdminService.revenue(params)
            .then(({data}) => {
                renderReport(data);
                return true;
            })
            .catch(() => {
                reportResults.hidden = true;
                setReportStatus('Không tải được báo cáo. Vui lòng thử lại.', true);
                return false;
            })
            .finally(() => {
                pendingReport = null;
                reportResults.classList.remove('invisible');
                reportButton.disabled = from.disabled = to.disabled = false;
                reportButton.textContent = 'Xem báo cáo';
            });
        return pendingReport;
    }

    reportForm.addEventListener('input', () => {
        to.removeAttribute('aria-invalid');
        reportResults.hidden = true;
        setReportStatus('Nhấn “Xem báo cáo” để cập nhật khoảng thời gian vừa chọn.');
    });

    reportForm.addEventListener('submit', event => {
        event.preventDefault();
        if (pendingReport) return;
        if (from.value && to.value && from.valueAsNumber > to.valueAsNumber) {
            reportResults.hidden = true;
            setReportStatus('Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.', true);
            to.setAttribute('aria-invalid', 'true');
            to.focus();
            return;
        }
        loadReport(new URLSearchParams(new FormData(reportForm))).then(() => {
            const statusTop = reportStatus.getBoundingClientRect().top;
            if (statusTop < 0 || statusTop > innerHeight - 160) reportStatus.scrollIntoView({block: 'center'});
        });
    });
    loadDashboardData();
});
