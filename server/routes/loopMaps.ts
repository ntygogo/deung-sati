import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { blockWithoutConsent } from '../services/privacy.js';
import { checkLoopMap, mapChecksLeft } from '../services/loopMapSafety.js';
import { LOOP_MAP_OPEN } from '../../src/shared/release.js';
import { cleanLoopMap, mapRisk } from '../../src/shared/loopMap.js';

export const loopMapsRouter = Router();
let ready: Promise<unknown> | undefined;
loopMapsRouter.use((_req, res, next) => { res.setHeader('Cache-Control', 'private, no-store'); next(); });
loopMapsRouter.use(requireAuth);

// Runs before any picture is drawn. No clear answer means no picture.
loopMapsRouter.post('/check', async (req: AuthenticatedRequest, res) => {
  if (await blockWithoutConsent(req.userId!, res)) return;
  const answers = cleanLoopMap(req.body?.answers);
  if (!Object.keys(answers).length) { res.json({ risk: null }); return; }
  try {
    if (!await mapChecksLeft(req.userId!)) { res.status(429).json({ error: 'วันนี้ทำภาพไปเยอะแล้ว พักก่อน แล้วค่อยกลับมาทำต่อพรุ่งนี้นะ' }); return; }
    res.json({ risk: await checkLoopMap(answers, req.userId) });
  } catch (e) {
    console.error('[loop map check] failed:', (e as Error)?.name);
    res.status(503).json({ error: 'ตอนนี้ยังทำภาพไม่ได้ คำตอบยังอยู่ ลองกดอีกครั้งได้' });
  }
});
// While the feature is closed, only the check above answers: nothing is stored and no table is created.
loopMapsRouter.use((_req, res, next) => { if (LOOP_MAP_OPEN || process.env.NODE_ENV === 'test') next(); else res.status(404).json({ error: 'ภาพวงจรยังไม่เปิดใช้' }); });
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
  if (Object.values(answers).some(text => mapRisk(text))) { res.status(400).json({ error: 'เรื่องนี้ไม่ควรเก็บเป็นภาพ กลับไปคุยกันในแชตนะ หรือโทร 1323, 1300 ได้ 24 ชม.' }); return; }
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
