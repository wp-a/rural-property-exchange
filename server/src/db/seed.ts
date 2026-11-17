import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import { generateSmartContractHtml } from '../services/aiButler.js';
import { summarizeCoords } from '../services/certService.js';

function rectPoly(lng: number, lat: number, dLng = 0.0042, dLat = 0.0031): string {
  return JSON.stringify({
    type: 'Polygon',
    coordinates: [
      [
        [Number(lng.toFixed(6)), Number(lat.toFixed(6))],
        [Number((lng + dLng).toFixed(6)), Number(lat.toFixed(6))],
        [Number((lng + dLng).toFixed(6)), Number((lat + dLat).toFixed(6))],
        [Number(lng.toFixed(6)), Number((lat + dLat).toFixed(6))],
        [Number(lng.toFixed(6)), Number(lat.toFixed(6))],
      ],
    ],
  });
}

export function seedIfEmpty(db: DatabaseSync): void {
  const wfCount = (db.prepare('SELECT COUNT(*) as c FROM workflow_rules').get() as { c: number }).c;
  if (wfCount === 0) {
    const nowIso = new Date().toISOString();
    const insRule = db.prepare(
      'INSERT INTO workflow_rules (id, rule_key, title, scope_region, enabled, threshold_amount, description, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    insRule.run('WF-01', 'cross_region_gis_countersign', '跨GIS行政区交易自动触发市级联审会签', '全市跨区县网格', 1, 0, '当受让方所属区域与宗地GIS网格跨区县时，自动追加市级农经专班复核节点', nowIso);
    insRule.run('WF-02', 'high_value_collective_vote', '重大集体资产（≥100万）强制核验村民表决附件', '全市全域', 1, 1000000, '挂牌起始价或成交结算金额达阈值时，发布与结算审批强制校验三分之二以上成员签字表', nowIso);
    insRule.run('WF-03', 'contract_gis_seal_mandatory', '合同清算前强制通过GIS边界防篡改与政务签章核验', '全市全域', 1, 0, '未嵌入CGCS2000界址坐标及政务CA数字摘要的合同禁止进入资金清算划拨环节', nowIso);
    insRule.run('WF-04', 'relocation_15d_auto_supervise', '回建房鉴证超15个工作日自动挂牌督办并邮件抄送', '各区县/镇街', 1, 0, '全流程超过15个工作日未办结自动标红督办，同步推送站内信与政务邮箱通知', nowIso);
  }

  const row = db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number };
  if (row.c > 0) return;

  const now = new Date();
  const iso = (offsetHours = 0) => new Date(now.getTime() + offsetHours * 3600_000).toISOString();

  // 1. 多级角色账户 (第40-41项: 普通用户、村级初审、区级复审、市级操作/审核员、乡镇调解员)
  const users = [
    ['u_farmer_1', '王建国（农户/出让方）', 'user', '370112', '历城区·彩石街道', '138****5612', '3701121978****2119'],
    ['u_buyer_1', '绿源现代农业合作社（竞买人）', 'user', '370114', '章丘区·双山街道', '139****8801', '91370114MA3****82X'],
    ['u_village_1', '李书芹（东泉村委会初审员）', 'village_reviewer', '370112', '历城区·彩石街道', '150****2301', '3701121983****0922'],
    ['u_district_1', '赵明远（历城区农经复审员）', 'district_reviewer', '370112', '历城区', '151****7710', '3701121985****3315'],
    ['u_city_admin', '陈正华（市产权交易中心终审管理员）', 'city_admin', '370100', '全市全域', '186****0001', '3701021980****1018'],
    ['u_mediator_1', '周和平（乡镇产权调解委员会）', 'mediator', '370112', '历城区·彩石街道', '155****6690', '3701121976****4410'],
  ];
  const insUser = db.prepare(
    'INSERT INTO users (id, name, role, region_code, region_name, phone, id_card_masked) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  for (const u of users) insUser.run(...u);

  // 2. GIS 产权地块档案 (覆盖多品种、含3D高程与历史变更轨迹)
  const parcels = [
    {
      id: 'P-2026-001',
      cert_no: '鲁(2026)历城农地经权第00128号',
      title: '彩石街道东泉村高标准连片水浇地01号宗地',
      category: '农村土地经营权',
      owner_id: 'u_farmer_1',
      owner_name: '东泉村股份经济合作社',
      region_code: '370112',
      region_name: '历城区',
      village_name: '彩石街道东泉村',
      area_mu: 215.6,
      land_use: '高标准基本农田（粮食/设施蔬菜）',
      elevation_m: 142.5,
      assessed_value: 1980000,
      status: 'trading',
      lng: 117.246,
      lat: 36.642,
      dLng: 0.0065,
      dLat: 0.0048,
      history: [
        { date: '2021-03-15', event: '农村土地承包经营权确权登记颁证', actor: '历城区农业农村局' },
        { date: '2026-10-20', event: '村民代表大会表决同意集中流转挂牌', actor: '东泉村股份经济合作社' },
      ],
    },
    {
      id: 'P-2026-002',
      cert_no: '鲁(2026)章丘林权证字第00419号',
      title: '垛庄镇南山生态板栗经济林区B2林班',
      category: '林权',
      owner_id: 'u_farmer_1',
      owner_name: '南山村集体林场',
      region_code: '370114',
      region_name: '章丘区',
      village_name: '垛庄镇南山村',
      area_mu: 380.0,
      land_use: '商品经济林（板栗及林下中药材）',
      elevation_m: 318.0,
      assessed_value: 2760000,
      status: 'trading',
      lng: 117.462,
      lat: 36.535,
      dLng: 0.0078,
      dLat: 0.0056,
      history: [
        { date: '2020-08-10', event: '集体林权不动产统一换证登记', actor: '市自然资源和规划局' },
        { date: '2026-11-02', event: '林木资产评估备案（评估值276万元）', actor: '鲁林资产评估事务所' },
      ],
    },
    {
      id: 'P-2026-003',
      cert_no: '鲁(2026)长清宅用字第00872号',
      title: '万德街道马套村茶旅康养闲置农房院落06号',
      category: '宅基地使用权',
      owner_id: 'u_farmer_1',
      owner_name: '王建国户',
      region_code: '370113',
      region_name: '长清区',
      village_name: '万德街道马套村',
      area_mu: 0.48,
      land_use: '宅基地及农房经营权盘活（乡村民宿）',
      elevation_m: 186.0,
      assessed_value: 460000,
      status: 'trading',
      lng: 116.925,
      lat: 36.382,
      dLng: 0.0024,
      dLat: 0.0019,
      history: [{ date: '2022-05-19', event: '房地一体宅基地确权颁证', actor: '长清区自然资源局' }],
    },
    {
      id: 'P-2026-004',
      cert_no: '鲁(2026)莱芜渔养证字第00095号',
      title: '雪野街道上游生态库湾智慧渔业养殖区',
      category: '水面养殖权',
      owner_id: 'u_buyer_1',
      owner_name: '雪野湖生态水产社',
      region_code: '370116',
      region_name: '莱芜区',
      village_name: '雪野街道上游村',
      area_mu: 145.0,
      land_use: '生态净水渔业养殖水面',
      elevation_m: 232.0,
      assessed_value: 1320000,
      status: 'transferred',
      lng: 117.561,
      lat: 36.418,
      dLng: 0.0055,
      dLat: 0.0042,
      history: [
        { date: '2026-09-12', event: '公开电子竞价溢价18.5%成交', actor: '市农村产权交易中心' },
        { date: '2026-09-18', event: '签发《电子交易鉴证书》并办结他项权抵押融资', actor: '莱芜农商银行协同专窗' },
      ],
    },
    {
      id: 'P-2026-005',
      cert_no: '鲁(2026)济阳集建字第00211号',
      title: '崔寨街道现代农产品冷链物流仓储建设用地',
      category: '集体经营性资产',
      owner_id: 'u_farmer_1',
      owner_name: '崔寨集体资产运营中心',
      region_code: '370115',
      region_name: '济阳区',
      village_name: '崔寨街道东升村',
      area_mu: 28.5,
      land_use: '集体经营性建设用地（仓储冷链）',
      elevation_m: 24.5,
      assessed_value: 5600000,
      status: 'active',
      lng: 117.152,
      lat: 36.875,
      dLng: 0.0045,
      dLat: 0.0036,
      history: [{ date: '2026-10-05', event: '取得入市规划条件函，进入预挂牌招商阶段', actor: '济阳区自然资源局' }],
    },
    {
      id: 'P-2026-006',
      cert_no: '鲁(2026)历城安置房字第01902号',
      title: '唐冶片区东泉安置回建房锦绣苑3号楼1-802室宗地',
      category: '回建房',
      owner_id: 'u_farmer_1',
      owner_name: '王建国',
      region_code: '370112',
      region_name: '历城区',
      village_name: '彩石街道东泉村',
      area_mu: 0.21,
      land_use: '村民拆迁安置回建住宅',
      elevation_m: 89.0,
      assessed_value: 1180000,
      status: 'trading',
      lng: 117.218,
      lat: 36.685,
      dLng: 0.0021,
      dLat: 0.0016,
      history: [{ date: '2025-12-01', event: '安置选房确认及竣工测绘备案', actor: '历城区城改办' }],
    },
  ];

  const insParcel = db.prepare(`
    INSERT INTO parcels (
      id, cert_no, title, category, owner_id, owner_name, region_code, region_name,
      village_name, area_mu, land_use, elevation_m, assessed_value, status,
      geojson, center_lng, center_lat, history_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const p of parcels) {
    insParcel.run(
      p.id,
      p.cert_no,
      p.title,
      p.category,
      p.owner_id,
      p.owner_name,
      p.region_code,
      p.region_name,
      p.village_name,
      p.area_mu,
      p.land_use,
      p.elevation_m,
      p.assessed_value,
      p.status,
      rectPoly(p.lng, p.lat, p.dLng, p.dLat),
      Number((p.lng + p.dLng / 2).toFixed(6)),
      Number((p.lat + p.dLat / 2).toFixed(6)),
      JSON.stringify(p.history),
      iso(-240)
    );
  }

  // 3. 交易项目: 实时竞拍中、协议流转、预挂牌、已成交历史标杆
  const listings = [
    {
      id: 'L-2026-101',
      code: 'NCJY-202611-001',
      title: '历城区彩石街道东泉村215.6亩高标准水浇地10年经营权公开竞拍',
      parcel_id: 'P-2026-001',
      category: '农村土地经营权',
      trade_mode: 'auction',
      region_code: '370112',
      region_name: '历城区',
      seller_id: 'u_farmer_1',
      seller_name: '东泉村股份经济合作社',
      area_mu: 215.6,
      lease_years: 10,
      start_price: 1720000,
      current_price: 1810000,
      reserve_price: 1950000,
      bid_step: 10000,
      deposit_amount: 180000,
      deposit_deadline: iso(1.5), // 临近截止预警
      auction_end_time: iso(2.5),
      status: 'bidding',
      winner_id: 'u_buyer_1',
      winner_name: '绿源现代农业合作社（竞买人）',
      attachments: ['东泉村三分之二村民代表决议.pdf', '土壤肥力与灌溉设施检测单.pdf', '标准流转合同样本.pdf'],
    },
    {
      id: 'L-2026-102',
      code: 'NCJY-202611-002',
      title: '章丘区垛庄镇南山村380亩生态板栗经济林15年经营权电子竞价',
      parcel_id: 'P-2026-002',
      category: '林权',
      trade_mode: 'auction',
      region_code: '370114',
      region_name: '章丘区',
      seller_id: 'u_farmer_1',
      seller_name: '南山村集体林场',
      area_mu: 380.0,
      lease_years: 15,
      start_price: 2400000,
      current_price: 2480000,
      reserve_price: 2700000,
      bid_step: 20000,
      deposit_amount: 240000,
      deposit_deadline: iso(0.8),
      auction_end_time: iso(0.04), // 约2分24秒，演示最后3分钟出价自动顺延！
      status: 'bidding',
      winner_id: 'u_buyer_1',
      winner_name: '绿源现代农业合作社（竞买人）',
      attachments: ['鲁林评估字2026-089号报告.pdf', '林权宗地CGCS2000坐标表.geojson'],
    },
    {
      id: 'L-2026-103',
      code: 'NCJY-202611-003',
      title: '长清区万德街道马套村茶旅康养闲置农房院落20年协议盘活项目',
      parcel_id: 'P-2026-003',
      category: '宅基地使用权',
      trade_mode: 'agreement',
      region_code: '370113',
      region_name: '长清区',
      seller_id: 'u_farmer_1',
      seller_name: '王建国户',
      area_mu: 0.48,
      lease_years: 20,
      start_price: 360000,
      current_price: 360000,
      reserve_price: 380000,
      bid_step: 5000,
      deposit_amount: 36000,
      deposit_deadline: iso(48),
      auction_end_time: iso(72),
      status: 'enrolling',
      winner_id: null,
      winner_name: null,
      attachments: ['家庭全体共有人同意流转声明.pdf', '民宿改造风貌管控承诺书.pdf'],
    },
    {
      id: 'L-2026-104',
      code: 'NCJY-202611-004',
      title: '济阳区崔寨街道28.5亩农产品冷链仓储集体经营性建设用地预挂牌招商',
      parcel_id: 'P-2026-005',
      category: '集体经营性资产',
      trade_mode: 'pre_listing',
      region_code: '370115',
      region_name: '济阳区',
      seller_id: 'u_farmer_1',
      seller_name: '崔寨集体资产运营中心',
      area_mu: 28.5,
      lease_years: 40,
      start_price: 5200000,
      current_price: 5200000,
      reserve_price: 5600000,
      bid_step: 50000,
      deposit_amount: 500000,
      deposit_deadline: iso(168),
      auction_end_time: iso(240),
      status: 'pre_public',
      winner_id: null,
      winner_name: null,
      attachments: ['济自然资规条件函2026-19号.pdf', '集体建设用地入市收益分配方案.pdf'],
    },
    {
      id: 'L-2026-105',
      code: 'NCJY-202609-088',
      title: '莱芜区雪野街道上游村145亩生态库湾智慧渔业养殖权竞拍（已成交鉴证）',
      parcel_id: 'P-2026-004',
      category: '水面养殖权',
      trade_mode: 'auction',
      region_code: '370116',
      region_name: '莱芜区',
      seller_id: 'u_farmer_1',
      seller_name: '上游村股份经济合作社',
      area_mu: 145.0,
      lease_years: 10,
      start_price: 1120000,
      current_price: 1328000,
      reserve_price: 1300000,
      bid_step: 10000,
      deposit_amount: 120000,
      deposit_deadline: iso(-400),
      auction_end_time: iso(-360),
      status: 'deal_closed',
      winner_id: 'u_buyer_1',
      winner_name: '绿源现代农业合作社（竞买人）',
      attachments: ['成交确认书.pdf', '尾水生态保护责任状.pdf'],
    },
  ];

  const insListing = db.prepare(`
    INSERT INTO listings (
      id, code, title, parcel_id, category, trade_mode, region_code, region_name,
      seller_id, seller_name, area_mu, lease_years, start_price, current_price,
      reserve_price, bid_step, deposit_amount, deposit_deadline, auction_end_time,
      status, winner_id, winner_name, attachments_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const l of listings) {
    insListing.run(
      l.id,
      l.code,
      l.title,
      l.parcel_id,
      l.category,
      l.trade_mode,
      l.region_code,
      l.region_name,
      l.seller_id,
      l.seller_name,
      l.area_mu,
      l.lease_years,
      l.start_price,
      l.current_price,
      l.reserve_price,
      l.bid_step,
      l.deposit_amount,
      l.deposit_deadline,
      l.auction_end_time,
      l.status,
      l.winner_id,
      l.winner_name,
      JSON.stringify(l.attachments),
      iso(-120)
    );
  }

  // 4. 报名与保证金记录 (含1笔未缴保证金临近截止红框预警演示!)
  const insEnroll = db.prepare(`
    INSERT INTO enrollments (
      id, listing_id, user_id, user_name, audit_status, deposit_status,
      deposit_amount, voucher_no, paid_at, materials_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insEnroll.run(
    'ENR-001',
    'L-2026-101',
    'u_buyer_1',
    '绿源现代农业合作社（竞买人）',
    'approved',
    'frozen',
    180000,
    'PAY-20261117-88291',
    iso(-12),
    JSON.stringify(['id_card', 'land_cert', 'collective_consent', 'agri_usage_commit']),
    iso(-18)
  );
  insEnroll.run(
    'ENR-002',
    'L-2026-102',
    'u_buyer_1',
    '绿源现代农业合作社（竞买人）',
    'approved',
    'frozen',
    240000,
    'PAY-20261117-88305',
    iso(-10),
    JSON.stringify(['id_card', 'forest_cert', 'asset_appraisal', 'villager_vote']),
    iso(-15)
  );
  // 临近截止未缴保证金预警示例 (第33项: 地图红框提醒未缴纳保证金的临近项目)
  insEnroll.run(
    'ENR-003',
    'L-2026-101',
    'u_farmer_1',
    '王建国（农户/出让方）',
    'approved',
    'unpaid',
    180000,
    '',
    null,
    JSON.stringify(['id_card']),
    iso(-6)
  );
  insEnroll.run(
    'ENR-004',
    'L-2026-105',
    'u_buyer_1',
    '绿源现代农业合作社（竞买人）',
    'approved',
    'converted',
    120000,
    'PAY-20260910-10029',
    iso(-420),
    JSON.stringify(['id_card', 'water_cert']),
    iso(-430)
  );

  // 5. 初始竞价出价流水
  const insBid = db.prepare(
    'INSERT INTO bids (id, listing_id, user_id, user_name, amount, extended_seconds, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  insBid.run('BID-01', 'L-2026-101', 'u_buyer_1', '绿源现代农业合作社（竞买人）', 1750000, 0, iso(-5));
  insBid.run('BID-02', 'L-2026-101', 'u_buyer_1', '鲁丰现代种业家庭农场', 1780000, 0, iso(-3));
  insBid.run('BID-03', 'L-2026-101', 'u_buyer_1', '绿源现代农业合作社（竞买人）', 1810000, 0, iso(-1));
  insBid.run('BID-04', 'L-2026-102', 'u_buyer_1', '泰山林下经济开发公司', 2440000, 0, iso(-2));
  insBid.run('BID-05', 'L-2026-102', 'u_buyer_1', '绿源现代农业合作社（竞买人）', 2480000, 180, iso(-0.3));

  // 6. 已成交项目的标准合同与电子交易鉴证书 (L-2026-105)
  const p4 = db.prepare('SELECT * FROM parcels WHERE id = ?').get('P-2026-004') as any;
  const coords4 = summarizeCoords(p4.geojson);
  const contractHtml = generateSmartContractHtml({
    scenarioCode: 'aquaculture_water',
    contractNo: 'HT-202609-088',
    title: '莱芜区雪野街道上游村145亩生态库湾智慧渔业养殖权交易',
    transferor: '上游村股份经济合作社',
    transferee: '绿源现代农业合作社（竞买人）',
    certNo: p4.cert_no,
    regionName: '莱芜区·雪野街道',
    areaInfo: '145.0 亩（10年流转期）',
    coordsSummary: coords4,
    amount: 1328000,
    leaseYears: 10,
    sealCode: 'SEAL_EXCHANGE',
  });
  db.prepare(`
    INSERT INTO contracts (
      id, contract_no, listing_id, parcel_id, seller_id, seller_name, buyer_id, buyer_name,
      amount, content_html, sign_status, seal_channel, signature_hash, payment_status,
      payment_voucher, settled_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'CT-2026-001',
    'HT-202609-088',
    'L-2026-105',
    'P-2026-004',
    'u_farmer_1',
    '上游村股份经济合作社',
    'u_buyer_1',
    '绿源现代农业合作社（竞买人）',
    1328000,
    contractHtml,
    'sealed',
    '政务签章系统①：市农村产权交易中心电子鉴证专用章',
    '9F82A61BC004D927E115A308',
    'settled',
    'BANK-SETTLE-20260916-7712',
    iso(-340),
    iso(-355)
  );

  const issuedAt = iso(-336);
  const verifyHash = crypto
    .createHash('sha256')
    .update(`JZ-2026-00088|上游村股份经济合作社|绿源现代农业合作社（竞买人）|1328000|${coords4}|${issuedAt}`)
    .digest('hex')
    .toUpperCase();
  db.prepare(`
    INSERT INTO certificates (
      id, cert_no, source_type, source_id, parcel_id, title, transferor, transferee,
      amount, area_info, region_name, coords_summary, geojson, verify_hash, qr_payload,
      delivery_mode, status, issued_at, expires_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'CERT-2026-001',
    '鲁农交鉴字(2026)第00088号',
    'property_trade',
    'L-2026-105',
    'P-2026-004',
    '莱芜区雪野街道上游村145亩生态库湾智慧渔业养殖权交易鉴证',
    '上游村股份经济合作社',
    '绿源现代农业合作社（竞买人）',
    1328000,
    '145.0 亩（流转期限 10 年）',
    '莱芜区·雪野街道上游村',
    coords4,
    p4.geojson,
    verifyHash,
    JSON.stringify({ certNo: '鲁农交鉴字(2026)第00088号', hash: verifyHash.slice(0, 16) }),
    'electronic',
    'valid',
    issuedAt,
    iso(8760 * 10)
  );

  // 7. 回建房交易鉴证三级审核全链路样板案件 (第45-61项: 覆盖村初审、容缺区复审、超时督办市终审、公示及异议调解)
  const insReloc = db.prepare(`
    INSERT INTO relocation_cases (
      id, case_no, applicant_id, applicant_name, buyer_name, submit_channel,
      region_code, region_name, village_name, house_address, area_sqm, deal_amount,
      parcel_geojson, center_lng, center_lat, materials_json, missing_optional_json,
      is_tolerance, tolerance_deadline, sla_deadline, sla_warned, current_stage,
      natural_res_check, quality_report_check, gis_conflict_detail, publicity_end_at,
      village_board_pushed, cert_id, logs_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // 案件1: 微信小程序提交 -> 村级初审待办 (含容缺受理)
  insReloc.run(
    'RC-2026-001',
    'HJF-202611-001',
    'u_farmer_1',
    '王建国',
    '刘志强（本村集体成员）',
    'miniprogram',
    '370112',
    '历城区',
    '彩石街道东泉村',
    '唐冶东泉安置区锦绣苑3号楼1-802室',
    126.5,
    980000,
    rectPoly(117.218, 36.685, 0.0021, 0.0016),
    117.21905,
    36.6858,
    JSON.stringify(['id_card', 'relocation_agreement', 'planning_permit']),
    JSON.stringify(['quality_report']),
    1,
    iso(96),
    iso(280),
    0,
    'village_review',
    'pending',
    'pending',
    'GIS空间检测通过：无重叠权属',
    '',
    0,
    '',
    JSON.stringify([
      { time: iso(-8), stage: '小程序提交', actor: '王建国', note: '通过微信小程序提交回建房转让鉴证申请（触发第56项容缺受理：待补工程质量检测报告）' },
    ]),
    iso(-8)
  );

  // 案件2: 超过15个工作日的限时督办预警案件 -> 市级终审待办
  insReloc.run(
    'RC-2026-002',
    'HJF-202610-019',
    'u_farmer_1',
    '孙玉兰',
    '张树森（本区集体成员）',
    'web',
    '370112',
    '历城区',
    '港沟街道芦南村',
    '港沟安置新居6号楼2-1101室',
    138.0,
    1120000,
    rectPoly(117.192, 36.612, 0.0022, 0.0017),
    117.1931,
    36.61285,
    JSON.stringify(['id_card', 'relocation_agreement', 'planning_permit', 'quality_report', 'trade_contract_draft']),
    JSON.stringify([]),
    0,
    '',
    iso(-12), // 已超15个工作日触发限时督办预警(第55项)!
    1,
    'city_review',
    'passed',
    'passed',
    'GIS空间检测通过：宗地界址闭合无冲突',
    '',
    0,
    '',
    JSON.stringify([
      { time: iso(-420), stage: '网站提交', actor: '孙玉兰', note: '上传扫描件自动归档' },
      { time: iso(-360), stage: '村级初审', actor: '芦南村委会', note: '核验申请人及安置房分配指标真实，同意上报区级复审' },
      { time: iso(-240), stage: '区级复审', actor: '赵明远（历城区农经复审员）', note: '集体经济组织成员资格合法，提交市级终审' },
      { time: iso(-12), stage: '限时督办预警', actor: '系统督办引擎', note: '全流程已满15个工作日未办结，自动触发红色督办单推送市级责任人！' },
    ]),
    iso(-420)
  );

  // 案件3: 公示期 + 村委会电子公告栏同步推送 + 异议调解演示
  insReloc.run(
    'RC-2026-003',
    'HJF-202611-008',
    'u_farmer_1',
    '马长青',
    '周海涛（本村集体成员）',
    'web',
    '370114',
    '章丘区',
    '双山街道三涧溪村',
    '双山幸福家园9号楼1-502室',
    118.0,
    890000,
    rectPoly(117.522, 36.712, 0.002, 0.0015),
    117.523,
    36.71275,
    JSON.stringify(['id_card', 'relocation_agreement', 'planning_permit', 'quality_report', 'trade_contract_draft']),
    JSON.stringify([]),
    0,
    '',
    iso(120),
    0,
    'publicity',
    'passed',
    'passed',
    'GIS空间检测通过：无重叠权属',
    iso(72),
    1,
    '',
    JSON.stringify([
      { time: iso(-120), stage: '村级初审→区级复审→市级终审', actor: '三级联审专班', note: '自然资源局规划接口核验通过，第三方质检报告核验合格，进入7日官网及村委电子屏双公示' },
    ]),
    iso(-130)
  );

  db.prepare(`
    INSERT INTO disputes (
      id, case_id, case_no, complainant_name, complainant_phone, reason,
      level, status, mediation_note, arbitration_dock_no, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'DSP-2026-01',
    'RC-2026-003',
    'HJF-202611-008',
    '马长林（家庭共有人）',
    '137****9012',
    '主张该套回建房含老人拆迁安置折算面积20㎡，对转让款家庭内部分配比例提出异议',
    'town_mediation',
    'open',
    '双山街道产权调解委员会已受理，定于本周五组织线上视频调解；若调解不成可一键转交区农村土地产权仲裁庭',
    '',
    iso(-20)
  );

  // 8. 供需意向与金融抵押他项权证 (第24/26/27/28项)
  db.prepare(`
    INSERT INTO supply_demands (id, type, title, category, region_name, area_mu, budget_price, contact_name, contact_phone, lng, lat, geojson, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'SD-001',
    'demand',
    '求租历城/章丘连片200亩以上高标准水浇地用于有机鲜食玉米种植',
    '农村土地经营权',
    '历城区',
    200,
    1800000,
    '鲁丰现代种业张经理',
    '136****3388',
    117.265,
    36.652,
    rectPoly(117.264, 36.651, 0.003, 0.0022),
    iso(-48)
  );
  db.prepare(`
    INSERT INTO supply_demands (id, type, title, category, region_name, area_mu, budget_price, contact_name, contact_phone, lng, lat, geojson, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'SD-002',
    'supply',
    '长清区五峰山街道85亩盛果期大樱桃果园经营权预寻合作方',
    '林权',
    '长清区',
    85,
    680000,
    '五峰山林果合作社',
    '158****1299',
    116.885,
    36.445,
    rectPoly(116.884, 36.444, 0.0035, 0.0026),
    iso(-24)
  );

  db.prepare(`
    INSERT INTO finance_loans (
      id, loan_no, parcel_id, applicant_id, applicant_name, bank_name,
      assessed_value, loan_amount, term_months, encumbrance_cert_no, status, repayment_plan_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'LN-2026-01',
    'DYD-202609-0031',
    'P-2026-004',
    'u_buyer_1',
    '绿源现代农业合作社（竞买人）',
    '山东农商银行·莱芜绿色三农支行',
    1320000,
    800000,
    36,
    '鲁(2026)农交他项权证第00051号',
    'pledging',
    JSON.stringify([
      { period: '第1期 (2026-12)', principal: 65000, interest: 7600, status: '待还' },
      { period: '第2期 (2027-03)', principal: 65000, interest: 7100, status: '待还' },
      { period: '第3期 (2027-06)', principal: 65000, interest: 6600, status: '待还' },
    ]),
    iso(-320)
  );

  // 9. 政策法规库、操作指引与附近交易中心网点 (第1/7/17/18项)
  const insArt = db.prepare(
    'INSERT INTO articles (id, type, title, category, summary, content, published_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const articles = [
    ['ART-01', 'policy', '《农村土地经营权流转交易市场运行规范（试行）》解读', '土地流转法规', '明确农村集体产权“应进必进”阳光交易标准、保证金监管与电子鉴证效力。', '全文规范了挂牌申请、权属GIS核验、公告期不少于7个工作日、电子竞价延时规则及交易鉴证书作为抵押融资法定凭证的实施细则。', '2026-10-12'],
    ['ART-02', 'policy', '《全市安置回建房交易流转“村初审-区复审-市终审”联审办法》', '回建房政策', '确立回建房集体内部流转资格审查、自然资源规划核验、容缺受理与15工作日限时办结机制。', '申请人可通过微信小程序或门户提交材料；非关键附件支持容缺先行受理；公示期满无异议自动签发防伪电子交易鉴证书。', '2026-10-28'],
    ['ART-03', 'guide', '竞拍、协议成交与预挂牌全流程标准化操作指南', '业务指引', '五步完成实名认证→地图选地报名→缴纳保证金→参与限时竞价→网签合同下载电子鉴证书。', '1. 门户或GIS地图点击意向地块；2. 智能材料管家核验必交材料；3. 缴纳保证金激活出价牌号；4. 竞拍大厅实时出价（最后3分钟出价自动顺延3分钟）；5. 线上盖章结算并领取带二维码的《交易鉴证书》。', '2026-11-01'],
    ['ART-04', 'notice', '关于2026年第四季度农村集体林权及库湾水面集中公开竞价专场的公告', '交易公告', '本批次共推出历城、章丘、长清、莱芜优质集体农林产权项目16宗，全面启用GIS三维看地服务。', '意向受让人可在线查看宗地3D地形模型与CGCS2000界址点，并在规定截止时间前完成保证金缴存。', '2026-11-15'],
  ];
  for (const a of articles) insArt.run(...a);

  const insCenter = db.prepare(
    'INSERT INTO service_centers (id, name, level, region_name, address, phone, lng, lat, work_hours) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const centers = [
    ['SC-01', '市农村综合产权交易中心（总部大厅）', '市级中心', '历下区', '龙奥北路政务服务中心三楼产权交易专区', '0531-66608800', 117.1215, 36.6518, '周一至周五 08:30-17:30（自助打证机24h开放）'],
    ['SC-02', '历城区农村产权交易分中心', '区级分中心', '历城区', '唐冶中路历城政务大厅二楼农经窗口', '0531-88023911', 117.224, 36.681, '周一至周五 09:00-17:00'],
    ['SC-03', '章丘区农村产权与林权交易服务站', '区级分中心', '章丘区', '双山街道政富路为民服务大厅一楼', '0531-83215560', 117.531, 36.698, '周一至周五 08:30-17:00'],
    ['SC-04', '长清区万德街道农村产权基层工作站', '镇街服务站', '长清区', '万德街道便民服务中心3号窗口', '0531-87462108', 116.931, 36.389, '周一至周五 08:30-17:00'],
  ];
  for (const c of centers) insCenter.run(...c);

  // 10. 初始实时通知消息 (第6项)
  const insNotif = db.prepare(
    'INSERT INTO notifications (id, user_id, category, title, content, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  insNotif.run('N-01', 'u_buyer_1', 'audit', '竞拍报名资格审核通过', '您报名的【NCJY-202611-002 章丘380亩生态板栗林】资格已通过，保证金24万元已冻结激活竞买号牌。', 0, iso(-9));
  insNotif.run('N-02', 'u_farmer_1', 'deposit', '保证金临近截止预警', '您关注的【NCJY-202611-001】距离保证金缴纳截止不足2小时，请及时上传打款凭证。', 0, iso(-1));
  insNotif.run('N-03', 'u_city_admin', 'sla', '【15工作日限时督办预警】HJF-202610-019', '港沟街道芦南村孙玉兰回建房鉴证案已超15个工作日未办结，请市级终审岗立即处置！', 0, iso(-0.5));
}
