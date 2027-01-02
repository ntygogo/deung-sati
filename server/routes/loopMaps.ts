import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { cleanLoopMap } from '../../src/shared/loopMap.js';

export const loopMapsRouter = Router();
let ready: Promise<unknown> | undefined;
loopMapsRouter.use((_req, res, next) => { res.setHeader('Cache-Control', 'private, no-store'); next(); });
loopMapsRouter.use(requireAuth);
loopMapsRouter.use(async (_req, res, next) => {
  try {
    ready ??= db.execute(`CREATE TABLE IF NOT EXISTS loop_maps (
      user_id VARCHAR(80) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      conversation_id VARCHAR(160) NOT NULL, answers_json TEXT NOT NULL, updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, conversation_id)
    )`).catch(e => { ready = undefined; throw e; });
    await ready; next();
  } catch { res.status(503).json({ error: 'ยังเปิดภาพที่เก็บไว้ไม่ได้ กรุณาลองอีกครั้ง' }); }
});

loopMapsRouter.get('/', async (req: AuthenticatedRequest, res) => {
  try {
    const rows = await db.query<{ id: string; answers: string; updatedAt: string }>(
      'SELECT conversation_id AS "id", answers_json AS "answers", updated_at AS "updatedAt" FROM loop_maps WHERE user_id = $1 ORDER BY updated_at DESC', [req.userId]);
    res.json({ maps: rows.map(r => ({ ...r, answers: cleanLoopMap(JSON.parse(r.answers)) })) });
  } catch { res.status(500).json({ error: 'เปิดภาพที่เก็บไว้ไม่สำเร็จ' }); }
});
loopMapsRouter.put('/:id', async (req: AuthenticatedRequest, res) => {
  const answers = cleanLoopMap(req.body?.answers);
  if (!/^[\w-]{1,160}$/.test(String(req.params.id)) || !Object.keys(answers).length) { res.status(400).json({ error: 'ภาพนี้ยังไม่มีคำตอบ' }); return; }
  try {
    const updatedAt = new Date().toISOString();
    await db.execute(`INSERT INTO loop_maps (user_id, conversation_id, answers_json, updated_at) VALUES ($1,$2,$3,$4)
      ON CONFLICT (user_id, conversation_id) DO UPDATE SET answers_json = excluded.answers_json, updated_at = excluded.updated_at`,
      [req.userId, req.params.id, JSON.stringify(answers), updatedAt]);
    res.json({ map: { id: req.params.id, answers, updatedAt } });
  } catch { res.status(500).json({ error: 'ยังเก็บภาพไม่สำเร็จ คำตอบยังอยู่ ลองอีกครั้งได้' }); }
});
loopMapsRouter.delete('/:id', async (req: AuthenticatedRequest, res) => {
  try { await db.execute('DELETE FROM loop_maps WHERE user_id = $1 AND conversation_id = $2', [req.userId, req.params.id]); res.json({ ok: true }); }
  catch { res.status(500).json({ error: 'ลบภาพไม่สำเร็จ' }); }
});
