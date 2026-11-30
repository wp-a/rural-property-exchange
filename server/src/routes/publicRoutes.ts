import { Router } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { TRADE_MODE_SQL_VALUES } from '../services/tradeModes.js';

const PAGE_SIZE = 12;
const projectFields = `
  l.id, l.code, l.title, l.category, l.region_name, p.village_name,
  l.area_mu, l.lease_years, l.trade_mode, l.status, l.start_price, l.current_price,
  l.deposit_amount, l.deposit_deadline, l.auction_end_time, l.created_at
`;
const publicProjects = `
  FROM listings l JOIN parcels p ON p.id = l.parcel_id
  WHERE l.status IN ('pre_public', 'enrolling', 'bidding', 'deal_closed')
    AND l.trade_mode IN (${TRADE_MODE_SQL_VALUES})
`;
const noticeFields = 'id, type, title, category, summary, published_at';

function queryText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function createPublicRouter(db: DatabaseSync): Router {
  const router = Router();

  router.get('/projects', (req, res) => {
    const keyword = queryText(req.query.keyword);
    const category = queryText(req.query.category);
    const region = queryText(req.query.region);
    const status = queryText(req.query.status);
    const requestedPage = Number(queryText(req.query.page));
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 &&
      Number.isSafeInteger((requestedPage - 1) * PAGE_SIZE) ? requestedPage : 1;
    const filters: string[] = [];
    const params: string[] = [];

    if (keyword) {
      filters.push('(instr(lower(l.title), lower(?)) > 0 OR instr(lower(l.code), lower(?)) > 0 OR instr(lower(p.village_name), lower(?)) > 0)');
      params.push(keyword, keyword, keyword);
    }
    if (category) {
      filters.push('l.category = ?');
      params.push(category);
    }
    if (region) {
      filters.push('l.region_name = ?');
      params.push(region);
    }
    if (status) {
      filters.push('l.status = ?');
      params.push(status);
    }

    const selection = publicProjects + filters.map((filter) => ` AND ${filter}`).join('');
    const count = db.prepare(`SELECT COUNT(*) AS total ${selection}`).get(...params) as { total: number };
    const projects = db.prepare(
      `SELECT ${projectFields} ${selection} ORDER BY l.created_at DESC, l.id ASC LIMIT ? OFFSET ?`
    ).all(...params, PAGE_SIZE, (page - 1) * PAGE_SIZE);
    res.json({ projects, total: count.total, page, pageSize: PAGE_SIZE });
  });

  router.get('/projects/:id', (req, res) => {
    const project = db.prepare(`SELECT ${projectFields} ${publicProjects} AND l.id = ?`).get(req.params.id);
    if (!project) {
      res.status(404).json({ error: '项目不存在' });
      return;
    }
    res.json({ project });
  });

  router.get('/notices', (_req, res) => {
    const notices = db.prepare(
      `SELECT ${noticeFields} FROM articles WHERE type = 'notice' ORDER BY published_at DESC, id ASC`
    ).all();
    res.json({ notices });
  });

  router.get('/notices/:id', (req, res) => {
    const notice = db.prepare(
      `SELECT ${noticeFields}, content FROM articles WHERE type = 'notice' AND id = ?`
    ).get(req.params.id);
    if (!notice) {
      res.status(404).json({ error: '公告不存在' });
      return;
    }
    res.json({ notice });
  });

  return router;
}
