import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export function createDatabase(dbFilePath?: string): DatabaseSync {
  const resolved = dbFilePath || path.resolve(process.cwd(), 'data', 'exchange.db');
  if (resolved !== ':memory:') {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }
  const db = new DatabaseSync(resolved);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL, -- user | village_reviewer | district_reviewer | city_admin | mediator
      region_code TEXT NOT NULL,
      region_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      id_card_masked TEXT NOT NULL
    );

    -- 产权地块档案 (第11/19/20/38/61项: GIS权属图、3D高程参数、权属变更、冲突检测)
    CREATE TABLE IF NOT EXISTS parcels (
      id TEXT PRIMARY KEY,
      cert_no TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      category TEXT NOT NULL, -- 农村土地经营权 | 林权 | 宅基地使用权 | 回建房 | 水面养殖权 | 集体经营性资产 | 四荒地使用权 | 农业生产设施
      owner_id TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      region_code TEXT NOT NULL,
      region_name TEXT NOT NULL,
      village_name TEXT NOT NULL,
      area_mu REAL NOT NULL,
      land_use TEXT NOT NULL,
      elevation_m REAL NOT NULL DEFAULT 18.0,
      assessed_value REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active', -- active | trading | pledged | transferred
      geojson TEXT NOT NULL, -- GeoJSON Polygon string
      center_lng REAL NOT NULL,
      center_lat REAL NOT NULL,
      history_json TEXT NOT NULL DEFAULT '[]', -- 权属变更轨迹
      created_at TEXT NOT NULL
    );

    -- 交易项目 (第1/3/8/12/21/22/25/29/30项: 竞拍/协议/预挂牌)
    CREATE TABLE IF NOT EXISTS listings (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      parcel_id TEXT NOT NULL,
      category TEXT NOT NULL,
      trade_mode TEXT NOT NULL, -- auction(竞拍) | agreement(协议) | pre_listing(预挂牌)
      region_code TEXT NOT NULL,
      region_name TEXT NOT NULL,
      seller_id TEXT NOT NULL,
      seller_name TEXT NOT NULL,
      area_mu REAL NOT NULL,
      lease_years INTEGER NOT NULL DEFAULT 10,
      start_price REAL NOT NULL,
      current_price REAL NOT NULL,
      reserve_price REAL NOT NULL DEFAULT 0, -- 止价/保留价预警线
      bid_step REAL NOT NULL DEFAULT 1000,
      deposit_amount REAL NOT NULL,
      deposit_deadline TEXT NOT NULL,
      auction_end_time TEXT NOT NULL,
      status TEXT NOT NULL, -- pending_audit | pre_public | enrolling | bidding | deal_closed | rejected
      winner_id TEXT,
      winner_name TEXT,
      audit_remark TEXT DEFAULT '',
      attachments_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    -- 报名与保证金管理 (第2/4/9/31/33/35/36/64项)
    CREATE TABLE IF NOT EXISTS enrollments (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      audit_status TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected
      deposit_status TEXT NOT NULL DEFAULT 'unpaid', -- unpaid | paid | frozen | refunded | converted
      deposit_amount REAL NOT NULL,
      voucher_no TEXT DEFAULT '',
      paid_at TEXT,
      refunded_at TEXT,
      materials_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      UNIQUE(listing_id, user_id)
    );

    -- 实时竞价出价记录 (第12/21/65项)
    CREATE TABLE IF NOT EXISTS bids (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      amount REAL NOT NULL,
      extended_seconds INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    -- 合同、电子签章与资金清算 (第4/9/32/35/36/37/42/70项)
    CREATE TABLE IF NOT EXISTS contracts (
      id TEXT PRIMARY KEY,
      contract_no TEXT NOT NULL UNIQUE,
      listing_id TEXT NOT NULL,
      parcel_id TEXT NOT NULL,
      seller_id TEXT NOT NULL,
      seller_name TEXT NOT NULL,
      buyer_id TEXT NOT NULL,
      buyer_name TEXT NOT NULL,
      amount REAL NOT NULL,
      content_html TEXT NOT NULL,
      sign_status TEXT NOT NULL DEFAULT 'draft', -- draft | seller_signed | both_signed | sealed
      seal_channel TEXT DEFAULT '', -- 市农村产权交易鉴证章 | 自然资源不动产协同章 | 乡镇集体资产监管章
      signature_hash TEXT DEFAULT '',
      payment_status TEXT NOT NULL DEFAULT 'unpaid', -- unpaid | voucher_uploaded | settled
      payment_voucher TEXT DEFAULT '',
      settled_at TEXT,
      created_at TEXT NOT NULL
    );

    -- 《电子交易鉴证书》 (第23/34/53/54/66项)
    CREATE TABLE IF NOT EXISTS certificates (
      id TEXT PRIMARY KEY,
      cert_no TEXT NOT NULL UNIQUE,
      source_type TEXT NOT NULL, -- property_trade | relocation_house
      source_id TEXT NOT NULL,
      parcel_id TEXT NOT NULL,
      title TEXT NOT NULL,
      transferor TEXT NOT NULL,
      transferee TEXT NOT NULL,
      amount REAL NOT NULL,
      area_info TEXT NOT NULL,
      region_name TEXT NOT NULL,
      coords_summary TEXT NOT NULL,
      geojson TEXT NOT NULL,
      verify_hash TEXT NOT NULL,
      qr_payload TEXT NOT NULL,
      delivery_mode TEXT NOT NULL DEFAULT 'electronic', -- electronic | self_print | mail
      mail_address TEXT DEFAULT '',
      tracking_no TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'valid', -- valid | expired
      issued_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    -- 回建房交易鉴证三级审核与容缺/督办/公示/争议全流程 (第45-61项)
    CREATE TABLE IF NOT EXISTS relocation_cases (
      id TEXT PRIMARY KEY,
      case_no TEXT NOT NULL UNIQUE,
      applicant_id TEXT NOT NULL,
      applicant_name TEXT NOT NULL,
      buyer_name TEXT NOT NULL,
      submit_channel TEXT NOT NULL, -- miniprogram(小程序) | web(网站)
      region_code TEXT NOT NULL,
      region_name TEXT NOT NULL,
      village_name TEXT NOT NULL,
      house_address TEXT NOT NULL,
      area_sqm REAL NOT NULL,
      deal_amount REAL NOT NULL,
      parcel_geojson TEXT NOT NULL,
      center_lng REAL NOT NULL,
      center_lat REAL NOT NULL,
      materials_json TEXT NOT NULL DEFAULT '[]',
      missing_optional_json TEXT NOT NULL DEFAULT '[]', -- 容缺材料项
      is_tolerance INTEGER NOT NULL DEFAULT 0, -- 是否容缺受理(第56项)
      tolerance_deadline TEXT DEFAULT '',
      sla_deadline TEXT NOT NULL, -- 15个工作日限时办结(第55项)
      sla_warned INTEGER NOT NULL DEFAULT 0,
      current_stage TEXT NOT NULL,
      -- village_review(村级初审) | district_review(区级复审) | city_review(市级终审)
      -- | publicity(官网及村委公示) | dispute(异议调解/仲裁) | certificated(已签发鉴证) | rejected(已退件)
      natural_res_check TEXT NOT NULL DEFAULT 'pending', -- 自然资源局规划核验(第49项)
      quality_report_check TEXT NOT NULL DEFAULT 'pending', -- 第三方工程质量检测报告(第49项)
      gis_conflict_detail TEXT NOT NULL DEFAULT '', -- 权属冲突检测结果(第61项)
      publicity_end_at TEXT DEFAULT '',
      village_board_pushed INTEGER NOT NULL DEFAULT 0, -- 村委会电子公告栏推送(第51项)
      cert_id TEXT DEFAULT '',
      logs_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    -- 公示期异议与在线调解/仲裁对接 (第52/57/58项)
    CREATE TABLE IF NOT EXISTS disputes (
      id TEXT PRIMARY KEY,
      case_id TEXT NOT NULL,
      case_no TEXT NOT NULL,
      complainant_name TEXT NOT NULL,
      complainant_phone TEXT NOT NULL,
      reason TEXT NOT NULL,
      level TEXT NOT NULL DEFAULT 'town_mediation', -- town_mediation(乡镇调解) | district_arbitration(区级仲裁庭)
      status TEXT NOT NULL DEFAULT 'open', -- open | mediated | escalated_arbitration | closed
      mediation_note TEXT DEFAULT '',
      arbitration_dock_no TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    -- 供需发布与金融抵押贷款/他项权证 (第24/26/27/28项)
    CREATE TABLE IF NOT EXISTS supply_demands (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL, -- supply(供应) | demand(求购)
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      region_name TEXT NOT NULL,
      area_mu REAL NOT NULL,
      budget_price REAL NOT NULL,
      contact_name TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      lng REAL NOT NULL,
      lat REAL NOT NULL,
      geojson TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS finance_loans (
      id TEXT PRIMARY KEY,
      loan_no TEXT NOT NULL UNIQUE,
      parcel_id TEXT NOT NULL,
      applicant_id TEXT NOT NULL,
      applicant_name TEXT NOT NULL,
      bank_name TEXT NOT NULL,
      assessed_value REAL NOT NULL,
      loan_amount REAL NOT NULL,
      term_months INTEGER NOT NULL,
      encumbrance_cert_no TEXT NOT NULL, -- 他项权证号(第27项)
      status TEXT NOT NULL, -- pledging(抵押中) | released(已解押)
      repayment_plan_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- CMS资讯政策库、附近交易中心网点、站内消息通知 (第1/6/7/17/18项)
    CREATE TABLE IF NOT EXISTS articles (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL, -- news | notice | policy | guide
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      summary TEXT NOT NULL,
      content TEXT NOT NULL,
      published_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS service_centers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      level TEXT NOT NULL,
      region_name TEXT NOT NULL,
      address TEXT NOT NULL,
      phone TEXT NOT NULL,
      lng REAL NOT NULL,
      lat REAL NOT NULL,
      work_hours TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      category TEXT NOT NULL, -- audit | bid | contract | deposit | sla | certificate | alert
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      email_status TEXT NOT NULL DEFAULT 'sent', -- sent | skipped (第6项: 站内消息+邮件通知联动)
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    -- 审批流与GIS跨区域权限自定义规则表 (第39-41项)
    CREATE TABLE IF NOT EXISTS workflow_rules (
      id TEXT PRIMARY KEY,
      rule_key TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      scope_region TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      threshold_amount REAL NOT NULL DEFAULT 500000,
      description TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- 权证年检代办与合同到期预警处置记录表 (第68项)
    CREATE TABLE IF NOT EXISTS annual_inspections (
      id TEXT PRIMARY KEY,
      parcel_id TEXT NOT NULL,
      cert_no TEXT NOT NULL,
      applicant_name TEXT NOT NULL,
      inspect_year INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'processing', -- processing | completed
      agency_note TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  for (const alterSql of [
    "ALTER TABLE notifications ADD COLUMN email_status TEXT NOT NULL DEFAULT 'sent'",
    "ALTER TABLE certificates ADD COLUMN mail_address TEXT DEFAULT ''",
    "ALTER TABLE certificates ADD COLUMN tracking_no TEXT DEFAULT ''",
  ]) {
    try {
      db.exec(alterSql);
    } catch {
      // column already exists
    }
  }

  return db;
}
