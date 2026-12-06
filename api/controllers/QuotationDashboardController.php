<?php
/**
 * Quotation dashboard (v11.66) — Quotations → 📊 Dashboard.
 *
 *   GET /api/quotations/dashboard?from&to&company&brand&customerId&userId&min&max&status
 *
 * Latest revision of each quotation only. Brand comes from the product (by product id, else by item code).
 * Engineers see their own quotations; Admin / Super Admin / Manager / Accounts see everyone's.
 */
class QuotationDashboardController
{
    private const BANDS = [[0, 50000, 'Under ₹50k'], [50000, 100000, '₹50k – 1 L'], [100000, 500000, '₹1 – 5 L'], [500000, 1000000, '₹5 – 10 L'], [1000000, null, 'Over ₹10 L']];

    public function dashboard(): void
    {
        $a = authenticate();
        $all = is_admin_tier($a['role']) || $a['role'] === 'ACCOUNTS';
        $from = qp('from') ?: date('Y-m-d', strtotime('-11 months', strtotime(date('Y-m-01'))));
        $to = qp('to') ?: date('Y-m-d');
        $w = ['q.supersededById IS NULL', 'DATE(COALESCE(q.quotationDate, q.createdAt)) BETWEEN ? AND ?']; $p = [$from, $to];
        if (in_array(strtoupper((string) qp('company', '')), ['TMS', 'APJ'], true)) { $w[] = "COALESCE(q.company,'TMS')=?"; $p[] = strtoupper(qp('company')); }
        if (!$all) { $w[] = 'q.userId=?'; $p[] = $a['id']; }
        elseif (qp('userId')) { $w[] = 'q.userId=?'; $p[] = qp('userId'); }
        if (qp('customerId')) { $w[] = 'q.customerId=?'; $p[] = qp('customerId'); }
        if (qp('status')) { $w[] = 'q.status=?'; $p[] = strtoupper(qp('status')); }
        if (is_numeric(qp('min'))) { $w[] = 'q.totalAmount>=?'; $p[] = (float) qp('min'); }
        if (is_numeric(qp('max'))) { $w[] = 'q.totalAmount<=?'; $p[] = (float) qp('max'); }
        try { $hasSup = (bool) db()->query("SHOW COLUMNS FROM `Quotation` LIKE 'supersededById'")->fetch(); } catch (Throwable $e) { $hasSup = false; }
        if (!$hasSup) array_shift($w);
        $s = db()->prepare("SELECT q.id, q.quotationNumber, COALESCE(q.company,'TMS') AS company, DATE(COALESCE(q.quotationDate, q.createdAt)) AS d, q.totalAmount, q.status, q.followStatus,
                q.customerId, COALESCE(c.companyName, q.toName, '—') AS customerName, q.userId, COALESCE(u.name, '—') AS engineerName
            FROM `Quotation` q LEFT JOIN `Customer` c ON c.id=q.customerId LEFT JOIN `User` u ON u.id=q.userId WHERE " . implode(' AND ', $w) . ' ORDER BY d DESC, q.createdAt DESC');
        $s->execute($p);
        $qs = $s->fetchAll();
        $ids = array_column($qs, 'id');
        // items with brand
        $items = [];
        if ($ids) {
            foreach (array_chunk($ids, 500) as $chunk) {
                $in = implode(',', array_fill(0, count($chunk), '?'));
                $is = db()->prepare("SELECT qi.quotationId, qi.itemCode, qi.productName, qi.description, qi.quantity, qi.netPrice, qi.totalPrice, qi.unitPrice, qi.discount,
                        COALESCE(NULLIF(p1.brand,''), NULLIF(p2.brand,''), '') AS brand
                    FROM `QuotationItem` qi LEFT JOIN `Product` p1 ON p1.id=qi.productId
                    LEFT JOIN `Product` p2 ON p1.id IS NULL AND qi.itemCode IS NOT NULL AND qi.itemCode<>'' AND UPPER(p2.itemCode)=UPPER(qi.itemCode)
                    WHERE qi.quotationId IN ($in)");
                $is->execute($chunk);
                foreach ($is->fetchAll() as $r) $items[$r['quotationId']][] = $r;
            }
        }
        $brandF = trim((string) qp('brand', ''));
        $lineVal = function ($r) {
            if ($r['totalPrice'] !== null && (float) $r['totalPrice'] > 0) return (float) $r['totalPrice'];
            $net = $r['netPrice'] !== null ? (float) $r['netPrice'] : (float) $r['unitPrice'] * (1 - (float) $r['discount'] / 100);
            return $net * (float) $r['quantity'];
        };
        // brand: the product's; else the "… — Brand" the CEO Desk / price request loading writes into the description
        $brandOf = function ($r) {
            if ($r['brand'] !== '') return $r['brand'];
            foreach ([$r['description'] ?? '', $r['productName'] ?? ''] as $t) if (preg_match('/\s[—–-]\s([A-Za-z][\w .&+\/-]{1,39})\s*$/u', (string) $t, $m)) return trim($m[1]);
            return 'No brand';
        };
        if ($brandF !== '') {
            $qs = array_values(array_filter($qs, function ($q) use ($items, $brandF, $brandOf) {
                foreach ($items[$q['id']] ?? [] as $r) if (mb_strtolower($brandOf($r)) === mb_strtolower($brandF)) return true;
                return false;
            }));
        }
        $byBrand = []; $byCust = []; $byEng = []; $byTime = []; $bands = array_map(fn($b) => ['label' => $b[2], 'count' => 0, 'value' => 0.0], self::BANDS);
        $status = []; $company = [];
        $days = (strtotime($to) - strtotime($from)) / 86400;
        $daily = $days <= 62;
        $allBrands = [];
        foreach ($qs as $q) {
            $v = (float) $q['totalAmount'];
            $k = mb_strtolower($q['customerName']);
            $byCust[$k] = $byCust[$k] ?? ['customerId' => $q['customerId'], 'name' => $q['customerName'], 'count' => 0, 'value' => 0.0, 'last' => null];
            $byCust[$k]['count']++; $byCust[$k]['value'] += $v; if (!$byCust[$k]['last'] || $q['d'] > $byCust[$k]['last']) $byCust[$k]['last'] = $q['d'];
            $byEng[$q['userId']] = $byEng[$q['userId']] ?? ['userId' => $q['userId'], 'name' => $q['engineerName'], 'count' => 0, 'value' => 0.0, 'customers' => []];
            $byEng[$q['userId']]['count']++; $byEng[$q['userId']]['value'] += $v; $byEng[$q['userId']]['customers'][$k] = 1;
            $t = $daily ? $q['d'] : substr($q['d'], 0, 7);
            $byTime[$t] = $byTime[$t] ?? ['period' => $t, 'count' => 0, 'value' => 0.0];
            $byTime[$t]['count']++; $byTime[$t]['value'] += $v;
            foreach (self::BANDS as $i => $b) if ($v >= $b[0] && ($b[1] === null || $v < $b[1])) { $bands[$i]['count']++; $bands[$i]['value'] += $v; break; }
            $st = $q['status'] ?: 'DRAFT'; $status[$st] = ($status[$st] ?? 0) + 1;
            $company[$q['company']] = ($company[$q['company']] ?? 0) + $v;
            $seen = [];
            foreach ($items[$q['id']] ?? [] as $r) {
                $b = $brandOf($r); $bk = mb_strtolower($b);
                $byBrand[$bk] = $byBrand[$bk] ?? ['brand' => $b, 'value' => 0.0, 'lines' => 0, 'quotations' => 0, 'qty' => 0.0];
                $byBrand[$bk]['value'] += $lineVal($r); $byBrand[$bk]['lines']++; $byBrand[$bk]['qty'] += (float) $r['quantity'];
                if (!isset($seen[$bk])) { $byBrand[$bk]['quotations']++; $seen[$bk] = 1; }
                $allBrands[$b] = 1;
            }
        }
        $r2 = function (array $l) { foreach ($l as &$x) { $x['value'] = round($x['value'], 2); if (isset($x['customers']) && is_array($x['customers'])) $x['customers'] = count($x['customers']); } return $l; };
        $byBrand = $r2(array_values($byBrand)); usort($byBrand, fn($x, $y) => $y['value'] <=> $x['value']);
        $byCust = $r2(array_values($byCust)); usort($byCust, fn($x, $y) => $y['value'] <=> $x['value']);
        $byEng = $r2(array_values($byEng)); usort($byEng, fn($x, $y) => $y['value'] <=> $x['value']);
        ksort($byTime); $byTime = $r2(array_values($byTime));
        $bands = $r2($bands);
        $total = array_sum(array_map(fn($q) => (float) $q['totalAmount'], $qs));
        // pick-lists for the filters
        $brands = array_keys($allBrands);
        try { foreach (db()->query("SELECT DISTINCT brand FROM `Product` WHERE brand IS NOT NULL AND brand<>'' ORDER BY brand LIMIT 300")->fetchAll(PDO::FETCH_COLUMN) as $b) $brands[] = $b; } catch (Throwable $e) {}
        $brands = array_values(array_unique($brands)); sort($brands, SORT_NATURAL | SORT_FLAG_CASE);
        $engineers = $all ? db()->query("SELECT DISTINCT u.id, u.name FROM `Quotation` q JOIN `User` u ON u.id=q.userId ORDER BY u.name")->fetchAll() : [];
        sendSuccess([
            'from' => $from, 'to' => $to, 'daily' => $daily, 'seesAll' => $all,
            'totals' => ['count' => count($qs), 'value' => round($total, 2), 'avg' => count($qs) ? round($total / count($qs), 2) : 0, 'customers' => count($byCust),
                'engineers' => count($byEng), 'brands' => count($byBrand), 'company' => array_map(fn($x) => round($x, 2), $company), 'status' => $status],
            'byBrand' => $byBrand, 'byCustomer' => array_slice($byCust, 0, 200), 'byEngineer' => $byEng, 'byTime' => $byTime, 'byValue' => $bands,
            'quotations' => array_map(fn($q) => ['id' => $q['id'], 'no' => $q['quotationNumber'], 'company' => $q['company'], 'date' => $q['d'], 'value' => round((float) $q['totalAmount'], 2),
                'customer' => $q['customerName'], 'engineer' => $q['engineerName'], 'status' => $q['status'], 'follow' => $q['followStatus'],
                'brands' => array_values(array_unique(array_map($brandOf, $items[$q['id']] ?? [])))], array_slice($qs, 0, 300)),
            'brands' => $brands, 'engineers' => $engineers,
        ]);
    }
}
