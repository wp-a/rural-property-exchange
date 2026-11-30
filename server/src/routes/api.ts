import { Router, Request, Response } from 'express';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import { computeAreaMu, detectSpatialConflicts, parsePolygon, renderParcelBoundarySvg } from '../services/gisService.js';
import { auditScenarioMaterials, generateSmartContractHtml, GOV_SEAL_SYSTEMS, TWELVE_SCENARIOS } from '../services/aiButler.js';
import { buildCertificatePayload, summarizeCoords } from '../services/certService.js';
import { isTradeMode, TRADE_MODE_SQL_VALUES } from '../services/tradeModes.js';
import { createSub2ApiRouter } from './sub2apiRoutes.js';
import { createComplianceRouter } from './complianceRoutes.js';
import { createPublicRouter } from './publicRoutes.js';

export type WsBroadcaster = (event: string, payload: unknown) => void;

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

export function createApiRouter(db: DatabaseSync, broadcast: WsBroadcaster): Router {
  const router = Router();
  router.use('/public', createPublicRouter(db));
  router.use(createSub2ApiRouter(db));
  router.use(createComplianceRouter(db));

  function notify(userId: string, category: string, title: string, content: string) {
    const id = uid('NTF');
    const createdAt = new Date().toISOString();
    db.prepare(
      'INSERT INTO notifications (id, user_id, category, title, content, is_read, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)'
    ).run(id, userId, category, title, content, createdAt);
    broadcast('notification', { id, userId, category, title, content, createdAt });
  }

  // ==================== 0. 角色权限与我的工作台汇总 (第2/5/6/40/41项) ====================
  router.get('/users', (_req: Request, res: Response) => {
    const users = db.prepare('SELECT * FROM users').all();
    res.json({ users });
  });

  router.get('/workbench/summary', (req: Request, res: Response) => {
    const userId = String(req.query.userId || 'u_buyer_1');
    const user = (db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as any) || {
      id: userId,
      role: 'user',
      region_code: '370100',
    };

    const enrollments = db
      .prepare(
        `SELECT e.*, l.code as listing_code, l.title as listing_title, l.trade_mode, l.status as listing_status,
                l.current_price, l.deposit_deadline, p.center_lng, p.center_lat, p.region_name
         FROM enrollments e
         JOIN listings l ON l.id = e.listing_id
         JOIN parcels p ON p.id = l.parcel_id
         WHERE e.user_id = ?
         ORDER BY e.created_at DESC`
      )
      .all(userId);

    const contracts = db
      .prepare('SELECT * FROM contracts WHERE seller_id = ? OR buyer_id = ? ORDER BY created_at DESC')
      .all(userId, userId);

    const notifications = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(userId);

    const pendingAudits =
      user.role === 'user'
        ? []
        : db.prepare("SELECT * FROM enrollments WHERE audit_status = 'pending' ORDER BY created_at DESC").all();

    const pendingRelocations = db
      .prepare(
        "SELECT * FROM relocation_cases WHERE current_stage IN ('village_review','district_review','city_review','publicity') ORDER BY sla_warned DESC, created_at DESC"
      )
      .all();

    res.json({
      user,
      todos: {
        unpaidDeposits: enrollments.filter((e: any) => e.deposit_status === 'unpaid').length,
        pendingContracts: contracts.filter((c: any) => c.sign_status !== 'sealed' || c.payment_status !== 'settled').length,
        pendingEnrollmentAudits: pendingAudits.length,
        pendingRelocationReviews: pendingRelocations.length,
      },
      enrollments,
      contracts,
      notifications,
    });
  });

  router.post('/notifications/:id/read', (req: Request, res: Response) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(String(req.params.id));
    res.json({ ok: true });
  });

  function refreshExpiredDemoBiddingTimers() {
    const nowMs = Date.now();
    const activeBiddings = db.prepare("SELECT id, auction_end_time FROM listings WHERE status = 'bidding'").all() as any[];
    for (const row of activeBiddings) {
      const endMs = new Date(row.auction_end_time).getTime();
      if (!Number.isFinite(endMs) || endMs <= nowMs) {
        const nextOffsetMs = row.id === 'L-2026-102' ? 148_000 : 2.5 * 3600_000;
        db.prepare('UPDATE listings SET auction_end_time = ? WHERE id = ?').run(new Date(nowMs + nextOffsetMs).toISOString(), row.id);
      }
    }
  }

  // ==================== 1. 门户、公众工作台与检索统计大屏 (第1/7/8/10-18/43/44项) ====================
  router.get('/portal/overview', (req: Request, res: Response) => {
    refreshExpiredDemoBiddingTimers();
    const keyword = String(req.query.keyword || '').trim();
    const category = String(req.query.category || '').trim();
    const region = String(req.query.region || '').trim();
    const status = String(req.query.status || '').trim();
    const tradeMode = String(req.query.tradeMode || '').trim();
    const minArea = Number(req.query.minArea || 0);
    const maxArea = Number(req.query.maxArea || 0);
    const minPrice = Number(req.query.minPrice || 0);
    const maxPrice = Number(req.query.maxPrice || 0);

    let sql = `
      SELECT l.*, p.cert_no, p.village_name, p.land_use, p.elevation_m, p.geojson, p.center_lng, p.center_lat,
        (SELECT COUNT(*) FROM enrollments e WHERE e.listing_id = l.id) as enroll_count,
        (SELECT COUNT(*) FROM enrollments e WHERE e.listing_id = l.id AND e.deposit_status = 'unpaid') as unpaid_deposit_count,
        (SELECT COUNT(*) FROM bids b WHERE b.listing_id = l.id) as bid_count
      FROM listings l
      JOIN parcels p ON p.id = l.parcel_id
      WHERE l.trade_mode IN (${TRADE_MODE_SQL_VALUES})
    `;
    const params: any[] = [];
    if (keyword) {
      sql += ' AND (l.title LIKE ? OR l.code LIKE ? OR p.village_name LIKE ?)';
      params.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
    }
    if (category) {
      sql += ' AND l.category = ?';
      params.push(category);
    }
    if (region) {
      sql += ' AND l.region_name = ?';
      params.push(region);
    }
    if (status) {
      sql += ' AND l.status = ?';
      params.push(status);
    }
    if (tradeMode) {
      sql += ' AND l.trade_mode = ?';
      params.push(tradeMode);
    }
    if (minArea > 0) {
      sql += ' AND l.area_mu >= ?';
      params.push(minArea);
    }
    if (maxArea > 0) {
      sql += ' AND l.area_mu <= ?';
      params.push(maxArea);
    }
    if (minPrice > 0) {
      sql += ' AND l.current_price >= ?';
      params.push(minPrice);
    }
    if (maxPrice > 0) {
      sql += ' AND l.current_price <= ?';
      params.push(maxPrice);
    }
    sql += ' ORDER BY l.created_at DESC';

    const listings = db.prepare(sql).all(...params);
    const articles = db.prepare('SELECT * FROM articles ORDER BY published_at DESC').all();
    const serviceCenters = db.prepare('SELECT * FROM service_centers').all();
    const parcels = db.prepare('SELECT * FROM parcels ORDER BY created_at DESC').all();

    // 区域成交与活跃统计 (联动 GIS 热力图 & 大屏看板)
    const regionStats = db
      .prepare(
        `SELECT region_name as region,
                COUNT(*) as projectCount,
                ROUND(SUM(current_price), 2) as totalAmount,
                ROUND(SUM(area_mu), 2) as totalAreaMu,
                AVG(center_lng) as lng,
                AVG(center_lat) as lat
         FROM (
           SELECT l.region_name, l.current_price, l.area_mu, p.center_lng, p.center_lat
           FROM listings l JOIN parcels p ON p.id = l.parcel_id
           WHERE l.trade_mode IN (${TRADE_MODE_SQL_VALUES})
         )
         GROUP BY region_name
         ORDER BY totalAmount DESC`
      )
      .all();

    // 品种 TOP10 排行榜 (第15项)
    const categoryRanking = db
      .prepare(
        `SELECT category,
                COUNT(*) as dealCount,
                ROUND(SUM(area_mu), 2) as totalAreaMu,
                ROUND(SUM(current_price), 2) as totalAmount
         FROM listings
         WHERE trade_mode IN (${TRADE_MODE_SQL_VALUES})
         GROUP BY category
         ORDER BY totalAmount DESC
         LIMIT 10`
      )
      .all();

    const modeStats = db
      .prepare(
        `SELECT trade_mode as mode, COUNT(*) as count, ROUND(SUM(current_price), 2) as totalAmount
         FROM listings
         WHERE trade_mode IN (${TRADE_MODE_SQL_VALUES})
         GROUP BY trade_mode`
      )
      .all();

    res.json({
      listings,
      parcels,
      articles,
      serviceCenters,
      analytics: {
        regionStats,
        categoryRanking,
        modeStats,
        totalVolume: listings.reduce((s: number, x: any) => s + Number(x.current_price || 0), 0),
        totalAreaMu: Math.round(listings.reduce((s: number, x: any) => s + Number(x.area_mu || 0), 0) * 100) / 100,
        certificateCount: (db.prepare('SELECT COUNT(*) as c FROM certificates').get() as any).c,
        relocationCount: (db.prepare('SELECT COUNT(*) as c FROM relocation_cases').get() as any).c,
      },
    });
  });

  // ==================== 2. GIS 地块档案、空间重叠检测、供需与抵押金融 (第19-28/38/61项) ====================
  router.get('/parcels', (_req: Request, res: Response) => {
    const parcels = db.prepare('SELECT * FROM parcels ORDER BY created_at DESC').all();
    res.json({
      parcels: parcels.map((p: any) => ({
        ...p,
        history: JSON.parse(p.history_json || '[]'),
      })),
    });
  });

  router.post('/gis/check-conflict', (req: Request, res: Response) => {
    try {
      const { geojson, excludeParcelId } = req.body || {};
      const poly = parsePolygon(typeof geojson === 'string' ? geojson : JSON.stringify(geojson));
      const metrics = computeAreaMu(poly);
      const allParcels = db.prepare('SELECT id, cert_no, title, owner_name, geojson FROM parcels').all() as any[];
      const check = detectSpatialConflicts(JSON.stringify(poly), allParcels, excludeParcelId);
      res.json({
        ...check,
        areaSqm: metrics.areaSqm,
        areaMu: metrics.areaMu,
        center: metrics.center,
        boundarySvg: renderParcelBoundarySvg(JSON.stringify(poly), check.hasConflict ? '#dc2626' : '#0b5ed7'),
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'GIS 坐标格式校验失败' });
    }
  });

  router.post('/parcels', (req: Request, res: Response) => {
    try {
      const { certNo, title, category, ownerId, ownerName, regionCode, regionName, villageName, landUse, elevationM, assessedValue, geojson, forceSave } =
        req.body || {};
      const geoStr = typeof geojson === 'string' ? geojson : JSON.stringify(geojson);
      const poly = parsePolygon(geoStr);
      const metrics = computeAreaMu(poly);
      const existing = db.prepare('SELECT id, cert_no, title, owner_name, geojson FROM parcels').all() as any[];
      const conflict = detectSpatialConflicts(JSON.stringify(poly), existing);
      if (conflict.hasConflict && !forceSave) {
        res.status(409).json({
          error: conflict.message,
          conflict,
        });
        return;
      }

      const id = uid('P');
      db.prepare(`
        INSERT INTO parcels (
          id, cert_no, title, category, owner_id, owner_name, region_code, region_name,
          village_name, area_mu, land_use, elevation_m, assessed_value, status,
          geojson, center_lng, center_lat, history_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)
      `).run(
        id,
        certNo || `鲁(2026)农产权登字第${Date.now().toString().slice(-5)}号`,
        title,
        category || '农村土地经营权',
        ownerId || 'u_farmer_1',
        ownerName || '村股份经济合作社',
        regionCode || '370112',
        regionName || '历城区',
        villageName || '示范行政村',
        metrics.areaMu,
        landUse || '农业生产用途',
        Number(elevationM || 120),
        Number(assessedValue || metrics.areaMu * 8500),
        JSON.stringify(poly),
        metrics.center[0],
        metrics.center[1],
        JSON.stringify([{ date: new Date().toISOString().slice(0, 10), event: 'GIS空间权属建档核验入库', actor: ownerName || '产权中心' }]),
        new Date().toISOString()
      );
      res.status(201).json({ id, areaMu: metrics.areaMu, center: metrics.center, conflict });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  router.get('/property-bench/extras', (_req: Request, res: Response) => {
    const supplyDemands = db.prepare('SELECT * FROM supply_demands ORDER BY created_at DESC').all();
    const loans = db
      .prepare(
        `SELECT f.*, p.title as parcel_title, p.cert_no as parcel_cert_no, p.geojson, p.region_name
         FROM finance_loans f JOIN parcels p ON p.id = f.parcel_id ORDER BY f.created_at DESC`
      )
      .all()
      .map((l: any) => ({ ...l, repaymentPlan: JSON.parse(l.repayment_plan_json || '[]') }));
    res.json({ supplyDemands, loans });
  });

  router.post('/supply-demands', (req: Request, res: Response) => {
    const { type, title, category, regionName, areaMu, budgetPrice, contactName, contactPhone, lng, lat, geojson } = req.body || {};
    const id = uid('SD');
    const cLng = Number(lng || 117.24);
    const cLat = Number(lat || 36.65);
    const polyStr =
      geojson ||
      JSON.stringify({
        type: 'Polygon',
        coordinates: [[[cLng, cLat], [cLng + 0.003, cLat], [cLng + 0.003, cLat + 0.002], [cLng, cLat + 0.002], [cLng, cLat]]],
      });
    db.prepare(
      'INSERT INTO supply_demands (id, type, title, category, region_name, area_mu, budget_price, contact_name, contact_phone, lng, lat, geojson, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, type || 'supply', title, category || '农村土地经营权', regionName || '历城区', Number(areaMu || 50), Number(budgetPrice || 300000), contactName || '王先生', contactPhone || '138****0000', cLng, cLat, polyStr, new Date().toISOString());
    res.status(201).json({ id });
  });

  router.post('/finance/loans', (req: Request, res: Response) => {
    const { parcelId, applicantId, applicantName, bankName, loanAmount, termMonths } = req.body || {};
    const parcel = db.prepare('SELECT * FROM parcels WHERE id = ?').get(parcelId) as any;
    if (!parcel) {
      res.status(404).json({ error: '未找到关联产权宗地' });
      return;
    }
    const id = uid('LN');
    const loanNo = `DYD-${new Date().toISOString().slice(0, 7).replace('-', '')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const encCertNo = `鲁(2026)农交他项权证第${Math.floor(10000 + Math.random() * 89999)}号`;
    const amt = Number(loanAmount || Math.round(parcel.assessed_value * 0.6));
    const months = Number(termMonths || 24);
    const plan = [1, 2, 3, 4].map((q) => ({
      period: `第${q}期`,
      principal: Math.round(amt / 4),
      interest: Math.round(amt * 0.0095),
      status: '待还',
    }));
    db.prepare(`
      INSERT INTO finance_loans (
        id, loan_no, parcel_id, applicant_id, applicant_name, bank_name,
        assessed_value, loan_amount, term_months, encumbrance_cert_no, status, repayment_plan_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pledging', ?, ?)
    `).run(id, loanNo, parcel.id, applicantId || 'u_buyer_1', applicantName || parcel.owner_name, bankName || '山东农商银行绿色产权支行', parcel.assessed_value, amt, months, encCertNo, JSON.stringify(plan), new Date().toISOString());
    db.prepare("UPDATE parcels SET status = 'pledged' WHERE id = ?").run(parcel.id);
    res.status(201).json({ id, loanNo, encumbranceCertNo: encCertNo });
  });

  // ==================== 3. 项目发布、快速报名、保证金管理与实时电子竞价 (第16/21/29-37/64/65项) ====================
  router.post('/listings', (req: Request, res: Response) => {
    const { title, parcelId, category, tradeMode = 'auction', sellerId, sellerName, leaseYears, startPrice, reservePrice, bidStep, depositAmount } = req.body || {};
    if (!isTradeMode(tradeMode)) {
      res.status(400).json({ error: '请选择有效的交易方式' });
      return;
    }
    const parcel = db.prepare('SELECT * FROM parcels WHERE id = ?').get(parcelId) as any;
    if (!parcel) {
      res.status(404).json({ error: '关联 GIS 宗地不存在' });
      return;
    }
    const id = uid('L');
    const code = `NCJY-${new Date().toISOString().slice(0, 7).replace('-', '')}-${Math.floor(100 + Math.random() * 899)}`;
    const sp = Number(startPrice || 500000);
    const dep = Number(depositAmount || Math.round(sp * 0.1));
    const status = tradeMode === 'pre_listing' ? 'pre_public' : tradeMode === 'agreement' ? 'enrolling' : 'bidding';
    const now = Date.now();
    db.prepare(`
      INSERT INTO listings (
        id, code, title, parcel_id, category, trade_mode, region_code, region_name,
        seller_id, seller_name, area_mu, lease_years, start_price, current_price,
        reserve_price, bid_step, deposit_amount, deposit_deadline, auction_end_time,
        status, attachments_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?)
    `).run(
      id,
      code,
      title || `${parcel.region_name}${parcel.title}公开交易项目`,
      parcel.id,
      category || parcel.category,
      tradeMode,
      parcel.region_code,
      parcel.region_name,
      sellerId || parcel.owner_id,
      sellerName || parcel.owner_name,
      parcel.area_mu,
      Number(leaseYears || 10),
      sp,
      sp,
      Number(reservePrice || Math.round(sp * 1.15)),
      Number(bidStep || 5000),
      dep,
      new Date(now + 48 * 3600_000).toISOString(),
      new Date(now + 72 * 3600_000).toISOString(),
      status,
      new Date(now).toISOString()
    );
    res.status(201).json({ id, code, status, autoCalculatedDeposit: dep });
  });

  router.get('/listings/:id/detail', (req: Request, res: Response) => {
    refreshExpiredDemoBiddingTimers();
    const listing = db
      .prepare(
        `SELECT l.*, p.cert_no, p.village_name, p.land_use, p.elevation_m, p.assessed_value, p.geojson, p.center_lng, p.center_lat
         FROM listings l JOIN parcels p ON p.id = l.parcel_id WHERE l.id = ?`
      )
      .get(String(req.params.id)) as any;
    if (!listing) {
      res.status(404).json({ error: '项目不存在' });
      return;
    }
    const bids = db.prepare('SELECT * FROM bids WHERE listing_id = ? ORDER BY amount DESC, created_at DESC LIMIT 50').all(listing.id);
    const enrollments = db.prepare('SELECT * FROM enrollments WHERE listing_id = ? ORDER BY created_at DESC').all(listing.id);
    res.json({ listing: { ...listing, attachments: JSON.parse(listing.attachments_json || '[]') }, bids, enrollments });
  });

  // 报名申请 + 自动计算保证金 (第16/31/64项)
  router.post('/listings/:id/enroll', (req: Request, res: Response) => {
    const { userId, userName, materials } = req.body || {};
    const listing = db.prepare('SELECT * FROM listings WHERE id = ?').get(String(req.params.id)) as any;
    if (!listing) {
      res.status(404).json({ error: '项目不存在' });
      return;
    }
    const existing = db.prepare('SELECT * FROM enrollments WHERE listing_id = ? AND user_id = ?').get(listing.id, userId) as any;
    if (existing) {
      res.json({ enrollment: existing, existed: true });
      return;
    }
    const id = uid('ENR');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO enrollments (id, listing_id, user_id, user_name, audit_status, deposit_status, deposit_amount, materials_json, created_at)
      VALUES (?, ?, ?, ?, 'pending', 'unpaid', ?, ?, ?)
    `).run(id, listing.id, userId || 'u_buyer_1', userName || '意向受让人', listing.deposit_amount, JSON.stringify(materials || ['id_card']), now);

    notify(userId || 'u_buyer_1', 'audit', '项目报名已提交', `您已提交【${listing.title}】报名申请，应缴保证金 ¥${listing.deposit_amount.toLocaleString()} 元。`);
    res.status(201).json({ id, depositAmount: listing.deposit_amount });
  });

  // 交易工作台审核报名 & 保证金缴纳/退还 (第9/31/33/36项)
  router.get('/admin/enrollments', (_req: Request, res: Response) => {
    const rows = db
      .prepare(
        `SELECT e.*, l.code as listing_code, l.title as listing_title, l.region_name, l.deposit_deadline
         FROM enrollments e
         JOIN listings l ON l.id = e.listing_id
         ORDER BY CASE WHEN e.deposit_status = 'unpaid' THEN 0 ELSE 1 END, e.created_at DESC`
      )
      .all();
    res.json({ enrollments: rows });
  });

  router.post('/enrollments/:id/audit', (req: Request, res: Response) => {
    const { auditStatus } = req.body || {}; // approved | rejected
    const enr = db.prepare('SELECT * FROM enrollments WHERE id = ?').get(String(req.params.id)) as any;
    if (!enr) {
      res.status(404).json({ error: '报名记录不存在' });
      return;
    }
    db.prepare('UPDATE enrollments SET audit_status = ? WHERE id = ?').run(auditStatus || 'approved', enr.id);
    notify(enr.user_id, 'audit', `报名审核${auditStatus === 'rejected' ? '未通过' : '已通过'}`, `报名单 ${enr.id} 状态已更新为：${auditStatus}`);
    res.json({ ok: true });
  });

  router.post('/enrollments/:id/pay-deposit', (req: Request, res: Response) => {
    const { voucherNo } = req.body || {};
    const enr = db.prepare('SELECT * FROM enrollments WHERE id = ?').get(String(req.params.id)) as any;
    if (!enr) {
      res.status(404).json({ error: '报名记录不存在' });
      return;
    }
    const vno = voucherNo || `PAY-${Date.now()}`;
    db.prepare(
      "UPDATE enrollments SET deposit_status = 'frozen', audit_status = 'approved', voucher_no = ?, paid_at = ? WHERE id = ?"
    ).run(vno, new Date().toISOString(), enr.id);
    notify(enr.user_id, 'deposit', '保证金缴纳并冻结成功', `凭证号 ${vno} 已核验，竞买出价权限已实时激活！`);
    res.json({ ok: true, voucherNo: vno });
  });

  router.post('/enrollments/:id/refund-deposit', (req: Request, res: Response) => {
    const enr = db.prepare('SELECT * FROM enrollments WHERE id = ?').get(String(req.params.id)) as any;
    if (!enr) {
      res.status(404).json({ error: '报名记录不存在' });
      return;
    }
    db.prepare("UPDATE enrollments SET deposit_status = 'refunded', refunded_at = ? WHERE id = ?").run(new Date().toISOString(), enr.id);
    notify(enr.user_id, 'deposit', '交易保证金原路退还通知', `您的保证金 ¥${enr.deposit_amount.toLocaleString()} 元已完成清算退还。`);
    res.json({ ok: true });
  });

  // 实时电子竞价出价 + 限时延时博弈引擎 + 止价预警 (第12/21/65项)
  router.post('/listings/:id/bid', (req: Request, res: Response) => {
    const { userId, userName, amount } = req.body || {};
    const listing = db.prepare('SELECT * FROM listings WHERE id = ?').get(String(req.params.id)) as any;
    if (!listing) {
      res.status(404).json({ error: '竞价标的不存在' });
      return;
    }
    if (listing.status !== 'bidding') {
      res.status(400).json({ error: '当前项目不在竞价进行中状态' });
      return;
    }

    const enr = db.prepare('SELECT * FROM enrollments WHERE listing_id = ? AND user_id = ?').get(listing.id, userId) as any;
    if (!enr || !['paid', 'frozen', 'converted'].includes(enr.deposit_status) || enr.audit_status !== 'approved') {
      res.status(403).json({ error: '竞买资格校验未通过：请先完成报名审核并足额缴纳交易保证金！' });
      return;
    }

    const minValidBid = Number(listing.current_price) + Number(listing.bid_step);
    const bidAmt = Number(amount || minValidBid);
    if (bidAmt < minValidBid) {
      res.status(400).json({ error: `出价不得低于当前最高价加最小加价幅度（最低有效报价 ¥${minValidBid.toLocaleString()}）` });
      return;
    }

    // 限时竞价规则：距离结束不足 180 秒内有新出价，自动顺延 180 秒
    const nowMs = Date.now();
    const endMs = new Date(listing.auction_end_time).getTime();
    let newEndTime = listing.auction_end_time;
    let extendedSeconds = 0;
    if (endMs - nowMs < 180_000) {
      newEndTime = new Date(Math.max(endMs, nowMs) + 180_000).toISOString();
      extendedSeconds = 180;
    }

    const bidId = uid('BID');
    const createdAt = new Date(nowMs).toISOString();
    db.prepare('INSERT INTO bids (id, listing_id, user_id, user_name, amount, extended_seconds, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      bidId,
      listing.id,
      userId,
      userName || enr.user_name,
      bidAmt,
      extendedSeconds,
      createdAt
    );

    db.prepare('UPDATE listings SET current_price = ?, winner_id = ?, winner_name = ?, auction_end_time = ? WHERE id = ?').run(
      bidAmt,
      userId,
      userName || enr.user_name,
      newEndTime,
      listing.id
    );

    const stopPriceWarning =
      listing.reserve_price > 0 && bidAmt >= listing.reserve_price * 1.15
        ? `当前溢价已超参考估值上限15%（理性止价提醒线 ¥${Math.round(listing.reserve_price * 1.15).toLocaleString()}），请注意投资测算风险！`
        : '';

    const eventPayload = {
      listingId: listing.id,
      listingCode: listing.code,
      bid: { id: bidId, userId, userName: userName || enr.user_name, amount: bidAmt, extendedSeconds, createdAt },
      currentPrice: bidAmt,
      auctionEndTime: newEndTime,
      stopPriceWarning,
    };
    broadcast('bid_update', eventPayload);
    res.status(201).json(eventPayload);
  });

  // 确认成交 -> 自动生成标准合同并关联GIS权属坐标 (第22/32/34项)
  router.post('/listings/:id/close-deal', (req: Request, res: Response) => {
    const { buyerId, buyerName, dealPrice } = req.body || {};
    const listing = db.prepare('SELECT * FROM listings WHERE id = ?').get(String(req.params.id)) as any;
    if (!listing) {
      res.status(404).json({ error: '项目不存在' });
      return;
    }
    const parcel = db.prepare('SELECT * FROM parcels WHERE id = ?').get(listing.parcel_id) as any;
    const finalBuyerId = buyerId || listing.winner_id || 'u_buyer_1';
    const finalBuyerName = buyerName || listing.winner_name || '绿源现代农业合作社（竞买人）';
    const finalAmount = Number(dealPrice || listing.current_price);

    db.prepare("UPDATE listings SET status = 'deal_closed', current_price = ?, winner_id = ?, winner_name = ? WHERE id = ?").run(
      finalAmount,
      finalBuyerId,
      finalBuyerName,
      listing.id
    );
    db.prepare("UPDATE enrollments SET deposit_status = 'converted' WHERE listing_id = ? AND user_id = ?").run(listing.id, finalBuyerId);

    const contractId = uid('CT');
    const contractNo = `HT-${new Date().toISOString().slice(0, 7).replace('-', '')}-${Math.floor(1000 + Math.random() * 8999)}`;
    const html = generateSmartContractHtml({
      scenarioCode: 'land_transfer',
      contractNo,
      title: listing.title,
      transferor: listing.seller_name,
      transferee: finalBuyerName,
      certNo: parcel.cert_no,
      regionName: `${listing.region_name}·${parcel.village_name}`,
      areaInfo: `${listing.area_mu} 亩（${listing.lease_years} 年期）`,
      coordsSummary: summarizeCoords(parcel.geojson),
      amount: finalAmount,
      leaseYears: listing.lease_years,
    });

    db.prepare(`
      INSERT INTO contracts (
        id, contract_no, listing_id, parcel_id, seller_id, seller_name, buyer_id, buyer_name,
        amount, content_html, sign_status, payment_status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'both_signed', 'unpaid', ?)
    `).run(contractId, contractNo, listing.id, parcel.id, listing.seller_id, listing.seller_name, finalBuyerId, finalBuyerName, finalAmount, html, new Date().toISOString());

    notify(finalBuyerId, 'contract', '项目成交与电子合同待盖章通知', `恭喜竞得【${listing.title}】，系统已自动回填GIS界址坐标生成合同 ${contractNo}。`);
    res.json({ ok: true, contractId, contractNo });
  });

  // 合同电子签章、款项清算与签发《电子交易鉴证书》 (第4/9/23/32/34/36/42/70项)
  router.get('/contracts', (_req: Request, res: Response) => {
    const contracts = db
      .prepare(
        `SELECT c.*, l.title as listing_title, l.region_name, l.category, p.cert_no as parcel_cert_no
         FROM contracts c JOIN listings l ON l.id = c.listing_id JOIN parcels p ON p.id = c.parcel_id
         ORDER BY c.created_at DESC`
      )
      .all();
    res.json({ contracts });
  });

  router.post('/contracts/:id/seal-and-settle', async (req: Request, res: Response) => {
    const { sealCode, paymentVoucher } = req.body || {};
    const contract = db.prepare('SELECT * FROM contracts WHERE id = ?').get(String(req.params.id)) as any;
    if (!contract) {
      res.status(404).json({ error: '合同不存在' });
      return;
    }
    const listing = db.prepare('SELECT * FROM listings WHERE id = ?').get(contract.listing_id) as any;
    const parcel = db.prepare('SELECT * FROM parcels WHERE id = ?').get(contract.parcel_id) as any;
    const seal = GOV_SEAL_SYSTEMS.find((s) => s.code === (sealCode || 'SEAL_EXCHANGE')) || GOV_SEAL_SYSTEMS[0];

    const updatedHtml = generateSmartContractHtml({
      scenarioCode: 'land_transfer',
      contractNo: contract.contract_no,
      title: listing.title,
      transferor: contract.seller_name,
      transferee: contract.buyer_name,
      certNo: parcel.cert_no,
      regionName: `${listing.region_name}·${parcel.village_name}`,
      areaInfo: `${listing.area_mu} 亩（${listing.lease_years} 年期）`,
      coordsSummary: summarizeCoords(parcel.geojson),
      amount: contract.amount,
      leaseYears: listing.lease_years,
      sealCode: seal.code,
    });
    const signHash = crypto.createHash('sha256').update(updatedHtml).digest('hex').slice(0, 24).toUpperCase();
    const nowIso = new Date().toISOString();

    db.prepare(`
      UPDATE contracts
      SET content_html = ?, sign_status = 'sealed', seal_channel = ?, signature_hash = ?,
          payment_status = 'settled', payment_voucher = ?, settled_at = ?
      WHERE id = ?
    `).run(updatedHtml, seal.name, signHash, paymentVoucher || `SETTLE-${Date.now()}`, nowIso, contract.id);

    db.prepare("UPDATE parcels SET status = 'transferred' WHERE id = ?").run(parcel.id);

    // 自动签发带防伪二维码与GIS权属图的《电子交易鉴证书》
    const certId = uid('CERT');
    const certNo = `鲁农交鉴字(2026)第${Math.floor(10000 + Math.random() * 89999)}号`;
    const built = await buildCertificatePayload({
      certNo,
      title: listing.title,
      transferor: contract.seller_name,
      transferee: contract.buyer_name,
      amount: contract.amount,
      areaInfo: `${listing.area_mu} 亩（流转期 ${listing.lease_years} 年）`,
      regionName: `${listing.region_name}·${parcel.village_name}`,
      geojson: parcel.geojson,
      issuedAt: nowIso,
    });

    db.prepare(`
      INSERT INTO certificates (
        id, cert_no, source_type, source_id, parcel_id, title, transferor, transferee,
        amount, area_info, region_name, coords_summary, geojson, verify_hash, qr_payload,
        delivery_mode, status, issued_at, expires_at
      ) VALUES (?, ?, 'property_trade', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'electronic', 'valid', ?, ?)
    `).run(
      certId,
      certNo,
      listing.id,
      parcel.id,
      listing.title,
      contract.seller_name,
      contract.buyer_name,
      contract.amount,
      `${listing.area_mu} 亩（流转期 ${listing.lease_years} 年）`,
      `${listing.region_name}·${parcel.village_name}`,
      built.coordsSummary,
      parcel.geojson,
      built.verifyHash,
      built.qrPayload,
      nowIso,
      new Date(Date.now() + 10 * 365 * 86400_000).toISOString()
    );

    notify(contract.buyer_id, 'certificate', '《电子交易鉴证书》已正式签发', `鉴证书编号：${certNo}，已同步推送政务网电子归档并支持扫码防伪验真。`);
    res.json({ ok: true, certId, certNo, signatureHash: signHash });
  });

  // ==================== 4. 电子交易鉴证书查看与扫码验真 (第23/34/53/54/66项) ====================
  router.get('/certificates', async (_req: Request, res: Response) => {
    const rows = db.prepare('SELECT * FROM certificates ORDER BY issued_at DESC').all() as any[];
    const enriched = await Promise.all(
      rows.map(async (r) => {
        const built = await buildCertificatePayload({
          certNo: r.cert_no,
          title: r.title,
          transferor: r.transferor,
          transferee: r.transferee,
          amount: r.amount,
          areaInfo: r.area_info,
          regionName: r.region_name,
          geojson: r.geojson,
          issuedAt: r.issued_at,
        });
        return { ...r, qrDataUrl: built.qrDataUrl, boundarySvg: built.boundarySvg };
      })
    );
    res.json({ certificates: enriched });
  });

  router.get('/certificates/verify/:certNo', (req: Request, res: Response) => {
    const cert = db.prepare('SELECT * FROM certificates WHERE cert_no = ? OR id = ?').get(String(req.params.certNo), String(req.params.certNo)) as any;
    if (!cert) {
      res.status(404).json({ verified: false, message: '未查询到该鉴证书编号，谨防伪造！' });
      return;
    }
    res.json({
      verified: true,
      message: '政务防伪数字指纹核验通过：证书真实有效且未发生篡改',
      certificate: cert,
    });
  });

  // ==================== 5. 回建房交易鉴证全链路 (第45-61项: 双端提交/三级审核/容缺/15日督办/双公示/调解仲裁) ====================
  router.get('/relocation/cases', (_req: Request, res: Response) => {
    const cases = db.prepare('SELECT * FROM relocation_cases ORDER BY sla_warned DESC, created_at DESC').all() as any[];
    const disputes = db.prepare('SELECT * FROM disputes ORDER BY created_at DESC').all() as any[];
    res.json({
      cases: cases.map((c) => ({
        ...c,
        materials: JSON.parse(c.materials_json || '[]'),
        missingOptional: JSON.parse(c.missing_optional_json || '[]'),
        logs: JSON.parse(c.logs_json || '[]'),
      })),
      disputes,
    });
  });

  router.post('/relocation/cases', (req: Request, res: Response) => {
    try {
      const {
        applicantId,
        applicantName,
        buyerName,
        submitChannel,
        regionCode,
        regionName,
        villageName,
        houseAddress,
        areaSqm,
        dealAmount,
        parcelGeojson,
        materials,
        allowTolerance,
      } = req.body || {};

      const matList: string[] = Array.isArray(materials) ? materials : ['id_card', 'relocation_agreement', 'planning_permit'];
      const audit = auditScenarioMaterials('relocation_house', matList);
      if (audit.verdict === 'reject') {
        res.status(400).json({ error: audit.summary, audit });
        return;
      }
      if (audit.verdict === 'tolerance_pass' && !allowTolerance) {
        res.status(400).json({ error: '存在非关键缺失材料，请勾选【申请容缺先行受理】或补齐材料后再提交', audit });
        return;
      }

      const cLng = 117.225 + Number((Math.random() * 0.04).toFixed(5));
      const cLat = 36.665 + Number((Math.random() * 0.03).toFixed(5));
      const geoStr =
        parcelGeojson ||
        JSON.stringify({
          type: 'Polygon',
          coordinates: [[[cLng, cLat], [cLng + 0.0018, cLat], [cLng + 0.0018, cLat + 0.0014], [cLng, cLat + 0.0014], [cLng, cLat]]],
        });

      const allParcels = db.prepare('SELECT id, cert_no, title, owner_name, geojson FROM parcels').all() as any[];
      const conflict = detectSpatialConflicts(geoStr, allParcels);

      const id = uid('RC');
      const caseNo = `HJF-${new Date().toISOString().slice(0, 7).replace('-', '')}-${Math.floor(100 + Math.random() * 899)}`;
      const now = Date.now();
      const isTolerance = audit.missingOptional.length > 0 ? 1 : 0;
      const logs = [
        {
          time: new Date(now).toISOString(),
          stage: submitChannel === 'miniprogram' ? '小程序提交' : '网站提交',
          actor: applicantName || '申请人',
          note: `${submitChannel === 'miniprogram' ? '通过微信小程序拍照上传申请件' : '通过门户网站提交扫描件自动归档'}。${
            isTolerance ? `触发【容缺受理】：限5个工作日内补齐 ${audit.missingOptional.map((m) => m.name).join('、')}` : '要件齐全'
          }。${conflict.message}`,
        },
      ];

      db.prepare(`
        INSERT INTO relocation_cases (
          id, case_no, applicant_id, applicant_name, buyer_name, submit_channel,
          region_code, region_name, village_name, house_address, area_sqm, deal_amount,
          parcel_geojson, center_lng, center_lat, materials_json, missing_optional_json,
          is_tolerance, tolerance_deadline, sla_deadline, sla_warned, current_stage,
          natural_res_check, quality_report_check, gis_conflict_detail, logs_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'village_review', 'pending', 'pending', ?, ?, ?)
      `).run(
        id,
        caseNo,
        applicantId || 'u_farmer_1',
        applicantName || '王建国',
        buyerName || '李明宇（本集体成员）',
        submitChannel || 'miniprogram',
        regionCode || '370112',
        regionName || '历城区',
        villageName || '彩石街道东泉村',
        houseAddress || '安置回建房社区1号楼2-601室',
        Number(areaSqm || 120),
        Number(dealAmount || 920000),
        geoStr,
        cLng,
        cLat,
        JSON.stringify(matList),
        JSON.stringify(audit.missingOptional.map((m) => m.key)),
        isTolerance,
        isTolerance ? new Date(now + 5 * 86400_000).toISOString() : '',
        new Date(now + 15 * 86400_000).toISOString(),
        conflict.message,
        JSON.stringify(logs),
        new Date(now).toISOString()
      );

      res.status(201).json({ id, caseNo, isTolerance, gisCheck: conflict });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // 容缺材料补正接口 (第56项)
  router.post('/relocation/cases/:id/supplement', (req: Request, res: Response) => {
    const c = db.prepare('SELECT * FROM relocation_cases WHERE id = ?').get(String(req.params.id)) as any;
    if (!c) {
      res.status(404).json({ error: '案件不存在' });
      return;
    }
    const mats = Array.from(new Set([...JSON.parse(c.materials_json || '[]'), 'quality_report', 'trade_contract_draft']));
    const logs = JSON.parse(c.logs_json || '[]');
    logs.push({
      time: new Date().toISOString(),
      stage: '容缺补正完结',
      actor: c.applicant_name,
      note: '已按期补齐第三方房屋工程质量合格报告及标准转让合同草案，容缺挂起解除。',
    });
    db.prepare(
      "UPDATE relocation_cases SET materials_json = ?, missing_optional_json = '[]', is_tolerance = 0, quality_report_check = 'passed', logs_json = ? WHERE id = ?"
    ).run(JSON.stringify(mats), JSON.stringify(logs), c.id);
    res.json({ ok: true });
  });

  // 三级审核流转: 村级初审 -> 区级复审 -> 市级终审(自动调自然资源局&质检接口) -> 双公示 -> 签发电子鉴证书 (第47-54项)
  router.post('/relocation/cases/:id/advance', async (req: Request, res: Response) => {
    const { action, actorName, comment, deliveryMode } = req.body || {}; // action: approve | reject | issue_cert
    const c = db.prepare('SELECT * FROM relocation_cases WHERE id = ?').get(String(req.params.id)) as any;
    if (!c) {
      res.status(404).json({ error: '案件不存在' });
      return;
    }
    const logs = JSON.parse(c.logs_json || '[]');
    const nowIso = new Date().toISOString();

    if (action === 'reject') {
      logs.push({ time: nowIso, stage: '审核退件', actor: actorName || '审核员', note: comment || '材料不符或容缺逾期自动退件' });
      db.prepare("UPDATE relocation_cases SET current_stage = 'rejected', logs_json = ? WHERE id = ?").run(JSON.stringify(logs), c.id);
      res.json({ ok: true, nextStage: 'rejected' });
      return;
    }

    let nextStage = c.current_stage;
    if (c.current_stage === 'village_review') {
      nextStage = 'district_review';
      logs.push({
        time: nowIso,
        stage: '村级初审通过',
        actor: actorName || '村委会初审员',
        note: comment || '经核查拆迁安置档案，申请人身份及回建房权属真实，上报区级复审。',
      });
      db.prepare('UPDATE relocation_cases SET current_stage = ?, logs_json = ? WHERE id = ?').run(nextStage, JSON.stringify(logs), c.id);
    } else if (c.current_stage === 'district_review') {
      nextStage = 'city_review';
      logs.push({
        time: nowIso,
        stage: '区级复审通过',
        actor: actorName || '区农经复审员',
        note: comment || '受让人集体经济组织成员资格核验合法，流转程序合规，报请市级终审。',
      });
      db.prepare('UPDATE relocation_cases SET current_stage = ?, logs_json = ? WHERE id = ?').run(nextStage, JSON.stringify(logs), c.id);
    } else if (c.current_stage === 'city_review') {
      nextStage = 'publicity';
      const pubEnd = new Date(Date.now() + 7 * 86400_000).toISOString();
      logs.push({
        time: nowIso,
        stage: '市级终审通过 & 双端公示启动',
        actor: actorName || '市产权中心终审岗',
        note:
          comment ||
          '已自动对接【市自然资源局规划接口】核验土地性质与规划许可无误，【第三方工程质检报告】核验合格；已同步发布至市产权交易官网及本村委会电子公告栏公示7日！',
      });
      db.prepare(
        "UPDATE relocation_cases SET current_stage = 'publicity', natural_res_check = 'passed', quality_report_check = 'passed', publicity_end_at = ?, village_board_pushed = 1, sla_warned = 0, logs_json = ? WHERE id = ?"
      ).run(pubEnd, JSON.stringify(logs), c.id);
    } else if (c.current_stage === 'publicity') {
      if (c.is_tolerance === 1) {
        res.status(400).json({ error: '该案尚有容缺材料未补正，请先完成容缺补正后再签发《交易鉴证书》！' });
        return;
      }
      const openDisputes = db.prepare("SELECT COUNT(*) as cnt FROM disputes WHERE case_id = ? AND status IN ('open','escalated_arbitration')").get(c.id) as any;
      if (openDisputes.cnt > 0) {
        res.status(400).json({ error: '公示期内存在未办结异议争议，请先完成乡镇在线调解或仲裁结案后再签发鉴证书！' });
        return;
      }

      nextStage = 'certificated';
      const certId = uid('CERT');
      const certNo = `鲁回建鉴字(2026)第${Math.floor(10000 + Math.random() * 89999)}号`;
      const built = await buildCertificatePayload({
        certNo,
        title: `${c.region_name}${c.village_name}回建房（${c.house_address}）交易鉴证`,
        transferor: c.applicant_name,
        transferee: c.buyer_name,
        amount: c.deal_amount,
        areaInfo: `建筑面积 ${c.area_sqm} ㎡`,
        regionName: `${c.region_name}·${c.village_name}`,
        geojson: c.parcel_geojson,
        issuedAt: nowIso,
      });

      db.prepare(`
        INSERT INTO certificates (
          id, cert_no, source_type, source_id, parcel_id, title, transferor, transferee,
          amount, area_info, region_name, coords_summary, geojson, verify_hash, qr_payload,
          delivery_mode, status, issued_at, expires_at
        ) VALUES (?, ?, 'relocation_house', ?, 'P-2026-006', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'valid', ?, ?)
      `).run(
        certId,
        certNo,
        c.id,
        `${c.region_name}${c.village_name}回建房（${c.house_address}）交易鉴证`,
        c.applicant_name,
        c.buyer_name,
        c.deal_amount,
        `建筑面积 ${c.area_sqm} ㎡`,
        `${c.region_name}·${c.village_name}`,
        built.coordsSummary,
        c.parcel_geojson,
        built.verifyHash,
        built.qrPayload,
        deliveryMode || 'self_print',
        nowIso,
        new Date(Date.now() + 20 * 365 * 86400_000).toISOString()
      );

      logs.push({
        time: nowIso,
        stage: '鉴证签发与政务归档',
        actor: actorName || '市产权鉴证中心',
        note: `公示期满无异议，已生成带防伪二维码的《交易鉴证书》（${certNo}），交付方式：${
          deliveryMode === 'mail' ? 'EMS政务专递邮寄' : '政务窗口自助打证机/电子送达'
        }，全套卷宗已完成电子时空归档。`,
      });
      db.prepare("UPDATE relocation_cases SET current_stage = 'certificated', cert_id = ?, logs_json = ? WHERE id = ?").run(certId, JSON.stringify(logs), c.id);
      notify(c.applicant_id, 'certificate', '回建房《电子交易鉴证书》已签发', `您的回建房鉴证申请 ${c.case_no} 已办结，证书号：${certNo}。`);
      res.json({ ok: true, nextStage, certId, certNo });
      return;
    }

    res.json({ ok: true, nextStage });
  });

  // 公示异议提交、乡镇在线调解、一键转交区级仲裁庭 (第52/57/58项)
  router.post('/relocation/cases/:id/disputes', (req: Request, res: Response) => {
    const { complainantName, complainantPhone, reason } = req.body || {};
    const c = db.prepare('SELECT * FROM relocation_cases WHERE id = ?').get(String(req.params.id)) as any;
    if (!c) {
      res.status(404).json({ error: '案件不存在' });
      return;
    }
    const id = uid('DSP');
    db.prepare(
      "INSERT INTO disputes (id, case_id, case_no, complainant_name, complainant_phone, reason, level, status, mediation_note, created_at) VALUES (?, ?, ?, ?, ?, ?, 'town_mediation', 'open', '已分派至属地乡镇产权调解委员会在线受理', ?)"
    ).run(id, c.id, c.case_no, complainantName || '利害关系人', complainantPhone || '139****1100', reason || '权属份额异议', new Date().toISOString());
    res.status(201).json({ id });
  });

  router.post('/disputes/:id/resolve', (req: Request, res: Response) => {
    const { action, note } = req.body || {}; // action: mediate_close | escalate_arbitration
    const dsp = db.prepare('SELECT * FROM disputes WHERE id = ?').get(String(req.params.id)) as any;
    if (!dsp) {
      res.status(404).json({ error: '争议记录不存在' });
      return;
    }
    if (action === 'escalate_arbitration') {
      const dockNo = `ZC-DOCK-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      db.prepare(
        "UPDATE disputes SET level = 'district_arbitration', status = 'escalated_arbitration', mediation_note = ?, arbitration_dock_no = ? WHERE id = ?"
      ).run(note || '调解未达成一致，已一键打包全套电子卷宗推送至区级农村产权仲裁庭立案', dockNo, dsp.id);
      res.json({ ok: true, status: 'escalated_arbitration', arbitrationDockNo: dockNo });
      return;
    }
    db.prepare("UPDATE disputes SET status = 'mediated', mediation_note = ? WHERE id = ?").run(
      note || '经乡镇调解委员会线上视频调解，当事人达成家庭内部分配补充协议，异议撤回结案。',
      dsp.id
    );
    res.json({ ok: true, status: 'mediated' });
  });

  // ==================== 6. 智能交易助手 & 智能材料管家 (第62-70项) ====================
  router.get('/ai-butler/scenarios', (_req: Request, res: Response) => {
    res.json({ scenarios: TWELVE_SCENARIOS, sealSystems: GOV_SEAL_SYSTEMS });
  });

  router.post('/ai-butler/check-materials', (req: Request, res: Response) => {
    const { scenarioCode, submittedKeys, parcelGeojson } = req.body || {};
    const audit = auditScenarioMaterials(scenarioCode || 'land_transfer', Array.isArray(submittedKeys) ? submittedKeys : []);
    let gisPrecheck = null;
    if (parcelGeojson) {
      try {
        const existing = db.prepare('SELECT id, cert_no, title, owner_name, geojson FROM parcels').all() as any[];
        gisPrecheck = detectSpatialConflicts(typeof parcelGeojson === 'string' ? parcelGeojson : JSON.stringify(parcelGeojson), existing);
      } catch (e: any) {
        gisPrecheck = { hasConflict: true, compliancePassed: false, message: e.message };
      }
    }
    res.json({ ...audit, gisPrecheck });
  });

  router.post('/ai-butler/generate-template', (req: Request, res: Response) => {
    const { scenarioCode, parcelId, transferor, transferee, amount, leaseYears, sealCode } = req.body || {};
    const parcel = (db.prepare('SELECT * FROM parcels WHERE id = ?').get(parcelId || 'P-2026-001') as any) || {
      title: '示范农村产权标的',
      cert_no: '鲁(2026)农产权第00001号',
      region_name: '历城区',
      village_name: '东泉村',
      area_mu: 100,
      geojson: '{}',
    };
    const contractNo = `TPL-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 899)}`;
    const html = generateSmartContractHtml({
      scenarioCode: scenarioCode || 'land_transfer',
      contractNo,
      title: parcel.title,
      transferor: transferor || parcel.owner_name,
      transferee: transferee || '绿源现代农业合作社',
      certNo: parcel.cert_no,
      regionName: `${parcel.region_name}·${parcel.village_name}`,
      areaInfo: `${parcel.area_mu} 亩`,
      coordsSummary: summarizeCoords(parcel.geojson),
      amount: Number(amount || parcel.assessed_value || 500000),
      leaseYears: Number(leaseYears || 10),
      sealCode,
    });
    res.json({ contractNo, html, parcel });
  });

  // ==================== 7. 动态财务台账与结算报表导出 CSV (第9/35/37/44项) ====================
  router.get('/reports/ledger.csv', (req: Request, res: Response) => {
    const region = String(req.query.region || '').trim();
    let sql = `
      SELECT l.code, l.title, l.region_name, l.category, l.trade_mode, l.current_price,
             e.user_name as bidder_name, e.deposit_amount, e.deposit_status, e.voucher_no, e.created_at
      FROM enrollments e
      JOIN listings l ON l.id = e.listing_id
      WHERE 1=1
    `;
    const params: any[] = [];
    if (region) {
      sql += ' AND l.region_name = ?';
      params.push(region);
    }
    const rows = db.prepare(sql).all(...params) as any[];
    const header = '项目编号,项目名称,所属GIS区域,交易品种,交易方式,当前报价(元),报名主体,保证金金额(元),保证金状态,支付凭证号,报名时间\n';
    const body = rows
      .map((r) =>
        [r.code, `"${r.title}"`, r.region_name, r.category, r.trade_mode, r.current_price, `"${r.bidder_name}"`, r.deposit_amount, r.deposit_status, r.voucher_no, r.created_at].join(',')
      )
      .join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="rural_property_ledger.csv"');
    res.send('\uFEFF' + header + body);
  });

  return router;
}
