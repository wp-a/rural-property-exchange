import { Router, Request, Response } from 'express';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import { buildCertificatePayload } from '../services/certService.js';

export function createComplianceRouter(db: DatabaseSync): Router {
  const router = Router();

  // 1. 审批流与GIS地理权限规则配置 (第39-41项)
  router.get('/workflow-rules', (_req: Request, res: Response) => {
    const rules = db.prepare('SELECT * FROM workflow_rules ORDER BY id ASC').all();
    res.json({ rules });
  });

  router.post('/workflow-rules/:id/toggle', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const rule = db.prepare('SELECT * FROM workflow_rules WHERE id = ?').get(id) as any;
    if (!rule) {
      res.status(404).json({ error: '规则不存在' });
      return;
    }
    const nextEnabled = rule.enabled ? 0 : 1;
    const threshold = req.body?.thresholdAmount !== undefined ? Number(req.body.thresholdAmount) : rule.threshold_amount;
    db.prepare('UPDATE workflow_rules SET enabled = ?, threshold_amount = ?, updated_at = ? WHERE id = ?').run(
      nextEnabled,
      threshold,
      new Date().toISOString(),
      id
    );
    res.json({ ok: true, enabled: nextEnabled, thresholdAmount: threshold });
  });

  // 2. 预挂牌意向审核与转正式挂牌 (第25/30项)
  router.post('/listings/:id/approve-prelisting', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const { targetMode, auditRemark } = req.body || {}; // targetMode: auction | agreement
    const listing = db.prepare('SELECT * FROM listings WHERE id = ?').get(id) as any;
    if (!listing) {
      res.status(404).json({ error: '预挂牌项目不存在' });
      return;
    }
    const mode = targetMode === 'agreement' ? 'agreement' : 'auction';
    const nextStatus = mode === 'auction' ? 'bidding' : 'enrolling';
    db.prepare('UPDATE listings SET trade_mode = ?, status = ?, audit_remark = ? WHERE id = ?').run(
      mode,
      nextStatus,
      auditRemark || '预挂牌期满审核通过，已转为正式公开交易标的',
      id
    );
    res.json({ ok: true, tradeMode: mode, status: nextStatus });
  });

  // 3. 查看生成的《电子他项权证》(含抵押地块GIS宗地图与防伪核验码, 第27项)
  router.get('/finance/loans/:id/certificate', async (req: Request, res: Response) => {
    const loan = db
      .prepare(
        `SELECT f.*, p.title as parcel_title, p.cert_no as parcel_cert_no, p.area_mu, p.region_name, p.village_name, p.geojson
         FROM finance_loans f JOIN parcels p ON p.id = f.parcel_id WHERE f.id = ?`
      )
      .get(String(req.params.id)) as any;
    if (!loan) {
      res.status(404).json({ error: '未找到抵押融资记录' });
      return;
    }
    const built = await buildCertificatePayload({
      certNo: loan.encumbrance_cert_no,
      title: `${loan.parcel_title}（产权抵押他项权登记）`,
      transferor: `${loan.applicant_name}（抵押人）`,
      transferee: `${loan.bank_name}（他项权人）`,
      amount: loan.loan_amount,
      areaInfo: `抵押面积 ${loan.area_mu} 亩 · 期限 ${loan.term_months} 个月`,
      regionName: `${loan.region_name}·${loan.village_name}`,
      geojson: loan.geojson,
      issuedAt: loan.created_at,
    });
    res.json({
      certificate: {
        cert_no: loan.encumbrance_cert_no,
        title: `${loan.parcel_title}（农村产权抵押电子他项权证）`,
        transferor: `${loan.applicant_name}（出质/抵押人）`,
        transferee: `${loan.bank_name}（抵押权人）`,
        amount: loan.loan_amount,
        area_info: `宗地 ${loan.area_mu} 亩 · 授信期 ${loan.term_months} 个月`,
        region_name: `${loan.region_name}·${loan.village_name}`,
        coords_summary: built.coordsSummary,
        verify_hash: built.verifyHash,
        issued_at: loan.created_at,
        qrDataUrl: built.qrDataUrl,
        boundarySvg: built.boundarySvg,
      },
    });
  });

  // 4. 资金清算与多维度交易流水查询 + 合同明细导出 (第9/35/36/37/44项)
  router.get('/ledger/transactions', (req: Request, res: Response) => {
    const voucher = String(req.query.voucher || '').trim();
    const region = String(req.query.region || '').trim();
    const category = String(req.query.category || '').trim();
    const startDate = String(req.query.startDate || '').trim();

    const depositFlows = db
      .prepare(
        `SELECT e.id, '保证金台账' as flow_type, COALESCE(NULLIF(e.voucher_no,''), e.id) as serial_no,
                l.code as project_code, l.title as project_title, l.region_name, l.category,
                e.user_name as payer_name, e.deposit_amount as amount, e.deposit_status as status,
                COALESCE(e.paid_at, e.created_at) as tx_time
         FROM enrollments e JOIN listings l ON l.id = e.listing_id`
      )
      .all() as any[];

    const contractFlows = db
      .prepare(
        `SELECT c.id, '合同款清算' as flow_type, COALESCE(NULLIF(c.payment_voucher,''), c.contract_no) as serial_no,
                l.code as project_code, l.title as project_title, l.region_name, l.category,
                c.buyer_name as payer_name, c.amount as amount, c.payment_status as status,
                COALESCE(c.settled_at, c.created_at) as tx_time
         FROM contracts c JOIN listings l ON l.id = c.listing_id`
      )
      .all() as any[];

    let combined = [...depositFlows, ...contractFlows].sort((a, b) => String(b.tx_time).localeCompare(String(a.tx_time)));
    if (voucher) combined = combined.filter((x) => x.serial_no.toLowerCase().includes(voucher.toLowerCase()) || x.project_code.toLowerCase().includes(voucher.toLowerCase()));
    if (region) combined = combined.filter((x) => x.region_name === region);
    if (category) combined = combined.filter((x) => x.category === category);
    if (startDate) combined = combined.filter((x) => String(x.tx_time).slice(0, 10) >= startDate);

    res.json({
      transactions: combined,
      totalDepositVolume: depositFlows.reduce((s, x) => s + Number(x.amount || 0), 0),
      totalSettledVolume: contractFlows.reduce((s, x) => s + Number(x.amount || 0), 0),
    });
  });

  router.get('/reports/contracts.csv', (req: Request, res: Response) => {
    const region = String(req.query.region || '').trim();
    let sql = `
      SELECT c.contract_no, l.code as listing_code, l.title, l.region_name, l.category,
             c.seller_name, c.buyer_name, c.amount, c.sign_status, c.seal_channel, c.payment_status, c.settled_at
      FROM contracts c JOIN listings l ON l.id = c.listing_id WHERE 1=1
    `;
    const params: any[] = [];
    if (region) {
      sql += ' AND l.region_name = ?';
      params.push(region);
    }
    const rows = db.prepare(sql).all(...params) as any[];
    const header = '合同编号,项目编号,标的名称,所属GIS区域,交易品种,转让方,受让方,成交金额(元),签署状态,签章通道,清算状态,办结时间\n';
    const body = rows
      .map((r) =>
        [
          r.contract_no,
          r.listing_code,
          `"${r.title}"`,
          r.region_name,
          r.category,
          `"${r.seller_name}"`,
          `"${r.buyer_name}"`,
          r.amount,
          r.sign_status,
          `"${r.seal_channel || ''}"`,
          r.payment_status,
          r.settled_at || '',
        ].join(',')
      )
      .join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="rural_property_contracts_detail.csv"');
    res.send('\uFEFF' + header + body);
  });

  // 5. 鉴证书纸质打印登记、EMS邮寄送达与政务网电子送达 (第54/66项)
  router.post('/certificates/:id/delivery', (req: Request, res: Response) => {
    const id = String(req.params.id);
    const { deliveryMode, mailAddress } = req.body || {}; // self_print | mail | electronic
    const cert = db.prepare('SELECT * FROM certificates WHERE id = ? OR cert_no = ?').get(id, id) as any;
    if (!cert) {
      res.status(404).json({ error: '鉴证书不存在' });
      return;
    }
    const trackingNo = deliveryMode === 'mail' ? `EMS${Date.now().toString().slice(-9)}CN` : '';
    db.prepare('UPDATE certificates SET delivery_mode = ?, mail_address = ?, tracking_no = ? WHERE id = ?').run(
      deliveryMode || 'self_print',
      mailAddress || '',
      trackingNo,
      cert.id
    );
    res.json({
      ok: true,
      deliveryMode: deliveryMode || 'self_print',
      trackingNo,
      govArchiveReceipt: `GOV-ARC-${cert.id.slice(-6)}`,
    });
  });

  // 6. 智能时空档案管家: 按项目/案件编号、关键词、经纬度空间坐标检索全量电子归档材料 (第59/67项)
  router.get('/archives/search', (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const lng = req.query.lng ? Number(req.query.lng) : null;
    const lat = req.query.lat ? Number(req.query.lat) : null;
    const radiusDeg = Number(req.query.radiusDeg || 0.12); // 默认约 ~12km 空间检索圈

    const listingArchives = db
      .prepare(
        `SELECT l.id, l.code as archive_no, '产权交易卷宗' as archive_type, l.title, l.region_name,
                p.cert_no, p.center_lng as lng, p.center_lat as lat, l.status, l.attachments_json, l.created_at
         FROM listings l JOIN parcels p ON p.id = l.parcel_id`
      )
      .all() as any[];

    const relocArchives = db
      .prepare(
        `SELECT id, case_no as archive_no, '回建房鉴证卷宗' as archive_type,
                (region_name || village_name || ' ' || house_address) as title, region_name,
                case_no as cert_no, center_lng as lng, center_lat as lat, current_stage as status, materials_json as attachments_json, created_at
         FROM relocation_cases`
      )
      .all() as any[];

    let items = [...listingArchives, ...relocArchives].map((it) => ({
      ...it,
      attachments: JSON.parse(it.attachments_json || '[]'),
    }));

    if (q) {
      items = items.filter(
        (x) =>
          String(x.archive_no).toLowerCase().includes(q) ||
          String(x.title).toLowerCase().includes(q) ||
          String(x.cert_no).toLowerCase().includes(q) ||
          `${x.lng},${x.lat}`.includes(q)
      );
    }

    if (lng !== null && lat !== null && !Number.isNaN(lng) && !Number.isNaN(lat)) {
      items = items
        .map((x) => ({
          ...x,
          distanceKm: Math.round(Math.hypot((Number(x.lng) - lng) * 92, (Number(x.lat) - lat) * 111) * 100) / 100,
        }))
        .filter((x) => Math.abs(Number(x.lng) - lng) <= radiusDeg && Math.abs(Number(x.lat) - lat) <= radiusDeg)
        .sort((a, b) => a.distanceKm - b.distanceKm);
    }

    res.json({ archives: items });
  });

  // 7. 智能预警中心: 合同到期续签提醒 + 权证年检代办 + 保证金超时 + 15工作日督办 (第64/68项)
  router.get('/alerts/center', (_req: Request, res: Response) => {
    const unpaidAlerts = db
      .prepare(
        `SELECT e.id, l.code, l.title, e.user_name, e.deposit_amount, l.deposit_deadline
         FROM enrollments e JOIN listings l ON l.id = e.listing_id WHERE e.deposit_status = 'unpaid'`
      )
      .all();

    const slaAlerts = db.prepare('SELECT id, case_no, village_name, house_address, applicant_name, sla_deadline FROM relocation_cases WHERE sla_warned = 1').all();

    const parcels = db.prepare('SELECT id, cert_no, title, category, owner_name, region_name FROM parcels').all() as any[];
    const inspections = db.prepare('SELECT * FROM annual_inspections ORDER BY created_at DESC').all() as any[];
    const inspectedSet = new Set(inspections.map((i) => i.parcel_id));

    const contractExpiryAlerts = [
      {
        id: 'EXP-01',
        contractNo: 'HT-202112-015',
        title: '历城区彩石街道北宅村86亩果园5年期流转合同（距到期不足45天）',
        counterparty: '北宅林果专业合作社',
        expireDate: '2026-12-31',
        suggestion: '建议提前30日发起续签优先承租权征询或重新预挂牌',
      },
    ];

    const certInspectCandidates = parcels.slice(0, 4).map((p) => ({
      parcelId: p.id,
      certNo: p.cert_no,
      title: p.title,
      category: p.category,
      ownerName: p.owner_name,
      regionName: p.region_name,
      dueDate: '2026-12-20',
      agencySubmitted: inspectedSet.has(p.id),
    }));

    res.json({
      unpaidAlerts,
      slaAlerts,
      contractExpiryAlerts,
      certInspectCandidates,
      inspections,
    });
  });

  router.post('/alerts/annual-inspect', (req: Request, res: Response) => {
    const { parcelId, applicantName } = req.body || {};
    const parcel = db.prepare('SELECT * FROM parcels WHERE id = ?').get(String(parcelId)) as any;
    if (!parcel) {
      res.status(404).json({ error: '未找到权属档案' });
      return;
    }
    const id = `INSP-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    db.prepare(
      "INSERT INTO annual_inspections (id, parcel_id, cert_no, applicant_name, inspect_year, status, agency_note, created_at) VALUES (?, ?, ?, ?, 2026, 'processing', ?, ?)"
    ).run(
      id,
      parcel.id,
      parcel.cert_no,
      applicantName || parcel.owner_name,
      '已生成2026年度农林权证年检代办工单，同步推送属地农经/林政服务专窗联审',
      new Date().toISOString()
    );
    res.status(201).json({ id, certNo: parcel.cert_no });
  });

  return router;
}
