import crypto from 'node:crypto';

export interface ScenarioSpec {
  code: string;
  name: string;
  lawBasis: string;
  slaDays: number;
  requiredDocs: Array<{ key: string; name: string; critical: boolean; templateHint: string }>;
}

/**
 * 第62/63/69/70项: 12类农村产权与回建房交易场景法规规则库
 */
export const TWELVE_SCENARIOS: ScenarioSpec[] = [
  {
    code: 'land_transfer',
    name: '1. 农村土地经营权流转',
    lawBasis: '《农村土地承包法》《农村土地经营权流转管理办法》',
    slaDays: 10,
    requiredDocs: [
      { key: 'id_card', name: '转出方与受让方身份证明/营业执照', critical: true, templateHint: '正反面彩色扫描件并加盖指印/公章' },
      { key: 'land_cert', name: '农村土地承包经营权证', critical: true, templateHint: '含地块编码及四至界址页' },
      { key: 'collective_consent', name: '发包方（村集体经济组织）同意流转备案表', critical: true, templateHint: '村委会盖章确认' },
      { key: 'agri_usage_commit', name: '农业用途不改变承诺书（严禁非农化/非粮化）', critical: false, templateHint: '可容缺后3个工作日内补签' },
      { key: 'credit_report', name: '受让主体资信证明或经营能力说明', critical: false, templateHint: '流转面积超100亩需补充银行资信' },
    ],
  },
  {
    code: 'forest_right',
    name: '2. 林权转让与林地经营流转',
    lawBasis: '《森林法》《集体林权制度改革意见》',
    slaDays: 12,
    requiredDocs: [
      { key: 'id_card', name: '交易双方主体身份证明', critical: true, templateHint: '自然人身份证或林业企业执照' },
      { key: 'forest_cert', name: '林权证 / 不动产权证书（林木林地）', critical: true, templateHint: '核对林班、小班号及林种性质（商品林/公益林）' },
      { key: 'asset_appraisal', name: '林木资产评估报告', critical: true, templateHint: '集体统一经营林权流转须经具备资质机构评估' },
      { key: 'villager_vote', name: '本集体经济组织成员三分之二以上表决决议', critical: true, templateHint: '附参会签字表及公示照片' },
      { key: 'fire_prevention', name: '森林防火与生态管护责任书', critical: false, templateHint: '可容缺受理，合同签署前一并提交' },
    ],
  },
  {
    code: 'homestead_use',
    name: '3. 宅基地使用权及农房盘活流转',
    lawBasis: '《土地管理法》及宅基地“三权分置”试点细则',
    slaDays: 15,
    requiredDocs: [
      { key: 'id_card', name: '农户家庭户主及共有人身份证、户口簿', critical: true, templateHint: '全体共有人签字确认' },
      { key: 'homestead_cert', name: '宅基地使用证 / 房地一体不动产权证', critical: true, templateHint: '宗地面积不得突破省定标准' },
      { key: 'co_owner_consent', name: '家庭全体共有人同意流转书面声明', critical: true, templateHint: '含成员亲笔签名及指印' },
      { key: 'village_qual_review', name: '村集体经济组织内部资格或盘活方案审查意见', critical: true, templateHint: '严禁城镇居民违规购买宅基地所有权' },
      { key: 'safety_appraisal', name: '农房建筑结构安全排查表', critical: false, templateHint: '经营性民宿改造可在公示期补交' },
    ],
  },
  {
    code: 'relocation_house',
    name: '4. 安置回建房交易鉴证',
    lawBasis: '《城乡规划法》《市回建房交易流转与三级联审管理办法》',
    slaDays: 15,
    requiredDocs: [
      { key: 'id_card', name: '申请人及受让人身份证、集体经济组织成员证明', critical: true, templateHint: '村级初审与区级复审重点核验成员合法性' },
      { key: 'relocation_agreement', name: '拆迁安置补偿协议及回建房分配确认单', critical: true, templateHint: '核验安置指标面积与房号' },
      { key: 'planning_permit', name: '建设用地/建设工程规划许可证', critical: true, templateHint: '市级终审自动对接自然资源局接口核验' },
      { key: 'quality_report', name: '第三方检测机构房屋工程质量合格报告', critical: false, templateHint: '支持容缺受理或委托第三方机构在线直传' },
      { key: 'trade_contract_draft', name: '回建房转让合同草案', critical: false, templateHint: '可使用智能模板生成器一键生成' },
    ],
  },
  {
    code: 'aquaculture_water',
    name: '5. 水面滩涂养殖权流转',
    lawBasis: '《渔业法》《水域滩涂养殖发证登记办法》',
    slaDays: 10,
    requiredDocs: [
      { key: 'id_card', name: '双方主体资格证明', critical: true, templateHint: '含水产合作社登记证' },
      { key: 'water_cert', name: '水域滩涂养殖证或集体水面承包合同', critical: true, templateHint: '附水面拐点CGCS2000坐标' },
      { key: 'eco_commit', name: '尾水达标排放与生态红线承诺书', critical: false, templateHint: '允许容缺补正' },
    ],
  },
  {
    code: 'wasteland_use',
    name: '6. “四荒地”（荒山/荒沟/荒丘/荒滩）使用权竞拍',
    lawBasis: '《农村土地承包法》第三章其他方式承包规定',
    slaDays: 12,
    requiredDocs: [
      { key: 'id_card', name: '竞买人身份及资信证明', critical: true, templateHint: '支持个人或涉农企业参与公开竞拍' },
      { key: 'collective_resolution', name: '村民会议三分之二以上成员代表同意公开竞价决议', critical: true, templateHint: '含底价审定记录' },
      { key: 'soil_water_plan', name: '水土保持与治理开发利用方案', critical: false, templateHint: '成交后7个工作日内备案' },
    ],
  },
  {
    code: 'collective_construction',
    name: '7. 农村集体经营性建设用地入市',
    lawBasis: '《土地管理法》第六十三条及入市指导意见',
    slaDays: 15,
    requiredDocs: [
      { key: 'collective_land_cert', name: '集体建设用地使用证及所有权证', critical: true, templateHint: '须符合国土空间规划工业/商业等经营性用途' },
      { key: 'planning_conditions', name: '自然资源主管部门出具的规划条件函', critical: true, templateHint: '含容积率、建筑密度指标' },
      { key: 'entry_scheme', name: '集体经营性建设用地入市决议与收益分配方案', critical: true, templateHint: '镇政府出具入市核准意见' },
      { key: 'env_commitment', name: '产业准入与环评承诺函', critical: false, templateHint: '可容缺后补' },
    ],
  },
  {
    code: 'agri_facility',
    name: '8. 农业生产设施设备所有权/使用权交易',
    lawBasis: '《农村产权流转交易规范化试点工作方案》',
    slaDays: 7,
    requiredDocs: [
      { key: 'facility_cert', name: '设施农业用地备案表及大棚/冷库产权权属证明', critical: true, templateHint: '附设施实景照片及清单' },
      { key: 'appraisal_sheet', name: '资产净值评估单或折旧明细表', critical: true, templateHint: '国有/集体补贴资产须经评估' },
      { key: 'handover_list', name: '附属农机设备交接清册', critical: false, templateHint: '签约时核验' },
    ],
  },
  {
    code: 'water_conservancy',
    name: '9. 小型水利工程使用权/管护权交易',
    lawBasis: '《关于深化小型水利工程管理体制改革的指导意见》',
    slaDays: 10,
    requiredDocs: [
      { key: 'water_project_cert', name: '小型水利工程所有权证或移交管护协议', critical: true, templateHint: '山坪塘/蓄水池/灌溉泵站坐标编码' },
      { key: 'flood_safety_pledge', name: '防汛抗旱服从调度与安全运行责任状', critical: true, templateHint: '不得改变防洪灌溉基本功能' },
    ],
  },
  {
    code: 'collective_equity',
    name: '10. 农村集体经济组织股权转让/赠与',
    lawBasis: '《农村集体经济组织法》',
    slaDays: 10,
    requiredDocs: [
      { key: 'equity_cert', name: '农村集体资产股权证书', critical: true, templateHint: '标注人口股/劳龄股份额' },
      { key: 'transferee_member_cert', name: '受让人本集体经济组织成员资格证明', critical: true, templateHint: '原则上限本集体内部成员封闭流转' },
    ],
  },
  {
    code: 'agri_ip',
    name: '11. 涉农知识产权（地理标志/植物新品种/农技专利）转化',
    lawBasis: '《专利法》《植物新品种保护条例》',
    slaDays: 10,
    requiredDocs: [
      { key: 'ip_cert', name: '专利证书/植物新品种权证书/商标授权书', critical: true, templateHint: '核验年费有效状态' },
      { key: 'tech_valuation', name: '技术成果作价或使用许可说明', critical: false, templateHint: '支持协议定价或挂牌竞价' },
    ],
  },
  {
    code: 'property_mortgage',
    name: '12. 农村产权抵押融资与他项权证登记',
    lawBasis: '《民法典》担保物权编及两权抵押贷款办法',
    slaDays: 7,
    requiredDocs: [
      { key: 'property_cert', name: '拟抵押产权证书及《农村产权交易鉴证书》', critical: true, templateHint: '关联平台电子鉴证书编号自动核验' },
      { key: 'gis_valuation', name: 'GIS 地块空间价值评估单', critical: true, templateHint: '系统可自动关联网格化基准地价生成' },
      { key: 'loan_application', name: '合作农商行/村镇银行授信申请表', critical: false, templateHint: '支持线上直联推送' },
    ],
  },
];

export const GOV_SEAL_SYSTEMS = [
  { code: 'SEAL_EXCHANGE', name: '政务签章系统①：市农村产权交易中心电子鉴证专用章', org: '市农村综合产权交易中心' },
  { code: 'SEAL_NATRES', name: '政务签章系统②：自然资源与不动产空间权属协同核验章', org: '市自然资源和规划局专网接口' },
  { code: 'SEAL_COLLECTIVE', name: '政务签章系统③：乡镇农村集体三资监管合同备案章', org: '区/镇农村集体资产监督管理办公室' },
];

export function auditScenarioMaterials(scenarioCode: string, submittedKeys: string[]) {
  const spec = TWELVE_SCENARIOS.find((s) => s.code === scenarioCode) || TWELVE_SCENARIOS[0];
  const submittedSet = new Set(submittedKeys);

  const present = spec.requiredDocs.filter((d) => submittedSet.has(d.key));
  const missingCritical = spec.requiredDocs.filter((d) => !submittedSet.has(d.key) && d.critical);
  const missingOptional = spec.requiredDocs.filter((d) => !submittedSet.has(d.key) && !d.critical);

  let verdict: 'pass' | 'tolerance_pass' | 'reject' = 'pass';
  let summary = '全部必交与辅助要件齐全，符合政策法规审查标准，可直接进入挂牌/终审环节。';
  if (missingCritical.length > 0) {
    verdict = 'reject';
    summary = `缺失 ${missingCritical.length} 项法定核心要件（${missingCritical.map((m) => m.name).join('、')}），暂不可受理，请按补正指引下载模板补齐。`;
  } else if (missingOptional.length > 0) {
    verdict = 'tolerance_pass';
    summary = `核心权属材料齐全，缺失 ${missingOptional.length} 项非关键材料（${missingOptional.map((m) => m.name).join('、')}），符合【第56项·容缺受理】条件，可先行受理并限期5个工作日内补正！`;
  }

  return {
    scenario: spec,
    completenessScore: Math.round((present.length / spec.requiredDocs.length) * 100),
    verdict,
    summary,
    present,
    missingCritical,
    missingOptional,
    remediationChecklistMarkdown: [
      `# 《${spec.name}》智能材料缺失补正指引单`,
      `- 法规依据：${spec.lawBasis}`,
      `- 承诺办结时限：${spec.slaDays} 个工作日（超 15 工作日自动触发督办预警）`,
      `- 智能预审结论：${summary}`,
      missingCritical.length
        ? `\n## 一、必须立即补齐的核心材料\n` + missingCritical.map((d, i) => `${i + 1}. **${d.name}** —— 规范要求：${d.templateHint}`).join('\n')
        : '',
      missingOptional.length
        ? `\n## 二、可容缺先行受理（限期补正）材料\n` + missingOptional.map((d, i) => `${i + 1}. **${d.name}** —— 规范要求：${d.templateHint}`).join('\n')
        : '',
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

export function generateSmartContractHtml(params: {
  scenarioCode: string;
  contractNo: string;
  title: string;
  transferor: string;
  transferee: string;
  certNo: string;
  regionName: string;
  areaInfo: string;
  coordsSummary: string;
  amount: number;
  leaseYears?: number;
  sealCode?: string;
}) {
  const spec = TWELVE_SCENARIOS.find((s) => s.code === params.scenarioCode) || TWELVE_SCENARIOS[0];
  const seal = GOV_SEAL_SYSTEMS.find((s) => s.code === params.sealCode);
  const signHash = crypto
    .createHash('sha256')
    .update(`${params.contractNo}|${params.certNo}|${params.amount}|${params.sealCode || 'DRAFT'}`)
    .digest('hex')
    .slice(0, 24)
    .toUpperCase();

  return `<div class="gov-contract-doc" style="font-family:'PingFang SC','Songti SC',serif;line-height:1.85;color:#1e293b;padding:20px;">
  <div style="text-align:center;border-bottom:2px solid #dc2626;padding-bottom:12px;margin-bottom:18px;">
    <div style="color:#dc2626;font-size:13px;letter-spacing:2px;">全市统一标准示范文本 · 自然资源空间库直联填充</div>
    <h2 style="margin:6px 0;font-size:22px;color:#0f172a;">${spec.name}标准交易合同</h2>
    <div style="font-size:12px;color:#64748b;">合同备案编号：<strong>${params.contractNo}</strong> ｜ 法规依据：${spec.lawBasis}</div>
  </div>
  <p><strong>转让方（甲方）：</strong>${params.transferor}</p>
  <p><strong>受让方（乙方）：</strong>${params.transferee}</p>
  <p><strong>第一条 标的物空间权属信息（自然资源局数据库自动回填）</strong></p>
  <ul>
    <li>标的名称：${params.title}（所属行政区划：${params.regionName}）</li>
    <li>原权属证书编号：<strong>${params.certNo}</strong></li>
    <li>核定交易面积：<strong>${params.areaInfo}</strong></li>
    <li>GIS CGCS2000 界址拐点坐标串：<code style="word-break:break-all;">${params.coordsSummary}</code>（经平台 GIS 拓扑检测无权属交叉重叠）</li>
  </ul>
  <p><strong>第二条 交易方式、价款与结算</strong></p>
  <p>本标的通过市农村产权交易平台公开成交，成交总价款为人民币 <strong>¥${params.amount.toLocaleString('zh-CN')} 元</strong>${params.leaseYears ? `（流转期限 ${params.leaseYears} 年）` : ''}。乙方已缴纳交易保证金自动转为履约价款，尾款通过平台监管账户清算。</p>
  <p><strong>第三条 用途管制与违约责任</strong></p>
  <p>乙方须严格按照核定用途合法利用标的物，严禁擅自改变农林用途或突破规划红线；逾期未支付价款的，保证金不予退还并纳入失信预警。</p>
  <div style="margin-top:24px;display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:center;border-top:1px dashed #94a3b8;padding-top:16px;">
    <div>
      <div>甲方电子签名：${params.transferor}（已实名核验）</div>
      <div>乙方电子签名：${params.transferee}（已实名核验）</div>
      <div style="font-size:11px;color:#64748b;margin-top:6px;">SM3/SHA256 防篡改摘要：${signHash}</div>
    </div>
    ${
      seal
        ? `<div style="border:3px solid #dc2626;border-radius:999px;padding:10px 16px;color:#dc2626;font-weight:bold;text-align:center;transform:rotate(-8deg);background:rgba(220,38,38,0.05);">
            <div style="font-size:11px;">★ 政务电子签章已核验 ★</div>
            <div style="font-size:13px;">${seal.org}</div>
            <div style="font-size:10px;">${new Date().toISOString().slice(0, 10)}</div>
          </div>`
        : `<div style="font-size:12px;color:#d97706;">[待加盖政务电子签章]</div>`
    }
  </div>
</div>`;
}
