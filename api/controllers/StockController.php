<?php
/**
 * Stock is held per location: Hand stock (with us), Local stock, and stock in
 * other states (one row per state). Stock.availableStock is always the total
 * of the StockLevel rows. Every change is written to StockMovement, and order
 * lines marked supplied reduce stock automatically (see syncOrder).
 */
class StockLedger
{
    public const LOC_TYPES = ['HAND' => 'Hand stock', 'LOCAL' => 'Local stock', 'STATE' => 'Other state stock'];
    public const STATES = ['Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Delhi','Goa','Gujarat','Haryana',
        'Himachal Pradesh','Jammu & Kashmir','Jharkhand','Karnataka','Kerala','Madhya Pradesh','Maharashtra','Manipur','Meghalaya',
        'Mizoram','Nagaland','Odisha','Puducherry','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura',
        'Uttar Pradesh','Uttarakhand','West Bengal','Chandigarh','Ladakh','Andaman & Nicobar','Dadra & Nagar Haveli and Daman & Diu','Lakshadweep'];
    // Local stock is kept per city / branch; these always appear in the lists.
    public const LOCAL_CITIES = ['Mumbai', 'Hyderabad', 'Bangalore', 'Chennai', 'Coimbatore', 'Pune', 'Ahmedabad', 'Kolkata'];
    private const CITY_ALIASES = ['bengaluru' => 'Bangalore', 'banglore' => 'Bangalore', 'bombay' => 'Mumbai', 'hydrabad' => 'Hyderabad',
                                  'hyd' => 'Hyderabad', 'madras' => 'Chennai', 'cbe' => 'Coimbatore', 'kovai' => 'Coimbatore', 'calcutta' => 'Kolkata', 'blr' => 'Bangalore'];
    // Order lines are taken from these first (state stock last, largest first).
    private const DEDUCT_ORDER = ['HAND' => 0, 'LOCAL' => 1, 'STATE' => 2];

    private static bool $ready = false;

    public static function ensure(): void
    {
        if (self::$ready) return;
        self::$ready = true;
        $tail = ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
        ensure_schema([
            'Stock' => ['create' => '', 'columns' => ['brand' => 'VARCHAR(100) NULL', 'extraInfo' => 'TEXT NULL']],
            'StockLevel' => ['create' => "CREATE TABLE IF NOT EXISTS `StockLevel` (
  `id`        VARCHAR(30)   NOT NULL,
  `stockId`   VARCHAR(30)   NOT NULL,
  `locType`   VARCHAR(10)   NOT NULL,
  `state`     VARCHAR(60)   NOT NULL DEFAULT '',
  `quantity`  DECIMAL(14,2) NOT NULL DEFAULT 0,
  `updatedAt` DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `StockLevel_loc_key` (`stockId`, `locType`, `state`)
$tail"],
            'StockMovement' => ['create' => "CREATE TABLE IF NOT EXISTS `StockMovement` (
  `id`        VARCHAR(30)   NOT NULL,
  `stockId`   VARCHAR(30)   NOT NULL,
  `locType`   VARCHAR(10)   NOT NULL,
  `state`     VARCHAR(60)   NOT NULL DEFAULT '',
  `qty`       DECIMAL(14,2) NOT NULL,
  `balance`   DECIMAL(14,2)     NULL,
  `reason`    VARCHAR(30)   NOT NULL,
  `orderId`   VARCHAR(30)       NULL,
  `note`      VARCHAR(255)      NULL,
  `userId`    VARCHAR(30)       NULL,
  `createdAt` DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `StockMovement_stock_idx` (`stockId`, `createdAt`),
  KEY `StockMovement_order_idx` (`orderId`)
$tail"],
            'StockCheck' => ['create' => "CREATE TABLE IF NOT EXISTS `StockCheck` (
  `id`        VARCHAR(30)  NOT NULL,
  `checkDate` DATE         NOT NULL,
  `userId`    VARCHAR(30)  NOT NULL,
  `note`      VARCHAR(255)     NULL,
  `createdAt` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `StockCheck_date_idx` (`checkDate`)
$tail"],
        ], 'Stock locations (StockLevel / StockMovement / StockCheck)');
        // order lines carry suppliedQty (partial supply) — make sure the column is there
        try { if (class_exists('OrderController')) ensure_schema(OrderController::schema(), 'migration_orders_all.sql'); }
        catch (Throwable $e) { error_log('StockLedger orders schema: ' . $e->getMessage()); }
        // One-off: quantities from before locations existed become Hand stock.
        try {
            $old = db()->query("SELECT s.id, s.availableStock FROM `Stock` s WHERE s.availableStock<>0
                                AND NOT EXISTS (SELECT 1 FROM `StockLevel` l WHERE l.stockId=s.id)")->fetchAll();
            foreach ($old as $r) self::setLevel($r['id'], 'HAND', '', (float) $r['availableStock'], 'OPENING', null, null, 'Existing stock moved to Hand stock');
        } catch (Throwable $e) { error_log('StockLedger opening: ' . $e->getMessage()); }
    }

    public static function label(string $type, string $state = ''): string
    {
        if ($type === 'STATE') return $state . ' (state stock)';
        if ($type === 'LOCAL' && $state !== '') return 'Local stock – ' . $state;
        return self::LOC_TYPES[$type] ?? $type;
    }

    public static function city(string $c): string
    {
        $c = trim(preg_replace('/\s+/', ' ', $c));
        if ($c === '') return '';
        $k = strtolower($c);
        if (isset(self::CITY_ALIASES[$k])) return self::CITY_ALIASES[$k];
        foreach (self::LOCAL_CITIES as $known) if (strcasecmp($known, $c) === 0) return $known;
        return mb_substr(ucwords(strtolower($c)), 0, 60);
    }

    private static function stateName(string $s): ?string
    {
        $s = trim(preg_replace('/\s*(state)?\s*(stock)?\s*$/i', '', trim($s)));
        foreach (self::STATES as $st) if (strcasecmp($st, $s) === 0) return $st;
        $alias = ['tn' => 'Tamil Nadu', 'tamilnadu' => 'Tamil Nadu', 'ka' => 'Karnataka', 'mh' => 'Maharashtra', 'ap' => 'Andhra Pradesh',
                  'ts' => 'Telangana', 'kl' => 'Kerala', 'up' => 'Uttar Pradesh', 'wb' => 'West Bengal', 'gj' => 'Gujarat', 'orissa' => 'Odisha'];
        return $alias[strtolower(str_replace(' ', '', $s))] ?? null;
    }

    /**
     * Reads a place from free text — a sheet name or a Location cell:
     * "Hand stock", "Local - Mumbai", "Mumbai", "Karnataka", "State: Kerala".
     * Returns [type, state/city] or null when it can't tell.
     */
    public static function parsePlace(string $text): ?array
    {
        $t = trim($text);
        if ($t === '') return null;
        if (preg_match('/^(hand|in[\s-]*hand|our|office|godown|own)(\s*stock)?$/i', $t)) return ['HAND', ''];
        if (preg_match('/^local(\s*stock)?\s*(?:[-–:,()\/]\s*)?(.*?)\)?$/i', $t, $m)) return ['LOCAL', self::city($m[2])];
        if (preg_match('/^(?:other\s*)?state(?:\s*stock)?\s*[-–:,]\s*(.+)$/i', $t, $m) && ($st = self::stateName($m[1]))) return ['STATE', $st];
        $c = strtolower(trim(preg_replace('/\s*(local)?\s*(stock)?\s*$/i', '', $t)));
        if (isset(self::CITY_ALIASES[$c])) return ['LOCAL', self::CITY_ALIASES[$c]];
        foreach (self::LOCAL_CITIES as $known) if (strcasecmp($known, $c) === 0) return ['LOCAL', $known];
        if ($st = self::stateName($t)) return ['STATE', $st];
        return null;
    }

    /** Normalises a location from user input; halts with 400 when invalid. */
    public static function location($type, $state): array
    {
        $type = strtoupper(trim((string) $type));
        if (!isset(self::LOC_TYPES[$type])) sendError('Choose where the stock is: Hand stock, Local stock or Other state stock.', 400);
        $state = trim((string) $state);
        if ($type === 'HAND') return [$type, ''];
        if ($type === 'LOCAL') return [$type, self::city($state)];
        if ($state === '') sendError('Choose which state the stock is in.', 400);
        foreach (self::STATES as $st) if (strcasecmp($st, $state) === 0) return [$type, $st];
        return [$type, mb_substr($state, 0, 60)];
    }

    private static function current(string $stockId, string $type, string $state): float
    {
        $s = db()->prepare('SELECT quantity FROM `StockLevel` WHERE stockId=? AND locType=? AND state=?');
        $s->execute([$stockId, $type, $state]);
        $v = $s->fetchColumn();
        return $v === false ? 0.0 : (float) $v;
    }

    /** Adds $delta (can be negative) at one location and logs it. */
    public static function addLevel(string $stockId, string $type, string $state, float $delta, string $reason, ?string $userId, ?string $orderId = null, ?string $note = null): void
    {
        if (abs($delta) < 0.0001) return;
        $new = round(self::current($stockId, $type, $state) + $delta, 2);
        db()->prepare('INSERT INTO `StockLevel` (id,stockId,locType,state,quantity,updatedAt) VALUES (?,?,?,?,?,?)
                       ON DUPLICATE KEY UPDATE quantity=VALUES(quantity), updatedAt=VALUES(updatedAt)')
            ->execute([gen_id(), $stockId, $type, $state, $new, now_sql()]);
        db()->prepare('INSERT INTO `StockMovement` (id,stockId,locType,state,qty,balance,reason,orderId,note,userId,createdAt) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
            ->execute([gen_id(), $stockId, $type, $state, round($delta, 2), $new, $reason, $orderId, $note ? mb_substr($note, 0, 255) : null, $userId, now_sql()]);
        self::recalc($stockId);
    }

    /** Sets the quantity at one location (stock count / upload) and logs the difference. */
    public static function setLevel(string $stockId, string $type, string $state, float $qty, string $reason, ?string $userId, ?string $orderId = null, ?string $note = null): void
    {
        self::addLevel($stockId, $type, $state, round($qty, 2) - self::current($stockId, $type, $state), $reason, $userId, $orderId, $note);
    }

    public static function recalc(string $stockId): void
    {
        db()->prepare('UPDATE `Stock` SET availableStock=(SELECT COALESCE(SUM(quantity),0) FROM `StockLevel` WHERE stockId=?), lastUpdated=? WHERE id=?')
            ->execute([$stockId, now_sql(), $stockId]);
    }

    /** levels[stockId] = ['HAND'=>q, 'LOCAL'=>q, 'states'=>[state=>q]] */
    public static function levels(array $stockIds): array
    {
        $out = [];
        if (!$stockIds) return $out;
        $in = implode(',', array_fill(0, count($stockIds), '?'));
        $s = db()->prepare("SELECT stockId, locType, state, quantity FROM `StockLevel` WHERE stockId IN ($in)");
        $s->execute(array_values($stockIds));
        foreach ($s->fetchAll() as $r) {
            $o = &$out[$r['stockId']];
            $o = $o ?? ['HAND' => 0.0, 'LOCAL' => 0.0, 'local' => [], 'states' => []];
            if ($r['locType'] === 'STATE') $o['states'][$r['state']] = (float) $r['quantity'];
            elseif ($r['locType'] === 'LOCAL') { $o['local'][$r['state']] = (float) $r['quantity']; $o['LOCAL'] += (float) $r['quantity']; }
            else $o[$r['locType']] = (float) $r['quantity'];
            unset($o);
        }
        return $out;
    }

    /** Quantity on open orders not yet supplied, per stock item ("reserved"). */
    public static function reserved(?array $stockIds = null): array
    {
        $sql = "SELECT s.id, SUM(i.quantity - COALESCE(i.suppliedQty,0)) AS q FROM `CustomerOrderItem` i
                JOIN `CustomerOrder` o ON o.id=i.orderId
                JOIN `Stock` s ON (s.itemCode=i.itemCode OR (s.productId IS NOT NULL AND s.productId=i.productId))
                WHERE i.supplied=0 AND o.deliveryStatus IN ('PENDING','PARTIALLY_DELIVERED')";
        $params = [];
        if ($stockIds !== null) {
            if (!$stockIds) return [];
            $sql .= ' AND s.id IN (' . implode(',', array_fill(0, count($stockIds), '?')) . ')';
            $params = array_values($stockIds);
        }
        $out = [];
        try {
            $s = db()->prepare($sql . ' GROUP BY s.id'); $s->execute($params);
            foreach ($s->fetchAll() as $r) $out[$r['id']] = (float) $r['q'];
        } catch (Throwable $e) { error_log('StockLedger reserved: ' . $e->getMessage()); }
        return $out;
    }

    private static function findStock(string $itemCode, ?string $productId): ?string
    {
        $s = db()->prepare('SELECT id FROM `Stock` WHERE isActive=1 AND (itemCode=? OR (productId IS NOT NULL AND productId=?)) LIMIT 1');
        $s->execute([strtoupper(trim($itemCode)), $productId ?? '']);
        $id = $s->fetchColumn();
        return $id ?: null;
    }

    /**
     * Brings stock in line with an order: supplied lines are taken out of
     * stock, lines un-ticked (or the order deleted / edited) are put back to
     * where they came from. Safe to call after any change to the order.
     */
    public static function syncOrder(string $orderId, ?string $userId): void
    {
        try {
            // v11.67: an old order uploaded from Excel was supplied long ago — it never takes stock out
            try { $im = db()->prepare('SELECT importedAt FROM `CustomerOrder` WHERE id=?'); $im->execute([$orderId]); if ($im->fetchColumn()) return; } catch (Throwable $e) {}
            self::ensure();
            $want = [];
            $s = db()->prepare('SELECT itemCode, productId, SUM(CASE WHEN supplied=1 THEN quantity ELSE COALESCE(suppliedQty,0) END) AS q FROM `CustomerOrderItem` WHERE orderId=? GROUP BY itemCode, productId');
            $s->execute([$orderId]);
            foreach ($s->fetchAll() as $r) {
                $sid = self::findStock((string) $r['itemCode'], $r['productId']);
                if ($sid) $want[$sid] = ($want[$sid] ?? 0) + (float) $r['q'];
            }
            $have = [];
            $s = db()->prepare('SELECT stockId, -SUM(qty) AS q FROM `StockMovement` WHERE orderId=? GROUP BY stockId');
            $s->execute([$orderId]);
            foreach ($s->fetchAll() as $r) $have[$r['stockId']] = (float) $r['q'];
            $no = db()->prepare('SELECT c.companyName, o.orderDate FROM `CustomerOrder` o LEFT JOIN `Customer` c ON c.id=o.customerId WHERE o.id=?');
            $no->execute([$orderId]); $o = $no->fetch();
            $ref = 'Order' . ($o ? ' — ' . ($o['companyName'] ?: 'customer') . ' ' . date('d-m-Y', strtotime($o['orderDate'])) : '');

            foreach (array_unique(array_merge(array_keys($want), array_keys($have))) as $sid) {
                $diff = round(($want[$sid] ?? 0) - ($have[$sid] ?? 0), 2);
                if ($diff > 0) self::deduct($sid, $diff, $userId, $orderId, $ref . ' supplied');
                elseif ($diff < 0) self::restore($sid, -$diff, $userId, $orderId, $ref . ' — supply undone');
            }
        } catch (Throwable $e) { error_log('StockLedger syncOrder: ' . $e->getMessage()); }
    }

    private static function deduct(string $sid, float $qty, ?string $userId, string $orderId, string $note): void
    {
        $s = db()->prepare('SELECT locType, state, quantity FROM `StockLevel` WHERE stockId=? AND quantity>0');
        $s->execute([$sid]);
        $lv = $s->fetchAll();
        usort($lv, fn($a, $b) => [self::DEDUCT_ORDER[$a['locType']] ?? 9, -(float) $a['quantity']] <=> [self::DEDUCT_ORDER[$b['locType']] ?? 9, -(float) $b['quantity']]);
        foreach ($lv as $l) {
            if ($qty <= 0) break;
            $take = min($qty, (float) $l['quantity']);
            self::addLevel($sid, $l['locType'], $l['state'], -$take, 'ORDER_SUPPLIED', $userId, $orderId, $note);
            $qty = round($qty - $take, 2);
        }
        // Not enough anywhere: Hand stock goes negative so the shortage shows.
        if ($qty > 0) self::addLevel($sid, 'HAND', '', -$qty, 'ORDER_SUPPLIED', $userId, $orderId, $note . ' (short)');
    }

    private static function restore(string $sid, float $qty, ?string $userId, string $orderId, string $note): void
    {
        $s = db()->prepare('SELECT locType, state, -SUM(qty) AS q FROM `StockMovement` WHERE stockId=? AND orderId=? GROUP BY locType, state HAVING q>0 ORDER BY MAX(createdAt) DESC');
        $s->execute([$sid, $orderId]);
        foreach ($s->fetchAll() as $m) {
            if ($qty <= 0) break;
            $back = min($qty, (float) $m['q']);
            self::addLevel($sid, $m['locType'], $m['state'], $back, 'ORDER_RESTORED', $userId, $orderId, $note);
            $qty = round($qty - $back, 2);
        }
    }
}

if (!function_exists('qtyfmt')) { function qtyfmt(float $q): string { return rtrim(rtrim(number_format($q, 2, '.', ''), '0'), '.'); } }

class StockController
{
    // Upload / template columns (A–O). The first 13 match the old template so old files still import.
    private const COLS = ['Item Type','Product Master','Product Family','Product Subfamily','Item Group','Category','ItemCode','ItemName',
                          'InStock','NetPrice','Xceed-LP','EDD','RAD','Brand','Minimum Stock'];

    public function __construct() { StockLedger::ensure(); stock_guard_schema(); }

    // GET /api/products/stock?search=&brand=&loc=HAND|LOCAL|STATE:<state>&status=low|out|ok&inStockOnly=
    public function index(): void
    {
        authenticate();
        [$page, $limit, $offset] = paginate(500);
        $search = qp('search',''); $categoryId = qp('categoryId',''); $brand = qp('brand','');
        $itemGroup = qp('itemGroup',''); $inStockOnly = qp('inStockOnly',''); $status = qp('status',''); $loc = qp('loc','');

        $where=['s.isActive=1']; $params=[];
        if($search){$like="%$search%";$where[]='(s.itemCode LIKE ? OR s.itemName LIKE ? OR s.itemGroup LIKE ? OR s.brand LIKE ? OR s.extraInfo LIKE ? OR s.description LIKE ?)';$params=array_merge($params,[$like,$like,$like,$like,$like,$like]);}
        if($categoryId){$where[]='s.categoryId=?';$params[]=$categoryId;}
        if($itemGroup){$where[]='s.itemGroup=?';$params[]=$itemGroup;}
        if($brand==='__none'){$where[]="(s.brand IS NULL OR s.brand='')";}
        elseif($brand){$where[]='s.brand=?';$params[]=$brand;}
        if($inStockOnly==='true'){$where[]='s.availableStock>0';}
        if($status==='out'){$where[]='s.availableStock<=0';}
        elseif($status==='low'){$where[]='s.availableStock>0 AND s.minimumStock>0 AND s.availableStock<=s.minimumStock';}
        if($loc){
            [$lt,$ls]=array_pad(explode(':',$loc,2),2,'');
            $where[]='EXISTS (SELECT 1 FROM `StockLevel` l WHERE l.stockId=s.id AND l.locType=? AND l.quantity<>0'.($ls!==''?' AND l.state=?':'').')';
            $params[]=strtoupper($lt); if($ls!=='') $params[]=$ls;
        }
        $w='WHERE '.implode(' AND ',$where);

        $s=db()->prepare("SELECT COUNT(*) FROM `Stock` s $w");$s->execute($params);
        $total=(int)$s->fetchColumn();
        $s2=db()->prepare(
            "SELECT s.*, c.id AS cat_id,c.name AS cat_name,c.color AS cat_color,
                    p.id AS prod_id,p.itemCode AS prod_code,p.productName,p.unit,
                    EXISTS(SELECT 1 FROM `StockMovement` m WHERE m.stockId=s.id) AS hasHistory
             FROM `Stock` s LEFT JOIN `Category` c ON c.id=s.categoryId LEFT JOIN `Product` p ON p.id=s.productId
             $w ORDER BY s.brand IS NULL, s.brand ASC, s.itemGroup ASC, s.itemName ASC LIMIT ? OFFSET ?"
        );
        $s2->execute(array_merge($params,[$limit,$offset]));
        $rows=$s2->fetchAll();
        $ids=array_column($rows,'id');
        $lv=StockLedger::levels($ids); $res=StockLedger::reserved($ids);
        $items=array_map(fn($r)=>$this->shape($r,$lv[$r['id']]??null,$res[$r['id']]??0),$rows);
        sendPaginated($items,$total,$page,$limit,'Stock fetched');
    }

    // GET /api/products/stock/meta — brands, states that hold stock, location types, all states
    public function meta(): void
    {
        authenticate();
        $brands=db()->query("SELECT DISTINCT brand FROM `Stock` WHERE isActive=1 AND brand IS NOT NULL AND brand<>'' ORDER BY brand")->fetchAll(PDO::FETCH_COLUMN);
        $states=db()->query("SELECT l.state, SUM(l.quantity) q, COUNT(*) n FROM `StockLevel` l JOIN `Stock` s ON s.id=l.stockId AND s.isActive=1
                             WHERE l.locType='STATE' AND l.state<>'' GROUP BY l.state HAVING SUM(ABS(l.quantity))>0 ORDER BY l.state")->fetchAll();
        $localRows=db()->query("SELECT l.state, SUM(l.quantity) q, COUNT(*) n FROM `StockLevel` l JOIN `Stock` s ON s.id=l.stockId AND s.isActive=1
                             WHERE l.locType='LOCAL' GROUP BY l.state HAVING SUM(ABS(l.quantity))>0 ORDER BY l.state")->fetchAll();
        $tot=db()->query("SELECT l.locType, SUM(l.quantity) q FROM `StockLevel` l JOIN `Stock` s ON s.id=l.stockId AND s.isActive=1 GROUP BY l.locType")->fetchAll(PDO::FETCH_KEY_PAIR);
        $catBrands=[];
        try { $catBrands=db()->query("SELECT DISTINCT brand FROM `CustomerOrderItem` WHERE brand IS NOT NULL AND brand<>'' ORDER BY brand LIMIT 100")->fetchAll(PDO::FETCH_COLUMN); } catch(Throwable $e) {}
        sendSuccess([
            'brands'=>array_values($brands),
            'suggestedBrands'=>array_values(array_unique(array_merge($brands,$catBrands))),
            'stateStock'=>array_map(fn($r)=>['state'=>$r['state'],'quantity'=>(float)$r['q'],'items'=>(int)$r['n']],$states),
            'totals'=>['HAND'=>(float)($tot['HAND']??0),'LOCAL'=>(float)($tot['LOCAL']??0),'STATE'=>(float)($tot['STATE']??0)],
            'localStock'=>array_map(fn($r)=>['city'=>$r['state'],'quantity'=>(float)$r['q'],'items'=>(int)$r['n']],$localRows),
            'localCities'=>array_values(array_unique(array_merge(StockLedger::LOCAL_CITIES,array_values(array_filter(array_column($localRows,'state')))))),
            'locTypes'=>array_map(fn($k,$v)=>['value'=>$k,'label'=>$v],array_keys(StockLedger::LOC_TYPES),StockLedger::LOC_TYPES),
            'states'=>StockLedger::STATES,
        ]);
    }

    // GET /api/products/stock/brands — brand-wise summary: items, quantity per place, total, value, low / out
    public function brands(): void
    {
        authenticate();
        $out=[];
        $rows=db()->query("SELECT COALESCE(NULLIF(TRIM(brand),''),'') AS b, COUNT(*) items, SUM(availableStock) qty,
                                  SUM(GREATEST(availableStock,0)*netPrice) value,
                                  SUM(availableStock<=0) outN, SUM(availableStock>0 AND minimumStock>0 AND availableStock<=minimumStock) lowN
                           FROM `Stock` WHERE isActive=1 GROUP BY b ORDER BY b=''")->fetchAll();
        foreach($rows as $r) $out[$r['b']]=['brand'=>$r['b'],'items'=>(int)$r['items'],'total'=>(float)$r['qty'],'value'=>round((float)$r['value'],2),
            'out'=>(int)$r['outN'],'low'=>(int)$r['lowN'],'hand'=>0.0,'local'=>[],'states'=>[],'localTotal'=>0.0,'stateTotal'=>0.0];
        $lv=db()->query("SELECT COALESCE(NULLIF(TRIM(s.brand),''),'') AS b, l.locType, l.state, SUM(l.quantity) q
                         FROM `StockLevel` l JOIN `Stock` s ON s.id=l.stockId AND s.isActive=1 GROUP BY b, l.locType, l.state")->fetchAll();
        foreach($lv as $r){
            if(!isset($out[$r['b']])) continue;
            $o=&$out[$r['b']]; $q=(float)$r['q'];
            if($r['locType']==='HAND') $o['hand']+=$q;
            elseif($r['locType']==='LOCAL'){ $o['local'][$r['state']]=$q; $o['localTotal']+=$q; }
            else { $o['states'][$r['state']]=$q; $o['stateTotal']+=$q; }
            unset($o);
        }
        $res=StockLedger::reserved(); $onOrder=[];
        if($res){
            $ids=array_keys($res); $in=implode(',',array_fill(0,count($ids),'?'));
            $st=db()->prepare("SELECT id, COALESCE(NULLIF(TRIM(brand),''),'') b FROM `Stock` WHERE id IN ($in)"); $st->execute($ids);
            foreach($st->fetchAll() as $r) $onOrder[$r['b']]=($onOrder[$r['b']]??0)+$res[$r['id']];
        }
        foreach($out as $b=>&$o){ ksort($o['local']); ksort($o['states']); $o['onOrder']=(float)($onOrder[$b]??0); $o['local']=(object)$o['local']; $o['states']=(object)$o['states']; }
        unset($o);
        // biggest brands first, "no brand" last
        $list=array_values($out);
        usort($list,fn($a,$b)=>[$a['brand']==='',-$a['total']]<=>[$b['brand']==='',-$b['total']]);
        sendSuccess(['brands'=>$list]);
    }

    // GET /api/products/stock/brands/export — the brand-wise list as Excel (summary + one sheet per brand)
    public function brandsExport(): void
    {
        authenticate();
        $wb=new StyledXlsxWriter();
        $rows=db()->query("SELECT * FROM `Stock` WHERE isActive=1 ORDER BY COALESCE(NULLIF(TRIM(brand),''),'~'), itemGroup, itemName")->fetchAll();
        $lv=StockLedger::levels(array_column($rows,'id'));
        $places=[]; // column order: Hand, Local cities, states
        foreach($lv as $l){ foreach(array_keys($l['local']) as $c) $places['L:'.$c]=true; foreach(array_keys($l['states']) as $c) $places['S:'.$c]=true; }
        ksort($places);
        $head=array_merge(['Item code','Item name','Description','Item group','Hand stock'],array_map(fn($k)=>substr($k,0,2)==='L:'?'Local - '.(substr($k,2)?:'(no city)'):substr($k,2),array_keys($places)),['Total','Min','Net price','Value']);
        $byBrand=[];
        foreach($rows as $r) $byBrand[trim((string)$r['brand'])?:'No brand'][]=$r;
        $sum=$wb->addSheet('Brand-wise');
        $wb->setWidths($sum,[24,10,14,14,14,14,14,10,10]);
        $wb->addRow($sum,['Brand','Items','Hand stock','Local stock','State stock','Total qty','Value (Rs)','Low','Out'],'header');
        $line=function($r) use ($lv,$places){
            $l=$lv[$r['id']]??['HAND'=>0,'local'=>[],'states'=>[]];
            $cells=[$r['itemCode'],$r['itemName'],(string)($r['description']??''),$r['itemGroup'],(float)$l['HAND']];
            foreach(array_keys($places) as $k) $cells[]=(float)(substr($k,0,2)==='L:'?($l['local'][substr($k,2)]??0):($l['states'][substr($k,2)]??0));
            return array_merge($cells,[(float)$r['availableStock'],(float)$r['minimumStock'],(float)$r['netPrice'],round(max(0,(float)$r['availableStock'])*(float)$r['netPrice'],2)]);
        };
        foreach($byBrand as $brand=>$items){
            $h=$lo=$st=$tot=$val=$low=$out=0;
            foreach($items as $r){ $l=$lv[$r['id']]??['HAND'=>0,'LOCAL'=>0,'states'=>[]]; $h+=$l['HAND']; $lo+=$l['LOCAL']; $st+=array_sum($l['states']);
                $tot+=(float)$r['availableStock']; $val+=max(0,(float)$r['availableStock'])*(float)$r['netPrice'];
                if((float)$r['availableStock']<=0) $out++; elseif((float)$r['minimumStock']>0&&(float)$r['availableStock']<=(float)$r['minimumStock']) $low++; }
            $wb->addRow($sum,[$brand,count($items),$h,$lo,$st,$tot,round($val,2),$low,$out]);
            $sh=$wb->addSheet(mb_substr(preg_replace('/[\[\]\*\?\/\\\\:]/','-',$brand),0,31));
            $wb->setWidths($sh,array_merge([20,34,40,14,12],array_fill(0,count($places),13),[10,8,11,12]));
            $wb->addRow($sh,$head,'header',28);
            foreach($items as $r) $wb->addRow($sh,$line($r));
            $wb->freeze($sh,1);
        }
        header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        header('Content-Disposition: attachment; filename="stock-brand-wise-'.date('Y-m-d').'.xlsx"');
        echo $wb->output(); exit;
    }

    /* ── v11.73: items waiting for confirmation, duplicates, code & description list ── */
    private const SRC_LABEL=['PRICE_REQUEST'=>'Price request','QUOTATION'=>'Quotation','ORDER'=>'Order','PURCHASE_ORDER'=>'Purchase order','PRODUCT'=>'Products page','OTHER'=>'Other page'];

    /** A code added to stock by hand → its waiting entry (if any) is done. */
    private static function closePending(string $code, string $stockId, ?string $uid): void
    {
        try { db()->prepare("UPDATE `StockPending` SET status='ADDED', stockId=?, decidedById=?, decidedAt=?, note=COALESCE(note,'Added on the Stock page') WHERE codeKey=? AND status='PENDING'")
                  ->execute([$stockId,$uid,now_sql(),stock_code_key($code)]); } catch(Throwable $e) {}
    }

    // GET /api/products/stock/pending?status=PENDING|ADDED|REJECTED
    public function pending(): void
    {
        $auth=authenticate();
        $st=strtoupper((string)qp('status','PENDING')); if(!in_array($st,['PENDING','ADDED','REJECTED'],true)) $st='PENDING';
        $s=db()->prepare("SELECT p.*, u.name AS requestedByName, d.name AS decidedByName, k.itemCode AS stockCode, k.itemName AS stockName
                          FROM `StockPending` p LEFT JOIN `User` u ON u.id=p.requestedById LEFT JOIN `User` d ON d.id=p.decidedById LEFT JOIN `Stock` k ON k.id=p.stockId
                          WHERE p.status=? ORDER BY ".($st==='PENDING'?'p.createdAt DESC':'p.decidedAt DESC')." LIMIT 300");
        $s->execute([$st]);
        $rows=array_map(function($r){
            $r['price']=$r['price']===null?null:(float)$r['price']; $r['times']=(int)$r['times'];
            $r['sources']=json_decode((string)$r['sources'],true)?:[];
            $r['sourceLabel']=self::SRC_LABEL[$r['source']]??$r['source'];
            $r['duplicate']=$r['status']==='PENDING'?stock_find_duplicate($r['itemCode'],$r['itemName'],$r['brand']):null;
            return $r;
        },$s->fetchAll());
        $c=db()->query("SELECT status, COUNT(*) n FROM `StockPending` GROUP BY status")->fetchAll(PDO::FETCH_KEY_PAIR);
        sendSuccess(['items'=>$rows,'counts'=>['PENDING'=>(int)($c['PENDING']??0),'ADDED'=>(int)($c['ADDED']??0),'REJECTED'=>(int)($c['REJECTED']??0)],
                     'canDecide'=>(ROLE_LEVELS[$auth['role']]??0)>=ROLE_LEVELS['ADMIN']]);
    }

    private function pendingRow(string $id): array
    {
        $s=db()->prepare('SELECT * FROM `StockPending` WHERE id=?'); $s->execute([$id]); $p=$s->fetch();
        if(!$p) sendError('Not found.',404);
        if($p['status']!=='PENDING') sendError('Already decided — '.strtolower($p['status']).'.',400);
        return $p;
    }

    // POST /api/products/stock/pending/:id/add — { itemCode, itemName, brand, description (needed), itemGroup, minimumStock, netPrice }
    public function pendingAdd(string $id): void
    {
        $auth=authenticate(); require_admin($auth);
        $p=$this->pendingRow($id); $b=request_body();
        $code=strtoupper(trim((string)($b['itemCode']??$p['itemCode'])));
        $name=trim((string)($b['itemName']??$p['itemName']));
        $brand=trim((string)($b['brand']??$p['brand']??''))?:null;
        $desc=trim((string)($b['description']??$p['description']??''));
        if($code===''||$name==='') sendError('Item code and item name are needed.',400);
        if($desc==='') sendError('Write a description before adding it to stock (what it is, size / grade, where it is used).',400);
        stock_refuse_duplicate($code,$name,$brand);
        $pid=$p['productId'];
        if($code!==strtoupper($p['itemCode'])||!$pid){ $reg=product_register($code,$name,['brand'=>$brand,'unit'=>$p['unit'],'category'=>$p['category'],'stock'=>'none']); $pid=$reg['id']?:$pid; }
        $sid=stock_insert_confirmed(['itemCode'=>$code,'itemName'=>$name,'brand'=>$brand,'description'=>$desc,'itemGroup'=>$b['itemGroup']??null,
            'minimumStock'=>$b['minimumStock']??null,'netPrice'=>($b['netPrice']??'')!==''?$b['netPrice']:$p['price'],'productId'=>null],$auth['id'],$p['source']);
        if($pid){ try{ db()->prepare('UPDATE `Stock` SET productId=? WHERE id=?')->execute([$pid,$sid]); }catch(Throwable $e){} }
        db()->prepare("UPDATE `StockPending` SET status='ADDED', stockId=?, itemCode=?, itemName=?, brand=?, description=?, decidedById=?, decidedAt=?, note=? WHERE id=?")
            ->execute([$sid,$code,$name,$brand,$desc,$auth['id'],now_sql(),'Added to stock',$id]);
        log_activity($auth['id'],'STOCK_ITEM_CONFIRMED','Stock',$sid,['code'=>$code,'from'=>$p['source'],'ref'=>$p['sourceRef']]);
        $this->sendOne($sid,"$code added to stock",201);
    }

    // POST /api/products/stock/pending/:id/link — { stockId } it is the same as an item already in stock
    public function pendingLink(string $id): void
    {
        $auth=authenticate(); require_admin($auth);
        $p=$this->pendingRow($id); $b=request_body();
        $s=db()->prepare('SELECT id,itemCode,productId FROM `Stock` WHERE id=?'); $s->execute([(string)($b['stockId']??'')]); $st=$s->fetch();
        if(!$st) sendError('Choose the stock item it is the same as.',400);
        if($p['productId']&&!$st['productId']){ try{ db()->prepare('UPDATE `Stock` SET productId=? WHERE id=?')->execute([$p['productId'],$st['id']]); }catch(Throwable $e){} }
        db()->prepare("UPDATE `StockPending` SET status='ADDED', stockId=?, decidedById=?, decidedAt=?, note=? WHERE id=?")
            ->execute([$st['id'],$auth['id'],now_sql(),'Same as '.$st['itemCode'].' (already in stock)',$id]);
        log_activity($auth['id'],'STOCK_ITEM_LINKED','Stock',$st['id'],['pending'=>$p['itemCode']]);
        sendSuccess([],$p['itemCode'].' is the same as '.$st['itemCode'].' — nothing new added');
    }

    // POST /api/products/stock/pending/:id/reject — { note } not a stock item
    public function pendingReject(string $id): void
    {
        $auth=authenticate(); require_admin($auth);
        $p=$this->pendingRow($id); $b=request_body();
        db()->prepare("UPDATE `StockPending` SET status='REJECTED', decidedById=?, decidedAt=?, note=? WHERE id=?")
            ->execute([$auth['id'],now_sql(),mb_substr(trim((string)($b['note']??''))?:'Not a stock item',0,500),$id]);
        log_activity($auth['id'],'STOCK_ITEM_REJECTED','StockPending',$id,['code'=>$p['itemCode']]);
        sendSuccess([],$p['itemCode'].' will not be added to stock');
    }

    // POST /api/products/stock/pending/:id/reopen — an added-by-mistake "not a stock item" goes back to waiting
    public function pendingReopen(string $id): void
    {
        $auth=authenticate(); require_admin($auth);
        $s=db()->prepare("UPDATE `StockPending` SET status='PENDING', decidedById=NULL, decidedAt=NULL, note=NULL WHERE id=? AND status='REJECTED'"); $s->execute([$id]);
        if(!$s->rowCount()) sendError('Only items marked "not a stock item" can be asked again.',400);
        sendSuccess([],'Back on the waiting list');
    }

    // GET /api/products/stock/duplicates — items already in stock that look like the same item
    public function duplicates(): void
    {
        authenticate();
        $rows=db()->query('SELECT id,itemCode,itemName,brand,availableStock,description FROM `Stock` WHERE isActive=1 ORDER BY itemCode')->fetchAll();
        $by=[];
        foreach($rows as $r){ $by['c:'.stock_code_key($r['itemCode'])][]=$r; $nk=stock_name_key($r['itemName']); $bk=stock_name_key($r['brand']); if($nk!==''&&$bk!=='') $by['n:'.$bk.'|'.$nk][]=$r; }
        $groups=[]; $seen=[];
        foreach($by as $k=>$list){
            if(count($list)<2) continue;
            $ids=array_column($list,'id'); sort($ids); $sig=implode(',',$ids); if(isset($seen[$sig])) continue; $seen[$sig]=1;
            $groups[]=['why'=>$k[0]==='c'?'Same code (written differently)':'Same brand and name, different code',
                       'items'=>array_map(fn($r)=>['id'=>$r['id'],'itemCode'=>$r['itemCode'],'itemName'=>$r['itemName'],'brand'=>$r['brand'],'qty'=>(float)$r['availableStock'],'description'=>$r['description']],$list)];
        }
        sendSuccess(['groups'=>$groups]);
    }

    // GET /api/products/stock/descriptions/template?brand=&missing=1 — v11.74: the items (code, brand, name, description) to fill in Excel
    public function descTemplate(): void
    {
        authenticate();
        $w=['isActive=1']; $p=[];
        if(($b=qp('brand',''))!==''){ if($b==='__none') $w[]="(brand IS NULL OR brand='')"; else { $w[]='brand=?'; $p[]=$b; } }
        if(qp('missing')==='1') $w[]="(description IS NULL OR description='')";
        $s=db()->prepare('SELECT itemCode,brand,itemName,itemGroup,description FROM `Stock` WHERE '.implode(' AND ',$w)." ORDER BY COALESCE(NULLIF(TRIM(brand),''),'~'), itemCode");
        $s->execute($p);
        $wb=new StyledXlsxWriter();
        $sh=$wb->addSheet('Descriptions');
        $wb->setWidths($sh,[22,16,38,16,60]);
        $wb->addRow($sh,['Item code','Brand','Item name','Item group','Description'],'header',22);
        foreach($s->fetchAll() as $r) $wb->addRow($sh,[$r['itemCode'],(string)$r['brand'],$r['itemName'],(string)$r['itemGroup'],(string)$r['description']]);
        $wb->freeze($sh,1);
        $h=$wb->addSheet('How to fill');
        $wb->setWidths($h,[110]);
        foreach(['Write or correct the Description column, then upload this file on Stock > Code & description > Upload descriptions.',
                 'Rows are matched by Item code ("APKT 1604" = "APKT-1604"). A row with no code is matched by Brand + Item name.',
                 'Only the description is changed — code, brand and name in this file are for reference.',
                 'A blank Description is skipped (it never deletes a description). You see every change before it is saved.',
                 'Any sheet with an "Item code" (or Code / Part no.) column and a "Description" column works — e.g. a supplier price list.'] as $t) $wb->addRow($h,[$t]);
        header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        header('Content-Disposition: attachment; filename="stock-descriptions-'.date('Y-m-d').'.xlsx"');
        echo $wb->output(); exit;
    }

    // POST /api/products/stock/descriptions/import  multipart file, mode=check|save, onlyEmpty=1
    public function descImport(): void
    {
        $auth=authenticate(); require_admin($auth);
        if(empty($_FILES['file'])||$_FILES['file']['error']!==UPLOAD_ERR_OK) sendError('Choose the Excel file (.xlsx or .csv).',400);
        $tmp=$_FILES['file']['tmp_name']; $name=(string)($_FILES['file']['name']??'');
        if(preg_match('/\.csv$/i',$name)){ $rows=[]; if(($fh=fopen($tmp,'r'))!==false){ while(($r=fgetcsv($fh))!==false) $rows[]=$r; fclose($fh);} $sheets=[['name'=>'CSV','rows'=>$rows]]; }
        else { try{ $sheets=XlsxReader::readAllSheets($tmp); }catch(\Exception $e){ sendError('Could not read the file: '.$e->getMessage(),400); } }
        $save=($_POST['mode']??'check')==='save'; $onlyEmpty=!empty($_POST['onlyEmpty'])&&$_POST['onlyEmpty']!=='0';
        // stock items by code key and by brand|name
        $byCode=[]; $byName=[];
        foreach(db()->query('SELECT id,itemCode,itemName,brand,description FROM `Stock`')->fetchAll() as $r){
            $byCode[stock_code_key($r['itemCode'])]=$r;
            $nk=stock_name_key($r['itemName']); if($nk!=='') $byName[stock_name_key($r['brand']).'|'.$nk]=$r;
        }
        $norm=fn($h)=>preg_replace('/[^a-z]/','',mb_strtolower((string)$h));
        $out=[]; $cnt=['update'=>0,'same'=>0,'notFound'=>0,'blank'=>0,'repeat'=>0,'kept'=>0]; $done=[]; $seen=[]; $usedSheets=[];
        foreach($sheets as $sh){
            $hdr=null; $ci=$di=$bi=$ni=null;
            foreach(array_slice($sh['rows'],0,15,true) as $i=>$row){
                $c=$d=$b=$n=null;
                foreach((array)$row as $k=>$v){ $h=$norm($v);
                    if($c===null&&in_array($h,['itemcode','code','partno','partnumber','productcode','itemno','catalogueno','catno','ordercode','article','articleno','sku'],true)) $c=$k;
                    elseif($d===null&&in_array($h,['description','desc','itemdescription','productdescription','details','specification','spec'],true)) $d=$k;
                    elseif($b===null&&in_array($h,['brand','make','manufacturer'],true)) $b=$k;
                    elseif($n===null&&in_array($h,['itemname','name','productname','item','product'],true)) $n=$k; }
                if($d!==null&&($c!==null||$n!==null)){ $hdr=$i; $ci=$c; $di=$d; $bi=$b; $ni=$n; break; }
            }
            if($hdr===null) continue;
            $usedSheets[]=$sh['name'];
            foreach($sh['rows'] as $i=>$row){
                if($i<=$hdr||!$row) continue;
                $code=$ci!==null?trim((string)($row[$ci]??'')):''; $desc=trim((string)($row[$di]??''));
                $brand=$bi!==null?trim((string)($row[$bi]??'')):''; $iname=$ni!==null?trim((string)($row[$ni]??'')):'';
                if($code===''&&$iname==='') continue;
                $line=['sheet'=>$sh['name'],'row'=>$i+1,'code'=>$code?:$iname,'new'=>mb_substr($desc,0,2000)];
                $st=$code!==''?($byCode[stock_code_key($code)]??null):null;
                if(!$st&&$iname!=='') $st=$byName[stock_name_key($brand).'|'.stock_name_key($iname)]??null;
                if(!$st){ $line['status']='notFound'; $cnt['notFound']++; $out[]=$line; continue; }
                $line+=['id'=>$st['id'],'itemCode'=>$st['itemCode'],'itemName'=>$st['itemName'],'brand'=>$st['brand'],'old'=>(string)$st['description']];
                if($desc===''){ $line['status']='blank'; $cnt['blank']++; }
                elseif(isset($seen[$st['id']])){ $line['status']='repeat'; $cnt['repeat']++; }   // the first row for an item wins
                elseif(($seen[$st['id']]=1)&&trim((string)$st['description'])===$desc){ $line['status']='same'; $cnt['same']++; }
                elseif($onlyEmpty&&trim((string)$st['description'])!==''){ $line['status']='kept'; $cnt['kept']++; }
                else { $line['status']='update'; $cnt['update']++; $done[$st['id']]=$line['new']; }
                $out[]=$line;
            }
        }
        if(!$usedSheets) sendError('No sheet with an "Item code" (or Item name) column and a "Description" column was found. Use the description template.',400);
        if($save&&$done){
            $u=db()->prepare('UPDATE `Stock` SET description=?, lastUpdated=?, updatedAt=? WHERE id=?');
            foreach($done as $id=>$d) $u->execute([$d,now_sql(),now_sql(),$id]);
            log_activity($auth['id'],'STOCK_DESCRIPTIONS_UPLOADED','Stock',null,['file'=>mb_substr($name,0,120),'updated'=>count($done)]);
        }
        $order=['update'=>0,'notFound'=>1,'kept'=>2,'repeat'=>3,'blank'=>4,'same'=>5];
        usort($out,fn($a,$b)=>[$order[$a['status']],$a['sheet'],$a['row']]<=>[$order[$b['status']],$b['sheet'],$b['row']]);
        sendSuccess(['saved'=>$save,'counts'=>$cnt,'rows'=>array_slice($out,0,1000),'sheets'=>$usedSheets],
            $save?(count($done).' description'.(count($done)===1?'':'s').' saved'):'Checked — nothing saved yet');
    }

    // GET /api/products/stock/catalogue?brand=&search= — brand-wise, item-code-wise descriptions
    public function catalogue(): void
    {
        authenticate();
        $w=['s.isActive=1']; $p=[];
        if(($b=qp('brand',''))!==''){ if($b==='__none') $w[]="(s.brand IS NULL OR s.brand='')"; else { $w[]='s.brand=?'; $p[]=$b; } }
        if(($q=trim((string)qp('search','')))!==''){ $w[]='(s.itemCode LIKE ? OR s.itemName LIKE ? OR s.description LIKE ? OR s.brand LIKE ?)'; array_push($p,"%$q%","%$q%","%$q%","%$q%"); }
        if(qp('missing')==='1') $w[]="(s.description IS NULL OR s.description='')";
        $s=db()->prepare("SELECT s.id,s.itemCode,s.itemName,s.brand,s.itemGroup,s.description,s.availableStock,s.netPrice,s.addedFrom,s.confirmedAt,u.name AS confirmedByName, p.unit
                          FROM `Stock` s LEFT JOIN `User` u ON u.id=s.confirmedById LEFT JOIN `Product` p ON p.id=s.productId
                          WHERE ".implode(' AND ',$w)." ORDER BY COALESCE(NULLIF(TRIM(s.brand),''),'~'), s.itemCode");
        $s->execute($p);
        $out=[]; $missing=0;
        foreach($s->fetchAll() as $r){
            $k=trim((string)$r['brand']);
            if(!$r['description']) $missing++;
            $out[$k]['brand']=$k; $out[$k]['items'][]=['id'=>$r['id'],'itemCode'=>$r['itemCode'],'itemName'=>$r['itemName'],'itemGroup'=>$r['itemGroup'],'description'=>$r['description'],
                'unit'=>$r['unit'],'qty'=>(float)$r['availableStock'],'netPrice'=>(float)$r['netPrice'],'addedFrom'=>$r['addedFrom'],'confirmedAt'=>$r['confirmedAt'],'confirmedBy'=>$r['confirmedByName']];
        }
        sendSuccess(['brands'=>array_values($out),'missingDescriptions'=>$missing]);
    }

    // GET /api/products/stock/alerts
    public function alerts(): void
    {
        authenticate();
        $s=db()->query('SELECT s.*,c.name AS cat_name,c.color AS cat_color FROM `Stock` s LEFT JOIN `Category` c ON c.id=s.categoryId WHERE s.isActive=1');
        $all=$s->fetchAll();
        $res=StockLedger::reserved();
        $out=fn($v)=>$v&&$v['cat_name']?['id'=>$v['categoryId'],'name'=>$v['cat_name'],'color'=>$v['cat_color']]:null;
        $outOfStock=$lowStock=$excessStock=$shortForOrders=[];
        foreach($all as $r){
            $av=(float)$r['availableStock'];$mn=(float)$r['minimumStock'];$rv=$res[$r['id']]??0;
            $r['categoryRef']=$out($r); $r['reserved']=$rv;
            if($av<=0) $outOfStock[]=$r;
            elseif($av>0&&$av<=$mn) $lowStock[]=$r;
            elseif($mn>0&&$av>$mn*3) $excessStock[]=$r;
            if($rv>0&&$rv>$av) $shortForOrders[]=$r;
        }
        sendSuccess(['outOfStock'=>$outOfStock,'lowStock'=>$lowStock,'excessStock'=>$excessStock,'shortForOrders'=>$shortForOrders,
            'summary'=>['outOfStock'=>count($outOfStock),'lowStock'=>count($lowStock),'excessStock'=>count($excessStock),'shortForOrders'=>count($shortForOrders),'total'=>count($all)]]);
    }

    // GET /api/products/stock/stats
    public function stats(): void
    {
        authenticate();
        $total=(int)db()->query('SELECT COUNT(*) FROM `Stock` WHERE isActive=1')->fetchColumn();
        $inStock=(int)db()->query('SELECT COUNT(*) FROM `Stock` WHERE isActive=1 AND availableStock>0')->fetchColumn();
        $low=(int)db()->query('SELECT COUNT(*) FROM `Stock` WHERE isActive=1 AND availableStock>0 AND minimumStock>0 AND availableStock<=minimumStock')->fetchColumn();
        $s=db()->query('SELECT availableStock,netPrice FROM `Stock` WHERE isActive=1');$rows=$s->fetchAll();
        $value=array_reduce($rows,fn($c,$r)=>$c+max(0,(float)$r['availableStock'])*(float)$r['netPrice'],0);
        $groups=db()->query("SELECT DISTINCT itemGroup FROM `Stock` WHERE isActive=1 AND itemGroup IS NOT NULL AND itemGroup!='' ORDER BY itemGroup")->fetchAll(PDO::FETCH_COLUMN);
        sendSuccess(['total'=>$total,'inStock'=>$inStock,'outOfStock'=>$total-$inStock,'lowStock'=>$low,'reservedItems'=>count(StockLedger::reserved()),'stockValue'=>round($value,2),'itemGroups'=>array_values($groups)]);
    }

    // GET /api/products/stock/template — one sheet per place; the sheet name says where the stock is
    public function template(): void
    {
        authenticate();
        $wb=new StyledXlsxWriter();
        $cols=array_merge(self::COLS,['Location (optional)']);
        $widths=[11,18,16,18,14,10,20,34,10,11,11,12,16,14,14,20];
        $sheets=[
            'Hand stock'=>[['Regular','Carbide Tooling','Inserts','Turning','Insert','INS','CNMG120408-MF','CNMG 120408-MF Turning Insert',150,250,310,'7-10 days','On confirmation','YG-1',50,'']],
            'Local - Mumbai'=>[['Regular','Holders','Collet Chucks','ER Series','Holder','HLD','ER32-COLLET-12','ER32 Collet Chuck 12mm',65,1100,1380,'7-10 days','On confirmation','',10,'']],
            'Local - Hyderabad'=>[], 'Local - Bangalore'=>[],
            'Karnataka'=>[['Regular','Carbide Tooling','Inserts','Turning','Insert','INS','CNMG120408-MF','CNMG 120408-MF Turning Insert',40,250,310,'','','YG-1','','']],
        ];
        foreach($sheets as $name=>$rows){
            $sh=$wb->addSheet($name);
            $wb->setWidths($sh,$widths);
            $wb->addRow($sh,$cols,'header',30);
            foreach($rows as $r) $wb->addRow($sh,$r);
            $wb->freeze($sh,1);
        }
        $hs=$wb->addSheet('How to fill');
        $wb->setWidths($hs,[100]);
        $wb->addRow($hs,['How to upload stock — one sheet (page) per place'],'header');
        foreach([
            '1. Every sheet is one place. The SHEET NAME says where its stock is:',
            '      Hand stock  ·  Local - Mumbai  ·  Local - Hyderabad  ·  Local - Bangalore  ·  (any city: Local - Chennai)  ·  a state name: Karnataka, Kerala, Maharashtra…',
            '   Add, copy or rename sheets as you need — e.g. copy "Local - Mumbai" and rename it "Local - Pune".',
            '2. One row per item. ItemCode is required; InStock is the quantity at that place. The quantity REPLACES the old quantity at that place.',
            '3. Location column (optional): fill it on a row to put that row somewhere else than the sheet name says (same names as above).',
            '4. Brand: leave blank to use the brand picked in the upload box. Minimum Stock (optional): the CRM reminds admins when the total falls to it.',
            '5. Sheets whose first rows have no ItemCode column (like this one) are skipped. Delete the sample rows before uploading.',
            '6. In the upload box keep "Use sheet names" for this file, or pick one place to put every sheet there.',
        ] as $line) $wb->addRow($hs,[$line]);
        $ls=$wb->addSheet('Places');
        $wb->setWidths($ls,[28,34]);
        $wb->addRow($ls,['Local stock (cities)','Other state stock (states)'],'header');
        $cities=array_merge(['Hand stock (us)'],array_map(fn($c)=>'Local - '.$c,StockLedger::LOCAL_CITIES));
        for($k=0;$k<max(count($cities),count(StockLedger::STATES));$k++) $wb->addRow($ls,[$cities[$k]??'',StockLedger::STATES[$k]??'']);
        header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        header('Content-Disposition: attachment; filename="stock-upload-template.xlsx"');
        echo $wb->output(); exit;
    }

    /** Finds the header row in the first rows of a sheet and maps columns by name; null when there's no ItemCode column. */
    private static function headerMap(array $rows): ?array
    {
        $alias=[
            'itemCode'=>['itemcode','item code','code','part no','part number','partno','item no','sku','product code','order code','ordering code','article no','article number','edp','edp no','edp number','catalogue no','catalog no','cat no','material code','material','item id'],
            'itemName'=>['itemname','item name','name','description','product','product name','item description','material description','specification','designation'],
            'qty'=>['instock','in stock','qty','quantity','stock','available','available stock','closing stock','balance','free stock','stock qty','qty available','available qty','on hand','qty on hand','soh','closing qty','closing balance','current stock','physical stock','stock in hand'],
            'itemType'=>['item type','type'], 'productMaster'=>['product master'], 'productFamily'=>['product family','family'],
            'productSubfamily'=>['product subfamily','subfamily','sub family'], 'itemGroup'=>['item group','group'],
            'categoryCode'=>['category','category code'], 'netPrice'=>['netprice','net price','price','rate','unit price','dealer price','net rate','nlp'],
            'xceedLp'=>['xceed-lp','xceed lp','list price','lp','mrp'], 'edd'=>['edd'], 'rad'=>['rad'], 'brand'=>['brand','make','manufacturer','mfr'],
            'min'=>['minimum stock','min stock','minimum','min','reorder level'],
            'location'=>['location (optional)','location','place','where','city','state','warehouse','branch'],
        ];
        // Any layout: exact names first, then keyword guesses (ColumnGuess) — only the
        // product code is required; description / qty / price / brand are used when found
        // and every other column is kept as the item's extra details.
        $r=ColumnGuess::productRules();
        $fuzzy=['itemCode'=>$r['itemCode'],'qty'=>$r['qty'],'netPrice'=>$r['price'],'brand'=>$r['brand'],'itemGroup'=>$r['group'],
                'min'=>[['min','reorder'],[]],'location'=>[['location','place','warehouse','branch','godown'],[]],'itemName'=>$r['name']];
        $hit=ColumnGuess::find($rows,$alias,$fuzzy,'itemCode',15);
        return $hit?['row'=>$hit['row'],'map'=>$hit['map'],'extra'=>$hit['extra']]:null;
    }

    // POST /api/products/stock/import — multipart: file, locType (AUTO|HAND|LOCAL|STATE), state (state or city), brand
    // AUTO: each sheet's name (or a row's Location cell) says where the stock is — for multi-page workbooks.
    public function import(): void
    {
        $auth=authenticate(); require_admin($auth);
        if(empty($_FILES['file'])) sendError('No file uploaded.',400);
        $auto=strtoupper(trim((string)($_POST['locType']??'AUTO')))==='AUTO'||trim((string)($_POST['locType']??''))==='';
        $fixed=$auto?null:StockLedger::location($_POST['locType']??'', $_POST['state']??'');
        $pickedBrand=mb_substr(trim((string)($_POST['brand']??'')),0,100);
        $tmpPath=$_FILES['file']['tmp_name'];
        $origName=$_FILES['file']['name']??'';

        if(preg_match('/\.csv$/i',$origName)){
            $rows=[];
            if(($fh=fopen($tmpPath,'r'))!==false){ while(($row=fgetcsv($fh))!==false) $rows[]=$row; fclose($fh); }
            $sheets=[['name'=>preg_replace('/\.csv$/i','',$origName),'rows'=>$rows]];
        } else {
            try { $sheets=XlsxReader::readAllSheets($tmpPath); }
            catch(\Exception $e){ sendError('Failed to parse file: '.$e->getMessage(),400); }
        }
        $inserted=$updated=$skipped=$qtySet=0; $errors=[]; $sheetReport=[]; $places=[];
        $note='Upload '.mb_substr($origName,0,80);
        $num=function($v){ $v=trim(str_replace([',','₹'],'',(string)$v)); return $v===''?null:(is_numeric($v)?(float)$v:null); };
        $seen=[]; // itemCode => true, so an item listed on several sheets is counted once
        // A workbook with one sheet of items whose name is not a place goes to hand stock
        // (any supplier / Tally sheet can be uploaded as it is).
        $dataSheets=count(array_filter($sheets,fn($sh)=>self::headerMap($sh['rows'])!==null));

        foreach($sheets as $sheet){
            $sname=trim($sheet['name']);
            $hm=self::headerMap($sheet['rows']);
            if(!$hm){ $sheetReport[]=['sheet'=>$sname,'status'=>'skipped','reason'=>'no product / item code column found']; continue; }
            $sheetPlace=$fixed?:StockLedger::parsePlace($sname);
            if(!$sheetPlace&&$dataSheets===1&&!isset($hm['map']['location'])) $sheetPlace=['HAND',''];
            $map=$hm['map']; $rowsIn=0; $badPlace=0;
            $get=fn($row,$k)=>isset($map[$k])?trim((string)($row[$map[$k]]??'')):'';
            foreach($sheet['rows'] as $i=>$row){
                if($i<=$hm['row']||!$row) continue;
                $itemCode=strtoupper($get($row,'itemCode'));
                if(!$itemCode){$skipped++;continue;}
                $place=$sheetPlace;
                if($auto&&($loc=$get($row,'location'))!==''){ $place=StockLedger::parsePlace($loc); if(!$place){ $errors[]=['row'=>$i+1,'sheet'=>$sname,'error'=>"Location \"$loc\" not recognised (use Hand stock, Local - <city> or a state)."]; continue; } }
                if(!$place){ $badPlace++; continue; }
                try{
                    $ig=$get($row,'itemGroup');
                    $categoryId=null;
                    if($ig){ $ms=db()->prepare('SELECT categoryId FROM `ItemGroupMapping` WHERE itemGroup=? LIMIT 1'); $ms->execute([$ig]); $mp=$ms->fetch(); $categoryId=$mp?$mp['categoryId']:null; }
                    $es=db()->prepare('SELECT id FROM `Stock` WHERE itemCode=? LIMIT 1');$es->execute([$itemCode]);$ex=$es->fetch();
                    if(!$ex&&($dk=stock_find_duplicate($itemCode,null,null))) $ex=['id'=>$dk['id']];   // v11.73: "APKT 1604" = "APKT1604"
                    if(!$ex) $data0=['addedFrom'=>'UPLOAD','confirmedById'=>$auth['id'],'confirmedAt'=>now_sql()];
                    $data=['lastUpdated'=>now_sql()];
                    $set=function($k,$v) use (&$data){ if($v!==null&&$v!=='') $data[$k]=$v; };
                    $set('itemName',$get($row,'itemName')); $set('itemType',$get($row,'itemType'));
                    $set('productMaster',$get($row,'productMaster')); $set('productFamily',$get($row,'productFamily'));
                    $set('productSubfamily',$get($row,'productSubfamily')); $set('itemGroup',$ig?:null); $set('categoryId',$categoryId);
                    $cc=strtoupper($get($row,'categoryCode')); $set('categoryCode',$cc);
                    $set('netPrice',$num($get($row,'netPrice'))); $set('xceedLp',$num($get($row,'xceedLp')));
                    $set('edd',$get($row,'edd')); $set('rad',$get($row,'rad'));
                    $brand=$get($row,'brand')?:$pickedBrand; if($brand!=='') $data['brand']=mb_substr($brand,0,100);
                    $set('minimumStock',$num($get($row,'min')));
                    $set('extraInfo',ColumnGuess::extraText($row,$hm['extra']??[]));
                    if($ex){
                        $sid=$ex['id'];
                        $sets=[];$ps=[];foreach($data as $k=>$v){$sets[]="$k=?";$ps[]=$v;}
                        $sets[]='isActive=1';
                        $ps[]=$sid;db()->prepare('UPDATE `Stock` SET '.implode(',',$sets).' WHERE id=?')->execute($ps);
                        if(!isset($seen[$itemCode])) $updated++;
                    } else {
                        $sid=gen_id();
                        $data+=['itemName'=>$itemCode,'itemType'=>'Regular']+($data0??[]);
                        $cols=array_merge(['id','itemCode','isActive','updatedAt'],array_keys($data));
                        $vals=array_merge([$sid,$itemCode,1,now_sql()],array_values($data));
                        db()->prepare('INSERT INTO `Stock` ('.implode(',',$cols).') VALUES ('.implode(',',array_fill(0,count($cols),'?')).')')->execute($vals);
                        $inserted++;
                    }
                    $seen[$itemCode]=true;
                    $q=$num($get($row,'qty'));
                    if($q!==null){
                        StockLedger::setLevel($sid,$place[0],$place[1],$q,'IMPORT',$auth['id'],null,$note.' · '.$sname);
                        $qtySet++; $rowsIn++;
                        $lab=StockLedger::label($place[0],$place[1]); $places[$lab]=($places[$lab]??0)+1;
                    }
                }catch(\Throwable $e){$errors[]=['row'=>$i+1,'sheet'=>$sname,'error'=>$e->getMessage()];}
            }
            $sheetReport[]=$badPlace&&!$rowsIn
                ? ['sheet'=>$sname,'status'=>'skipped','reason'=>'sheet name is not a place — rename it like "Hand stock", "Local - Mumbai" or a state, or pick a place in the upload box']
                : ['sheet'=>$sname,'status'=>'imported','place'=>$sheetPlace?StockLedger::label($sheetPlace[0],$sheetPlace[1]):'Location column','rows'=>$rowsIn];
        }
        if($inserted===0&&$updated===0){
            $why=array_map(fn($r)=>$r['sheet'].': '.($r['reason']??'no rows'),array_filter($sheetReport,fn($r)=>$r['status']==='skipped'));
            sendError('Nothing was imported. '.($why?implode(' · ',$why):'Check that ItemCode is filled in.'),400);
        }
        log_activity($auth['id'],'STOCK_BULK_IMPORT','Stock',null,['inserted'=>$inserted,'updated'=>$updated,'skipped'=>$skipped,'places'=>$places,'brand'=>$pickedBrand,'errorCount'=>count($errors)]);
        $where=$places?implode(', ',array_map(fn($k,$v)=>"$k ($v)",array_keys($places),$places)):'—';
        $msg="Import complete: {$inserted} new, {$updated} updated — quantities set at {$where}".($pickedBrand!==''?" (brand {$pickedBrand})":'').'.'.($skipped?" {$skipped} row(s) skipped (no item code).":'');
        sendSuccess(['inserted'=>$inserted,'updated'=>$updated,'skipped'=>$skipped,'quantitiesSet'=>$qtySet,'location'=>$where,'sheets'=>$sheetReport,'errors'=>$errors],$msg);
    }

    // GET /api/products/stock/check — Saturday stock check: is it due, who did it, the last checks
    public function checkStatus(): void
    {
        authenticate();
        $s=db()->query("SELECT c.checkDate, c.createdAt, c.note, u.name FROM `StockCheck` c LEFT JOIN `User` u ON u.id=c.userId ORDER BY c.createdAt DESC LIMIT 8");
        $rows=$s->fetchAll();
        $today=date('Y-m-d');
        $done=array_values(array_filter($rows,fn($r)=>$r['checkDate']===$today));
        sendSuccess(['isSaturday'=>date('N')==='6','today'=>$today,'doneToday'=>$done?$done[0]:null,'recent'=>$rows,
                     'nextSaturday'=>date('Y-m-d',strtotime(date('N')==='6'?'today':'next saturday'))]);
    }

    // POST /api/products/stock/check — mark today's stock check as done { note }
    public function checkDone(): void
    {
        $auth=authenticate(); require_manager($auth);
        $b=request_body();
        db()->prepare('INSERT INTO `StockCheck` (id,checkDate,userId,note,createdAt) VALUES (?,?,?,?,?)')
            ->execute([gen_id(),date('Y-m-d'),$auth['id'],mb_substr(trim((string)($b['note']??'')),0,255)?:null,now_sql()]);
        log_activity($auth['id'],'STOCK_CHECK_DONE','Stock',null,['date'=>date('Y-m-d')]);
        $this->checkStatus();
    }

    // POST /api/products/stock/count — weekly stock check: the counted Nos for many items at one place
    // { locType, state, counts: [{ id, quantity }], note } → each changed quantity is set directly, and the
    // check is recorded (who, when, how many counted / changed). Admin / Manager.
    public function count(): void
    {
        $auth=authenticate(); require_manager($auth);
        $b=request_body();
        [$lt,$ls]=StockLedger::location($b['locType']??'HAND',$b['state']??'');
        $counts=(array)($b['counts']??[]);
        if(!$counts) sendError('Enter the counted quantity for at least one item.',400);
        if(count($counts)>5000) sendError('Too many rows at once.',400);
        $ids=array_values(array_filter(array_map(fn($c)=>(string)($c['id']??''),$counts)));
        $lv=StockLedger::levels($ids);
        $note=mb_substr(trim((string)($b['note']??'')),0,200);
        $counted=0;$changed=0;$diffs=[];
        foreach($counts as $c){
            $id=(string)($c['id']??''); if($id==='') continue;
            if(!isset($c['quantity'])||$c['quantity']===''||!is_numeric($c['quantity'])) continue;
            $q=(float)$c['quantity'];
            if($q<0) sendError('Counted quantities cannot be negative.',400);
            $s=db()->prepare('SELECT itemCode FROM `Stock` WHERE id=?');$s->execute([$id]);$code=$s->fetchColumn();
            if($code===false) continue;
            $counted++;
            $now=$this->levelAt($lv[$id]??null,$lt,$ls);
            if(abs($now-$q)<0.0001) continue;
            StockLedger::setLevel($id,$lt,$ls,$q,'COUNT',$auth['id'],null,'Stock check'.($note!==''?': '.$note:''));
            $changed++; $diffs[]=['itemCode'=>$code,'was'=>$now,'counted'=>$q];
        }
        if(!$counted) sendError('Enter the counted quantity for at least one item.',400);
        $where=StockLedger::label($lt,$ls);
        db()->prepare('INSERT INTO `StockCheck` (id,checkDate,userId,note,createdAt) VALUES (?,?,?,?,?)')
            ->execute([gen_id(),date('Y-m-d'),$auth['id'],mb_substr("$where: $counted counted, $changed changed".($note!==''?" — $note":''),0,255),now_sql()]);
        log_activity($auth['id'],'STOCK_COUNTED','Stock',null,['location'=>$where,'counted'=>$counted,'changed'=>$changed]);
        sendSuccess(['counted'=>$counted,'changed'=>$changed,'diffs'=>$diffs,'location'=>$where],
            "Stock check saved — $counted item(s) counted at $where, $changed quantity(ies) changed");
    }

    /** Quantity of one item at a place, from StockLedger::levels() output. */
    private function levelAt($levels,string $lt,string $ls): float
    {
        if(!$levels) return 0.0;
        if($lt==='STATE') return (float)($levels['states'][$ls]??0);
        if($lt==='LOCAL') return (float)($levels['local'][$ls]??0);
        return (float)($levels[$lt]??0);
    }

    // POST /api/products/stock/entry — add stock by hand: { itemCode, itemName?, brand?, locType, state, quantity, mode: add|set, note }
    // Creates the item when the code is new.
    public function entry(): void
    {
        $auth=authenticate(); require_admin($auth);
        $b=request_body();
        $code=strtoupper(trim((string)($b['itemCode']??'')));
        if($code==='') sendError('Enter the item code.',400);
        [$lt,$ls]=StockLedger::location($b['locType']??'',$b['state']??'');
        if(!isset($b['quantity'])||!is_numeric($b['quantity'])) sendError('Enter the quantity.',400);
        $s=db()->prepare('SELECT id FROM `Stock` WHERE itemCode=? LIMIT 1');$s->execute([$code]);$id=$s->fetchColumn();
        $created=false;
        if(!$id){
            $name=trim((string)($b['itemName']??''));
            if($name==='') sendError('New item code — enter the item name too.',400);
            if(trim((string)($b['description']??''))==='') sendError('New item — write a short description too (what it is, size / grade).',400);
            stock_refuse_duplicate($code,$name,$b['brand']??null);
            $id=stock_insert_confirmed(['itemCode'=>$code,'itemName'=>$name,'brand'=>$b['brand']??null,'itemGroup'=>$b['itemGroup']??null,'description'=>$b['description'],
                                        'minimumStock'=>$b['minimumStock']??null,'netPrice'=>$b['netPrice']??null],$auth['id'],'STOCK_PAGE');
            self::closePending($code,$id,$auth['id']);
            $created=true;
        } elseif(trim((string)($b['brand']??''))!==''){
            db()->prepare('UPDATE `Stock` SET brand=?, isActive=1 WHERE id=?')->execute([mb_substr(trim($b['brand']),0,100),$id]);
        }
        if($created) product_register($code,(string)$b['itemName'],['brand'=>$b['brand']??null,'price'=>$b['netPrice']??null,'stock'=>'none']);   // new item → Products too
        $q=(float)$b['quantity']; $note=trim((string)($b['note']??''))?:'Added by hand';
        if(($b['mode']??'add')==='set') StockLedger::setLevel($id,$lt,$ls,$q,'ADJUST',$auth['id'],null,$note);
        else StockLedger::addLevel($id,$lt,$ls,$q,'ADJUST',$auth['id'],null,$note);
        log_activity($auth['id'],'STOCK_ADDED','Stock',$id,['location'=>StockLedger::label($lt,$ls),'quantity'=>$q,'new'=>$created]);
        $this->sendOne($id,($created?'New item added — ':'Stock saved — ').qtyfmt($q).' at '.StockLedger::label($lt,$ls),$created?201:200);
    }

    // POST /api/products/stock
    public function create(): void
    {
        $auth=authenticate(); require_admin($auth);
        $b=request_body();
        $data=$this->parseBody($b);
        if(!$data['itemCode']||!($data['itemName']??'')) sendError('Item code and item name are required.',400);
        if(!$data['description']) sendError('Write a short description of the item (what it is, size / grade).',400);
        stock_refuse_duplicate($data['itemCode'],$data['itemName'],$data['brand']);   // v11.73: no duplicates
        $id=gen_id();
        db()->prepare('INSERT INTO `Stock` (id,itemCode,itemName,itemType,productMaster,productFamily,productSubfamily,itemGroup,categoryCode,categoryId,brand,description,availableStock,reservedStock,minimumStock,netPrice,xceedLp,edd,rad,location,isActive,addedFrom,confirmedById,confirmedAt,lastUpdated,updatedAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,0,?,?,?,?,?,?,1,?,?,?,?,?)')
           ->execute([$id,$data['itemCode'],$data['itemName'],$data['itemType'],$data['productMaster'],$data['productFamily'],$data['productSubfamily'],$data['itemGroup'],$data['categoryCode'],$data['categoryId'],$data['brand'],$data['description'],$data['minimumStock']??0,$data['netPrice']??0,$data['xceedLp']??0,$data['edd'],$data['rad'],$data['location'],'STOCK_PAGE',$auth['id'],now_sql(),now_sql(),now_sql()]);
        product_register($data['itemCode'],(string)$data['itemName'],['brand'=>$data['brand']??null,'price'=>$data['netPrice']??null,'stock'=>'none']);   // also in Products
        self::closePending($data['itemCode'],$id,$auth['id']);
        // Opening quantity goes to the chosen place (Hand stock by default).
        if(!empty($data['availableStock'])){
            [$lt,$ls]=StockLedger::location($b['locType']??'HAND',$b['state']??'');
            StockLedger::setLevel($id,$lt,$ls,(float)$data['availableStock'],'OPENING',$auth['id'],null,'Item added');
        }
        $this->sendOne($id,'Stock item added',201);
    }

    // PUT /api/products/stock/:id — item details (quantities change through /adjust or upload)
    public function update(string $id): void
    {
        $auth=authenticate(); require_admin($auth);
        $b=request_body();
        $data=$this->parseBody($b);
        unset($data['availableStock'],$data['reservedStock']);
        if(!array_key_exists('brand',$b)) unset($data['brand']);
        if(!array_key_exists('description',$b)) unset($data['description']);
        // v11.73: correct the item — no duplicates; the code can be corrected while it has no stock history
        $cur=db()->prepare('SELECT itemCode,itemName,brand FROM `Stock` WHERE id=?'); $cur->execute([$id]); $old=$cur->fetch();
        if(!$old) sendError('Stock item not found.',404);
        if(!empty($data['itemCode'])&&$data['itemCode']!==$old['itemCode']){
            $mv=db()->prepare('SELECT COUNT(*) FROM `StockMovement` WHERE stockId=?'); $mv->execute([$id]);
            if((int)$mv->fetchColumn()>0) sendError('The code of an item with stock history cannot be changed — add the right code as a new item and move the quantity.',400);
        } else unset($data['itemCode']);
        if(isset($data['itemName'])&&$data['itemName']==='') sendError('The item name cannot be empty.',400);
        stock_refuse_duplicate($data['itemCode']??$old['itemCode'],$data['itemName']??$old['itemName'],array_key_exists('brand',$data)?$data['brand']:$old['brand'],$id);
        $sets=[];$params=[];
        foreach($data as $k=>$v){if($v!==null||in_array($k,['edd','rad','location','categoryId','brand','description'])){$sets[]="$k=?";$params[]=$v;}}
        $sets[]='lastUpdated=?';$params[]=now_sql();
        $sets[]='updatedAt=?';$params[]=now_sql();
        $params[]=$id;
        $s=db()->prepare('UPDATE `Stock` SET '.implode(',',$sets).' WHERE id=?');
        if(!$s->execute($params)||$s->rowCount()===0) sendError('Stock item not found.',404);
        $this->sendOne($id,'Stock item updated');
    }

    // POST /api/products/stock/:id/adjust — { locType, state, quantity, mode: set|add, note }
    public function adjust(string $id): void
    {
        $auth=authenticate(); require_admin($auth);
        $s=db()->prepare('SELECT id FROM `Stock` WHERE id=?');$s->execute([$id]);
        if(!$s->fetch()) sendError('Stock item not found.',404);
        $b=request_body();
        [$lt,$ls]=StockLedger::location($b['locType']??'',$b['state']??'');
        if(!isset($b['quantity'])||!is_numeric($b['quantity'])) sendError('Enter the quantity.',400);
        $q=(float)$b['quantity']; $note=trim((string)($b['note']??''))?:null;
        if(($b['mode']??'set')==='add') StockLedger::addLevel($id,$lt,$ls,$q,'ADJUST',$auth['id'],null,$note);
        else StockLedger::setLevel($id,$lt,$ls,$q,'ADJUST',$auth['id'],null,$note);
        log_activity($auth['id'],'STOCK_ADJUSTED','Stock',$id,['location'=>StockLedger::label($lt,$ls),'quantity'=>$q,'mode'=>$b['mode']??'set']);
        $this->sendOne($id,'Stock updated at '.StockLedger::label($lt,$ls));
    }

    // GET /api/products/stock/:id/movements
    public function movements(string $id): void
    {
        authenticate();
        $s=db()->prepare('SELECT m.*, u.name AS userName FROM `StockMovement` m LEFT JOIN `User` u ON u.id=m.userId WHERE m.stockId=? ORDER BY m.createdAt DESC, m.id DESC LIMIT 100');
        $s->execute([$id]);
        sendSuccess(['movements'=>array_map(function($r){
            $r['qty']=(float)$r['qty']; $r['balance']=$r['balance']===null?null:(float)$r['balance'];
            $r['location']=StockLedger::label($r['locType'],$r['state']);
            return $r;
        },$s->fetchAll())]);
    }

    // DELETE /api/products/stock/:id
    // POST /api/products/stock/bulk  { ids:[...], action: delete|min|brand, value } — v11.79: several ticked items at once
    public function bulk(): void
    {
        $auth=authenticate(); require_admin($auth);
        $b=request_body();
        $ids=array_values(array_unique(array_filter(array_map('strval',(array)($b['ids']??[])))));
        if(!$ids) sendError('Tick the items first.',400);
        if(count($ids)>1000) sendError('At most 1000 items at a time.',400);
        $in=implode(',',array_fill(0,count($ids),'?'));
        $s=db()->prepare("SELECT id,itemCode FROM `Stock` WHERE id IN ($in)"); $s->execute($ids);
        $rows=$s->fetchAll(); if(!$rows) sendError('None of the ticked items were found.',404);
        $ids=array_column($rows,'id'); $in=implode(',',array_fill(0,count($ids),'?'));
        $act=(string)($b['action']??'');
        if($act==='delete'){
            if($auth['role']!=='SUPER_ADMIN') sendError('Only the Super Admin can delete stock items.',403);
            db()->prepare("DELETE FROM `StockLevel` WHERE stockId IN ($in)")->execute($ids);
            db()->prepare("DELETE FROM `StockMovement` WHERE stockId IN ($in)")->execute($ids);
            db()->prepare("DELETE FROM `Stock` WHERE id IN ($in)")->execute($ids);
            log_activity($auth['id'],'STOCK_BULK_DELETED','Stock',null,['codes'=>array_column($rows,'itemCode')]);
            sendSuccess(['count'=>count($ids)],count($ids).' stock item'.(count($ids)===1?'':'s').' deleted');
        }
        if($act==='min'){
            $v=$b['value']??null; if(!is_numeric($v)||$v<0) sendError('Enter the minimum stock (0 or more).',400);
            db()->prepare("UPDATE `Stock` SET minimumStock=?, lastUpdated=?, updatedAt=? WHERE id IN ($in)")->execute(array_merge([(float)$v,now_sql(),now_sql()],$ids));
            log_activity($auth['id'],'STOCK_BULK_MIN','Stock',null,['count'=>count($ids),'min'=>(float)$v]);
            sendSuccess(['count'=>count($ids)],'Minimum stock set to '.(float)$v.' for '.count($ids).' item'.(count($ids)===1?'':'s'));
        }
        if($act==='brand'){
            $v=mb_substr(trim((string)($b['value']??'')),0,100);
            if($v==='') sendError('Enter the brand.',400);
            // never makes two items the same brand + name
            $s=db()->prepare("SELECT id,itemCode,itemName FROM `Stock` WHERE id IN ($in)"); $s->execute($ids);
            foreach($s->fetchAll() as $r){ $d=stock_find_duplicate(null,$r['itemName'],$v,$r['id']); if($d&&!in_array($d['id'],$ids,true)) sendError($r['itemCode'].' would become the same as '.$d['itemCode'].' ('.$d['itemName'].', '.$v.') — not changed.',409); }
            db()->prepare("UPDATE `Stock` SET brand=?, lastUpdated=?, updatedAt=? WHERE id IN ($in)")->execute(array_merge([$v,now_sql(),now_sql()],$ids));
            log_activity($auth['id'],'STOCK_BULK_BRAND','Stock',null,['count'=>count($ids),'brand'=>$v]);
            sendSuccess(['count'=>count($ids)],'Brand set to '.$v.' for '.count($ids).' item'.(count($ids)===1?'':'s'));
        }
        sendError('Choose what to do with the ticked items.',400);
    }

    public function delete(string $id): void
    {
        $auth=authenticate(); require_admin($auth);
        $s=db()->prepare('DELETE FROM `Stock` WHERE id=?');
        if(!$s->execute([$id])||$s->rowCount()===0) sendError('Stock item not found.',404);
        db()->prepare('DELETE FROM `StockLevel` WHERE stockId=?')->execute([$id]);
        db()->prepare('DELETE FROM `StockMovement` WHERE stockId=?')->execute([$id]);
        sendSuccess([],'Stock item deleted');
    }

    private function sendOne(string $id, string $msg, int $code=200): void
    {
        $s=db()->prepare('SELECT s.*, c.id AS cat_id,c.name AS cat_name,c.color AS cat_color, p.id AS prod_id,p.itemCode AS prod_code,p.productName,p.unit,
                          EXISTS(SELECT 1 FROM `StockMovement` m WHERE m.stockId=s.id) AS hasHistory
                          FROM `Stock` s LEFT JOIN `Category` c ON c.id=s.categoryId LEFT JOIN `Product` p ON p.id=s.productId WHERE s.id=? LIMIT 1');
        $s->execute([$id]); $r=$s->fetch();
        sendSuccess(['stock'=>$this->shape($r,StockLedger::levels([$id])[$id]??null,StockLedger::reserved([$id])[$id]??0)],$msg,$code);
    }

    private function parseBody(array $b): array
    {
        return [
            'itemCode'=>isset($b['itemCode'])?strtoupper(trim($b['itemCode'])):null,
            'itemName'=>isset($b['itemName'])?trim($b['itemName']):null,
            'itemType'=>trim($b['itemType']??'Regular')?:'Regular',
            'productMaster'=>trim($b['productMaster']??'')?:null,
            'productFamily'=>trim($b['productFamily']??'')?:null,
            'productSubfamily'=>trim($b['productSubfamily']??'')?:null,
            'itemGroup'=>trim($b['itemGroup']??'')?:null,
            'categoryCode'=>strtoupper(trim($b['categoryCode']??''))?:null,
            'categoryId'=>($b['categoryId']??null)?:null,
            'brand'=>mb_substr(trim((string)($b['brand']??'')),0,100)?:null,
            'availableStock'=>isset($b['availableStock'])&&$b['availableStock']!==''?(float)$b['availableStock']:null,
            'reservedStock'=>isset($b['reservedStock'])?(float)$b['reservedStock']:null,
            'minimumStock'=>isset($b['minimumStock'])&&$b['minimumStock']!==''?(float)$b['minimumStock']:null,
            'netPrice'=>isset($b['netPrice'])&&$b['netPrice']!==''?(float)$b['netPrice']:null,
            'xceedLp'=>isset($b['xceedLp'])&&$b['xceedLp']!==''?(float)$b['xceedLp']:null,
            'edd'=>trim($b['edd']??'')?:null,
            'rad'=>trim($b['rad']??'')?:null,
            'location'=>trim($b['location']??'')?:null,
            'description'=>trim((string)($b['description']??''))?:null,
        ];
    }

    private function shape(array $r, ?array $lv = null, float $reserved = 0): array
    {
        $r['isActive']=(bool)$r['isActive'];
        $r['hasHistory']=!empty($r['hasHistory']);
        $r['availableStock']=(float)$r['availableStock'];
        $r['netPrice']=(float)$r['netPrice'];
        $r['xceedLp']=(float)$r['xceedLp'];
        $r['minimumStock']=(float)$r['minimumStock'];
        $lv=$lv??['HAND'=>0.0,'LOCAL'=>0.0,'local'=>[],'states'=>[]];
        ksort($lv['states']); ksort($lv['local']);
        $r['handStock']=$lv['HAND']; $r['localStock']=$lv['LOCAL']; $r['localByCity']=(object)$lv['local']; $r['stateStock']=(object)$lv['states'];
        $r['reservedStock']=$reserved;                      // on open orders, not yet supplied
        $r['freeStock']=round($r['availableStock']-$reserved,2);
        $av=$r['availableStock'];$mn=$r['minimumStock'];
        $r['stockStatus']=$av<=0?'OUT':($mn>0&&$av<=$mn?'LOW':'OK');
        $r['categoryRef']=($r['cat_id']??null)?['id'=>$r['cat_id'],'name'=>$r['cat_name'],'color'=>$r['cat_color']]:null;
        $r['product']=($r['prod_id']??null)?['id'=>$r['prod_id'],'itemCode'=>$r['prod_code'],'productName'=>$r['productName'],'unit'=>$r['unit']]:null;
        foreach(['cat_id','cat_name','cat_color','prod_id','prod_code','productName','unit'] as $k) unset($r[$k]);
        return $r;
    }
}
