<?php

namespace App\Modules\Report\Services;

use App\Shared\Database\TechShopProcedureGateway;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final class ReportService
{
    public function __construct(private TechShopProcedureGateway $procedureGateway) {}

    /** Lấy ngày báo cáo theo giờ Việt Nam, lọc theo thời điểm UTC trong cơ sở dữ liệu. */
    public function revenue(array $validated): array
    {
        $today = now('Asia/Ho_Chi_Minh');
        $fromDate = $validated['from_date'] ?? $validated['to_date'] ?? $today->copy()->startOfMonth()->toDateString();
        $toDate = $validated['to_date'] ?? $validated['from_date'] ?? $today->toDateString();

        $paid = DB::table('orders as o')->join('payments as p', 'p.order_id', '=', 'o.id')
            ->where('p.status', 'Paid')->whereNotNull('p.paid_at')->whereNotIn('o.status', ['Cancelled', 'Returned']);
        $allTime = (clone $paid)->sum('p.amount');
        if ($fromDate) {
            $paid->where('p.paid_at', '>=', Carbon::parse($fromDate, 'Asia/Ho_Chi_Minh')->utc());
        }
        if ($toDate) {
            $paid->where('p.paid_at', '<', Carbon::parse($toDate, 'Asia/Ho_Chi_Minh')->addDay()->utc());
        }
        $day = DB::getDriverName() === 'sqlsrv' ? 'CAST(DATEADD(hour,7,p.paid_at) AS date)' : 'DATE(DATE_ADD(p.paid_at, INTERVAL 7 HOUR))';
        $daily = (clone $paid)->selectRaw("$day as PaymentDate, COUNT(*) as TotalPaidOrders, SUM(p.amount) as TotalRevenue")
            ->groupByRaw($day)->orderBy('PaymentDate')->get();
        $groups = (clone $paid)->join('order_items as oi', 'oi.order_id', '=', 'o.id')
            ->leftJoin('product_variants as pv', 'pv.id', '=', 'oi.variant_id')
            ->leftJoin('products as pr', 'pr.id', '=', 'pv.product_id')
            ->leftJoin('categories as c', 'c.id', '=', 'pr.category_id')
            ->selectRaw("COALESCE(c.name,N'Chưa xác định') as CategoryName, COALESCE(NULLIF(pr.brand,''),N'Chưa xác định') as BrandName")
            ->selectRaw('COUNT(DISTINCT o.id) as TotalPaidOrders, SUM(oi.quantity) as TotalUnitsSold, SUM(oi.subtotal) as TotalRevenue')
            ->groupBy('c.name', 'pr.brand')->orderByDesc('TotalRevenue')->get();

        return [
            'all_time_received' => $allTime, 'from_date' => $fromDate, 'to_date' => $toDate,
            'total_received' => $daily->sum('TotalRevenue'),
            'summary_by_category_brand' => $groups, 'daily_breakdown' => $daily,
        ];
    }

    /**
     * GET /api/admin/reports/orders/{orderNumber}
     */
    public function orderDetail(string $orderNumber): array
    {
        if ($this->procedureGateway->isEnabled()) {
            $rows = $this->procedureGateway->getOrderDetailsByNumber($orderNumber);

            return [
                'source' => 'dbo.vw_OrderDetails',
                'order_number' => $orderNumber,
                'rows' => $rows,
            ];
        }

        $rows = DB::table('orders as o')
            ->join('users as u', 'u.id', '=', 'o.user_id')
            ->join('order_items as oi', 'oi.order_id', '=', 'o.id')
            ->where('o.order_number', $orderNumber)
            ->orderBy('oi.id', 'asc')
            ->select([
                'o.id as OrderId',
                'o.order_number as OrderNumber',
                'u.fullname as CustomerName',
                'u.email as CustomerEmail',
                'o.status as OrderStatus',
                'o.payment_method as PaymentMethod',
                'o.total_amount as TotalAmount',
                'oi.product_name as ProductName',
                'oi.variant_name as VariantName',
                'oi.sku as Sku',
                'oi.unit_price as UnitPrice',
                'oi.quantity as Quantity',
                'oi.subtotal as ItemSubtotal',
            ])
            ->get();

        return [
            'source' => 'query_builder',
            'order_number' => $orderNumber,
            'rows' => $rows,
        ];
    }
}
