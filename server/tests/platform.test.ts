import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { buildServer } from '../src/index.js';

async function reqJson(baseUrl: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

test('public projects and notices are filtered, paged and read-only', async () => {
  const { server, db, wss } = buildServer(':memory:');
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const expiresAt = '2020-01-01T00:00:00.000Z';
    db.prepare('UPDATE listings SET auction_end_time = ? WHERE id = ?').run(expiresAt, 'L-2026-102');
    db.prepare("UPDATE listings SET status = 'pending_audit' WHERE id = ?").run('L-2026-104');
    db.prepare("UPDATE listings SET status = 'rejected' WHERE id = ?").run('L-2026-103');

    const firstResponse = await fetch(`${baseUrl}/api/public/projects?page=invalid`);
    assert.equal(firstResponse.status, 200);
    const first = await firstResponse.json();
    assert.deepEqual(Object.keys(first).sort(), ['page', 'pageSize', 'projects', 'total']);
    assert.equal(first.page, 1);
    assert.equal(first.pageSize, 12);
    assert.equal(first.total, 3);
    assert.equal(first.projects.length, 3);
    const expectedFields = [
      'id', 'code', 'title', 'category', 'region_name', 'village_name', 'area_mu', 'lease_years',
      'trade_mode', 'status', 'start_price', 'current_price', 'deposit_amount', 'deposit_deadline',
      'auction_end_time', 'created_at',
    ].sort();
    assert.deepEqual(Object.keys(first.projects[0]).sort(), expectedFields);

    const filters = new URLSearchParams({
      keyword: 'NCJY-202609-088',
      category: '水面养殖权',
      region: '莱芜区',
      status: 'deal_closed',
    });
    const results = await reqJson(baseUrl, 'GET', `/api/public/projects?${filters}`);
    assert.equal(results.status, 200);
    assert.equal(results.data.total, 1);
    assert.equal(results.data.projects[0].id, 'L-2026-105');
    filters.set('page', '2');
    const next = await reqJson(baseUrl, 'GET', `/api/public/projects?${filters}`);
    assert.equal(next.status, 200);
    assert.equal(next.data.total, 1);
    assert.deepEqual(next.data.projects, []);

    const detail = await reqJson(baseUrl, 'GET', '/api/public/projects/L-2026-102');
    assert.equal(detail.status, 200);
    assert.deepEqual(Object.keys(detail.data.project).sort(), expectedFields);
    assert.equal(detail.data.project.auction_end_time, expiresAt);
    assert.equal(db.prepare('SELECT auction_end_time FROM listings WHERE id = ?').get('L-2026-102')?.auction_end_time, expiresAt);
    for (const id of ['L-2026-103', 'L-2026-104', 'unavailable']) {
      assert.equal((await reqJson(baseUrl, 'GET', `/api/public/projects/${id}`)).status, 404);
    }

    const notices = await reqJson(baseUrl, 'GET', '/api/public/notices');
    assert.equal(notices.status, 200);
    assert.deepEqual(notices.data.notices.map((notice: { id: string }) => notice.id), ['ART-04']);
    const noticeFields = ['id', 'type', 'title', 'category', 'summary', 'published_at'];
    assert.deepEqual(Object.keys(notices.data.notices[0]).sort(), noticeFields.sort());

    const notice = await reqJson(baseUrl, 'GET', '/api/public/notices/ART-04');
    assert.equal(notice.status, 200);
    assert.deepEqual(Object.keys(notice.data.notice).sort(), [...noticeFields, 'content'].sort());
    assert.ok(notice.data.notice.content.length > 0);
    assert.equal((await reqJson(baseUrl, 'GET', '/api/public/notices/ART-03')).status, 404);
    assert.equal((await reqJson(baseUrl, 'GET', '/api/public/notices/unavailable')).status, 404);
  } finally {
    wss.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  }
});

test('Rural Property & Relocation Exchange Platform E2E Workflow', async () => {
  const { server, db, wss } = buildServer(':memory:');
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. 门户与统计总览
    const overview = await reqJson(baseUrl, 'GET', '/api/portal/overview');
    assert.equal(overview.status, 200);
    assert.ok(overview.data.listings.length >= 5);
    assert.ok(overview.data.analytics.categoryRanking.length >= 3);

    // 2. GIS 权属边界冲突检测: 与东泉村01号宗地重叠应被精准拦截报警 (第61项)
    const overlapGeo = {
      type: 'Polygon',
      coordinates: [
        [
          [117.247, 36.643],
          [117.251, 36.643],
          [117.251, 36.646],
          [117.247, 36.646],
          [117.247, 36.643],
        ],
      ],
    };
    const conflictRes = await reqJson(baseUrl, 'POST', '/api/gis/check-conflict', { geojson: overlapGeo });
    assert.equal(conflictRes.status, 200);
    assert.equal(conflictRes.data.hasConflict, true);
    assert.ok(conflictRes.data.conflicts[0].overlapSqm > 100);

    // 3. 实时电子竞拍与最后3分钟自动顺延引擎 (第12/21/65项)
    const bidRes = await reqJson(baseUrl, 'POST', '/api/listings/L-2026-102/bid', {
      userId: 'u_buyer_1',
      userName: '绿源现代农业合作社（竞买人）',
      amount: 2520000,
    });
    assert.equal(bidRes.status, 201);
    assert.equal(bidRes.data.currentPrice, 2520000);
    assert.equal(bidRes.data.bid.extendedSeconds, 180);

    // 4. 确认成交 -> 生成GIS坐标合同 -> 加盖政务电子签章并签发防伪《电子交易鉴证书》 (第32/34/53/70项)
    const closeRes = await reqJson(baseUrl, 'POST', '/api/listings/L-2026-102/close-deal', {
      buyerId: 'u_buyer_1',
      dealPrice: 2520000,
    });
    assert.equal(closeRes.status, 200);
    assert.ok(closeRes.data.contractId);

    const sealRes = await reqJson(baseUrl, 'POST', `/api/contracts/${closeRes.data.contractId}/seal-and-settle`, {
      sealCode: 'SEAL_EXCHANGE',
      paymentVoucher: 'BANK-20261118-9901',
    });
    assert.equal(sealRes.status, 200);
    assert.ok(sealRes.data.certNo);

    const verifyRes = await reqJson(baseUrl, 'GET', `/api/certificates/verify/${encodeURIComponent(sealRes.data.certNo)}`);
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.verified, true);

    // 5. 回建房小程序容缺受理 -> 补正 -> 村初审 -> 区复审 -> 市终审 -> 公示 -> 签发鉴证书 (第45-60项)
    const relocCreate = await reqJson(baseUrl, 'POST', '/api/relocation/cases', {
      applicantId: 'u_farmer_1',
      applicantName: '赵有才',
      buyerName: '赵大鹏（本村集体成员）',
      submitChannel: 'miniprogram',
      regionName: '历城区',
      villageName: '彩石街道西泉村',
      houseAddress: '安置苑5号楼1-302室',
      areaSqm: 125,
      dealAmount: 950000,
      materials: ['id_card', 'relocation_agreement', 'planning_permit'], // 缺非核心项 quality_report
      allowTolerance: true,
    });
    assert.equal(relocCreate.status, 201);
    assert.equal(relocCreate.data.isTolerance, 1);
    const rcId = relocCreate.data.id;

    await reqJson(baseUrl, 'POST', `/api/relocation/cases/${rcId}/advance`, { action: 'approve', actorName: '村委初审员' });
    await reqJson(baseUrl, 'POST', `/api/relocation/cases/${rcId}/advance`, { action: 'approve', actorName: '区级复审员' });
    const cityAdv = await reqJson(baseUrl, 'POST', `/api/relocation/cases/${rcId}/advance`, { action: 'approve', actorName: '市级终审员' });
    assert.equal(cityAdv.data.nextStage, 'publicity');

    // 未补正容缺材料前签发应被拦截
    const prematureCert = await reqJson(baseUrl, 'POST', `/api/relocation/cases/${rcId}/advance`, { action: 'approve' });
    assert.equal(prematureCert.status, 400);

    // 补正后成功签发《回建房交易鉴证书》
    await reqJson(baseUrl, 'POST', `/api/relocation/cases/${rcId}/supplement`);
    const finalCert = await reqJson(baseUrl, 'POST', `/api/relocation/cases/${rcId}/advance`, {
      action: 'approve',
      deliveryMode: 'self_print',
    });
    assert.equal(finalCert.status, 200);
    assert.equal(finalCert.data.nextStage, 'certificated');
    assert.ok(finalCert.data.certNo);

    // 6. 智能材料管家12类场景核验 (第69-70项)
    const aiCheck = await reqJson(baseUrl, 'POST', '/api/ai-butler/check-materials', {
      scenarioCode: 'forest_right',
      submittedKeys: ['id_card', 'forest_cert'],
    });
    assert.equal(aiCheck.status, 200);
    assert.equal(aiCheck.data.verdict, 'reject');
    assert.ok(aiCheck.data.missingCritical.length >= 2);

    // 7. Sub2API 稳定不降智分组状态与管理后台报名台账接口核验
    const sub2Status = await reqJson(baseUrl, 'GET', '/api/sub2api/status');
    assert.equal(sub2Status.status, 200);
    assert.equal(sub2Status.data.activeGroupName, 'ChatGPT-Pro 【稳定不降智通道】');
    assert.ok(Array.isArray(sub2Status.data.groups) && sub2Status.data.groups.length === 2);

    const adminEnr = await reqJson(baseUrl, 'GET', '/api/admin/enrollments');
    assert.equal(adminEnr.status, 200);
    assert.ok(adminEnr.data.enrollments.length >= 3);

    // 8. 补齐项全量验收: 审批流规则开关、预挂牌转正、电子他项权证、多维流水、时空档案坐标检索、智能预警与年检代办、EMS送达
    const wfList = await reqJson(baseUrl, 'GET', '/api/workflow-rules');
    assert.equal(wfList.status, 200);
    assert.ok(wfList.data.rules.length >= 4);
    const wfToggle = await reqJson(baseUrl, 'POST', '/api/workflow-rules/WF-01/toggle');
    assert.equal(wfToggle.status, 200);

    const preApprove = await reqJson(baseUrl, 'POST', '/api/listings/L-2026-104/approve-prelisting', { targetMode: 'auction' });
    assert.equal(preApprove.status, 200);
    assert.equal(preApprove.data.status, 'bidding');

    const encCert = await reqJson(baseUrl, 'GET', '/api/finance/loans/LN-2026-01/certificate');
    assert.equal(encCert.status, 200);
    assert.ok(encCert.data.certificate.qrDataUrl);

    const ledgerRes = await reqJson(baseUrl, 'GET', '/api/ledger/transactions?region=%E5%8E%86%E5%9F%8E%E5%8C%BA');
    assert.equal(ledgerRes.status, 200);
    assert.ok(ledgerRes.data.transactions.length >= 1);

    const arcRes = await reqJson(baseUrl, 'GET', '/api/archives/search?lng=117.24&lat=36.65');
    assert.equal(arcRes.status, 200);
    assert.ok(arcRes.data.archives.length >= 1);

    const alertRes = await reqJson(baseUrl, 'GET', '/api/alerts/center');
    assert.equal(alertRes.status, 200);
    assert.ok(alertRes.data.contractExpiryAlerts.length >= 1);

    const inspRes = await reqJson(baseUrl, 'POST', '/api/alerts/annual-inspect', { parcelId: 'P-2026-001' });
    assert.equal(inspRes.status, 201);

    const mailRes = await reqJson(baseUrl, 'POST', `/api/certificates/${encodeURIComponent(sealRes.data.certNo)}/delivery`, {
      deliveryMode: 'mail',
      mailAddress: '历城区政务大厅',
    });
    assert.equal(mailRes.status, 200);
    assert.ok(mailRes.data.trackingNo.startsWith('EMS'));
  } finally {
    wss.close();
    await new Promise<void>((resolve) => (server as http.Server).close(() => resolve()));
    db.close();
  }
});

test('unsupported trade modes cannot be published or included in public statistics', async () => {
  const { server, db, wss } = buildServer(':memory:');
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;
  const countListings = () => db.prepare('SELECT COUNT(*) AS total FROM listings').get()?.total;

  try {
    const before = countListings();
    for (const tradeMode of ['unsupported-mode', '', null, 1]) {
      const result = await reqJson(baseUrl, 'POST', '/api/listings', {
        parcelId: 'P-2026-001', title: '交易方式校验测试', tradeMode,
      });
      assert.equal(result.status, 400);
    }
    assert.equal(countListings(), before);

    const created = await reqJson(baseUrl, 'POST', '/api/listings', {
      parcelId: 'P-2026-001', title: '默认交易方式测试',
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.status, 'bidding');

    db.prepare('UPDATE listings SET trade_mode = ? WHERE id IN (?, ?)').run(
      'unsupported-mode', 'L-2026-102', 'L-2026-103',
    );
    const overview = (await reqJson(baseUrl, 'GET', '/api/portal/overview')).data;
    assert.equal(overview.listings.length, 4);
    assert.deepEqual(overview.analytics.modeStats.map((row: {mode: string}) => row.mode).sort(), ['auction', 'pre_listing']);
    assert.equal(overview.analytics.regionStats.reduce((count: number, row: {projectCount: number}) => count + row.projectCount, 0), 4);
    assert.equal(overview.analytics.categoryRanking.reduce((count: number, row: {dealCount: number}) => count + row.dealCount, 0), 4);

    const publicList = (await reqJson(baseUrl, 'GET', '/api/public/projects')).data;
    assert.equal(publicList.total, 4);
    assert.equal((await reqJson(baseUrl, 'GET', '/api/public/projects/L-2026-102')).status, 404);
    const newProject = await reqJson(baseUrl, 'GET', `/api/public/projects/${created.data.id}`);
    assert.equal(newProject.data.project.trade_mode, 'auction');
    assert.equal(db.prepare('SELECT trade_mode FROM listings WHERE id = ?').get('L-2026-102')?.trade_mode, 'unsupported-mode');
  } finally {
    wss.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  }
});
