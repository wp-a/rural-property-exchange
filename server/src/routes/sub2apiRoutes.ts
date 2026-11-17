import { Router, Request, Response } from 'express';
import { DatabaseSync } from 'node:sqlite';
import {
  fetchAvailableSub2ApiModels,
  getPublicSub2ApiStatus,
  invokeSub2ApiNonDegraded,
  saveSub2ApiConfig,
  streamSub2ApiNonDegraded,
} from '../services/sub2apiClient.js';
import { TWELVE_SCENARIOS } from '../services/aiButler.js';

export function createSub2ApiRouter(db: DatabaseSync): Router {
  const router = Router();

  // 1. 查询 Sub2API 稳定不降智通道实时状态与可用模型
  router.get('/sub2api/status', async (_req: Request, res: Response) => {
    const status = getPublicSub2ApiStatus();
    const models = await fetchAvailableSub2ApiModels();
    res.json({ ...status, availableModels: models });
  });

  // 2. 更新通道分组、主备密钥、模型与推理档位 (防降智配置)
  router.post('/sub2api/config', async (req: Request, res: Response) => {
    const body = req.body || {};
    saveSub2ApiConfig({
      baseUrl: body.baseUrl,
      activeGroup: body.activeGroup,
      primaryApiKey: body.primaryApiKey,
      enterpriseBackupKey: body.enterpriseBackupKey,
      model: body.model,
      wireProtocol: body.wireProtocol,
      reasoningEffort: body.reasoningEffort,
      maxOutputTokens: body.maxOutputTokens ? Number(body.maxOutputTokens) : undefined,
    });
    const status = getPublicSub2ApiStatus();
    const models = await fetchAvailableSub2ApiModels();
    res.json({ ok: true, ...status, availableModels: models });
  });

  // 3. 通道连通性与“是否降智”基准核验探针 (对标说明文档第6页对照法)
  router.post('/sub2api/probe', async (_req: Request, res: Response) => {
    try {
      const result = await invokeSub2ApiNonDegraded({
        taskName: '不降智基准巡检探针',
        systemPrompt: '你是农村产权交易数学与法规核验探针。请精确计算并只输出一行简明结论。',
        userPrompt:
          '某村流转水浇地 215.6 亩，流转期 10 年，成交总价 181 万元，保证金为起始价 172 万元的 10.5%。请精确算出：(1) 折合每亩每年租金多少元（保留2位小数）；(2) 保证金多少元。',
        reasoningEffort: 'medium',
        maxOutputTokens: 280,
      });
      res.json({
        ok: true,
        ...result,
        status: getPublicSub2ApiStatus(),
      });
    } catch (err: any) {
      res.status(502).json({
        ok: false,
        error: err.message || '通道探针检测失败',
        status: getPublicSub2ApiStatus(),
      });
    }
  });

  // 4. AI 材料管家深度实质性合规审查 (支持文本摘录 + 证照图片 base64 多模态直审)
  router.post('/ai-butler/deep-review', async (req: Request, res: Response) => {
    try {
      const { scenarioCode, submittedKeys, materialNotes, imageDataUrl, parcelId } = req.body || {};
      const spec = TWELVE_SCENARIOS.find((s) => s.code === scenarioCode) || TWELVE_SCENARIOS[0];
      const parcel = parcelId ? (db.prepare('SELECT * FROM parcels WHERE id = ?').get(String(parcelId)) as any) : null;

      const result = await invokeSub2ApiNonDegraded({
        taskName: `材料实质深审(${spec.name.slice(0, 8)})`,
        systemPrompt: `你是市农村综合产权交易中心首席合规法务官，运行在 Sub2API 稳定不降智通道上。
请严格依据${spec.lawBasis}，对申请人提交的材料清单、补充说明（及如有上传的权属证照图片）进行实质性合规审查。
输出格式要求（使用清晰分点）：
1. 【核心合规判定】：明确给出“准予挂牌/终审”、“符合第56项容缺先行受理（列明限期补正项）”或“不予受理退件”。
2. 【权属与主体风险扫描】：核查是否存在非农化/非粮化、城镇居民违规购买宅基地、未满三分之二村民表决、共有人漏签等实质隐患。
3. 【GIS空间与他项权利核对建议】：结合宗地用途与评估价值给出核查要点。
4. 【标准化补正与窗口办理指引】：给出具体可执行的下一步指引。`,
        userPrompt: `交易场景：${spec.name}
法定必交清单：${spec.requiredDocs.map((d) => `${d.name}(${d.critical ? '核心必交' : '可容缺'})`).join('；')}
当前已勾选提交项 key：${JSON.stringify(submittedKeys || [])}
关联宗地档案：${parcel ? `${parcel.title}（证号:${parcel.cert_no}，面积:${parcel.area_mu}亩，用途:${parcel.land_use}，估值:${parcel.assessed_value}元）` : '未指定'}
申请人补充材料文本/证照摘录：${materialNotes || '常规集体流转申报，请重点审查程序合规性与容缺边界。'}`,
        imageDataUrl: typeof imageDataUrl === 'string' && imageDataUrl.startsWith('data:image/') ? imageDataUrl : undefined,
        reasoningEffort: 'high',
        maxOutputTokens: 1600,
      });

      res.json({ ok: true, ...result });
    } catch (err: any) {
      res.status(502).json({ error: err.message });
    }
  });

  // 5. AI 智能定制合同特约条款生成 (可直接嵌入富文本合同)
  router.post('/ai-butler/draft-clauses', async (req: Request, res: Response) => {
    try {
      const { scenarioCode, parcelId, customDemand, amount, leaseYears } = req.body || {};
      const spec = TWELVE_SCENARIOS.find((s) => s.code === scenarioCode) || TWELVE_SCENARIOS[0];
      const parcel = (db.prepare('SELECT * FROM parcels WHERE id = ?').get(String(parcelId || 'P-2026-001')) as any) || {};

      const result = await invokeSub2ApiNonDegraded({
        taskName: '定制合同法律条款生成',
        systemPrompt: `你是资深农村产权交易合同起草专家。请根据用户提出的个性化交易约定，依据《民法典》《农村土地承包法》起草3至4条严谨、可直接写入正式政务备案合同的“第四条 特别约定与风控责任条款”。
要求：只输出干净的中文法律条款正文（使用“4.1 ...”“4.2 ...”编号），用词严谨规范，明确量化违约金、用途红线、不可抗力及争议管辖（乡镇调解前置+农村土地承包仲裁委员会管辖）。`,
        userPrompt: `交易场景：${spec.name}（法规依据：${spec.lawBasis}）
标的宗地：${parcel.title || '农村产权宗地'}（面积 ${parcel.area_mu || 100} 亩，法定用途：${parcel.land_use || '农业用途'}）
成交总价：¥${Number(amount || 1000000).toLocaleString()} 元，期限：${leaseYears || 10} 年
当事人个性化诉求：${customDemand || '约定分期付款节点、严禁改变农林用途、到期地上附着物处置归属以及自然灾害减免机制'}`,
        reasoningEffort: 'medium',
        maxOutputTokens: 1200,
      });

      res.json({ ok: true, ...result });
    } catch (err: any) {
      res.status(502).json({ error: err.message });
    }
  });

  // 6. 实时竞拍大厅 —— Sub2API 动态博弈精算与止价参谋 (第65项深度智能化)
  router.post('/listings/:id/ai-advisor', async (req: Request, res: Response) => {
    try {
      const listing = db
        .prepare(
          `SELECT l.*, p.cert_no, p.land_use, p.assessed_value, p.village_name
           FROM listings l JOIN parcels p ON p.id = l.parcel_id WHERE l.id = ?`
        )
        .get(String(req.params.id)) as any;
      if (!listing) {
        res.status(404).json({ error: '标的不存在' });
        return;
      }
      const bids = db.prepare('SELECT user_name, amount, extended_seconds, created_at FROM bids WHERE listing_id = ? ORDER BY amount DESC LIMIT 8').all(listing.id);
      const unitPerMuYear = (Number(listing.current_price) / Math.max(0.1, Number(listing.area_mu)) / Math.max(1, Number(listing.lease_years))).toFixed(2);

      const result = await invokeSub2ApiNonDegraded({
        taskName: `竞价博弈精算(${listing.code})`,
        systemPrompt: `你是农村产权电子竞价首席精算与博弈顾问（Sub2API 稳定不降智通道驱动）。
请结合标的亩均年租金折算、资产评估值、加价阶梯与近期出价节奏，为竞买人出具精炼、有数据支撑的《实时竞价博弈与理性止价研判建议》（控制在350字以内，分【折算成本精算】【当前博弈态势】【建议心理止价线与出价策略】三段）。`,
        userPrompt: `标的：${listing.title}（${listing.category}，用途：${listing.land_use}）
面积：${listing.area_mu} 亩，流转年限：${listing.lease_years} 年
起拍价：¥${listing.start_price}，当前最高价：¥${listing.current_price}（折合每亩每年约 ¥${unitPerMuYear} 元），加价幅度：¥${listing.bid_step}
评估备案价值/保留参考线：¥${listing.reserve_price || listing.assessed_value}
最近出价流水：${JSON.stringify(bids)}`,
        reasoningEffort: 'medium',
        maxOutputTokens: 900,
      });

      res.json({ ok: true, unitPerMuYear, ...result });
    } catch (err: any) {
      res.status(502).json({ error: err.message });
    }
  });

  // 7. 回建房三级鉴证 —— Sub2API 联审核查意见与乡镇争议调解书一键起草 (第47-49/57项)
  router.post('/relocation/cases/:id/ai-opinion', async (req: Request, res: Response) => {
    try {
      const c = db.prepare('SELECT * FROM relocation_cases WHERE id = ?').get(String(req.params.id)) as any;
      if (!c) {
        res.status(404).json({ error: '案件不存在' });
        return;
      }
      const disputes = db.prepare('SELECT * FROM disputes WHERE case_id = ?').all(c.id);

      const result = await invokeSub2ApiNonDegraded({
        taskName: `回建房联审/调解意见(${c.case_no})`,
        systemPrompt: `你是市回建房三级联审专班与乡镇产权争议调解委员会法律专家。
请根据案件当前所处阶段、容缺状态、15工作日督办状态及关联异议争议，出具一份正式规范的《三级联审合规核查及争议调解处置意见》（约300-450字，条理清晰，可直接复制入卷归档）。`,
        userPrompt: `案件编号：${c.case_no}（提交渠道：${c.submit_channel}）
坐落：${c.region_name}${c.village_name} ${c.house_address}（${c.area_sqm}㎡，成交价 ¥${c.deal_amount}）
出让人：${c.applicant_name} -> 受让人：${c.buyer_name}
当前阶段：${c.current_stage}，容缺状态：${c.is_tolerance ? '容缺待补' + c.missing_optional_json : '齐全'}，是否超15工作日督办预警：${c.sla_warned ? '是(急需督办办结)' : '否'}
GIS冲突检测：${c.gis_conflict_detail}
关联异议记录：${disputes.length ? JSON.stringify(disputes) : '暂无异议'}`,
        reasoningEffort: 'medium',
        maxOutputTokens: 1000,
      });

      res.json({ ok: true, ...result });
    } catch (err: any) {
      res.status(502).json({ error: err.message });
    }
  });

  // 8. 全局悬浮「智农 AI 政务顾问」SSE 实时流式问答 (感知全库实时挂牌/宗地/督办数据)
  router.post('/sub2api/chat-stream', async (req: Request, res: Response) => {
    const { question, history } = req.body || {};
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    const listings = db.prepare('SELECT code, title, category, region_name, area_mu, lease_years, current_price, deposit_amount, status FROM listings').all();
    const relocs = db.prepare('SELECT case_no, village_name, house_address, area_sqm, deal_amount, current_stage, is_tolerance, sla_warned FROM relocation_cases').all();

    const historyStr = Array.isArray(history)
      ? history
          .slice(-6)
          .map((m: any) => `${m.role === 'user' ? '用户' : '顾问'}：${m.content}`)
          .join('\n')
      : '';

    try {
      const meta = await streamSub2ApiNonDegraded(
        {
          taskName: '全局政务AI流式问答',
          systemPrompt: `你是“智农产交 · 农村产权与回建房智慧交易鉴证平台”的官方 AI 政务与交易总顾问（底层由 WPIRONMAN Sub2API 稳定不降智通道驱动）。
你掌握平台当前实时数据库快照：
- 在库挂牌项目：${JSON.stringify(listings)}
- 回建房联审在办案件：${JSON.stringify(relocs)}
请基于真实数据、农村产权流转政策法规及平台五步操作流程，给出专业、精准、结构清晰的回答。`,
          userPrompt: `${historyStr ? `历史对话：\n${historyStr}\n\n` : ''}当前用户提问：${question || '请盘点当前平台上值得重点关注的在拍标的与待督办案件'}`,
          reasoningEffort: 'medium',
          maxOutputTokens: 1500,
        },
        (chunk) => {
          res.write(`data: ${JSON.stringify({ type: 'delta', content: chunk })}\n\n`);
        }
      );
      res.write(`data: ${JSON.stringify({ type: 'meta', ...meta })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    } catch (err: any) {
      res.write(`data: ${JSON.stringify({ type: 'error', error: err.message || 'Sub2API 流式调用异常' })}\n\n`);
      res.end();
    }
  });

  return router;
}
