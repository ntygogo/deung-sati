import { useEffect, useRef, useState } from 'react';
import { safetyReply } from '../shared/chat-protocol';
import type { SafetyRisk } from '../shared/chat-protocol/safetyRules';
import { LOOP_MAP_KEYS, LOOP_MAP_MAX, LOOP_MAP_QUESTIONS, mapRisk, type LoopMapAnswers, type LoopMapKey } from '../shared/loopMap';
import { authHeaders } from '../utils/authHeaders';
import { LoopMapPicture } from './LoopMapPicture';
import './LoopMap.css';

const LABELS: Record<LoopMapKey, string> = {
  event: 'เรื่องที่มากระทบ', past: 'ตัวกรองมาจากไหน', filter: 'กฎในใจ', story: 'เรื่องที่หัวเล่า', feel: 'อารมณ์และร่างกาย',
  act: 'สิ่งที่ทำไป', result: 'ผลที่ตามมา', need: 'สิ่งที่ต้องการจริงๆ', fresh: 'ครั้งหน้าอยากลองตอบแบบไหน',
};
interface SavedMap { id: string; answers: LoopMapAnswers; updatedAt: string }

async function request(path = '', method = 'GET', body?: unknown) {
  const response = await fetch('/api/loop-maps' + path, { method, credentials: 'include', headers: authHeaders(), ...(body ? { body: JSON.stringify(body) } : {}) });
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('ยังเชื่อมต่อไม่ได้ กรุณาลองอีกครั้ง');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'ยังเชื่อมต่อไม่ได้ กรุณาลองอีกครั้ง');
  return data;
}

/** With `start`, draws the current chat. Without it, lists the pictures this person chose to keep. */
export function LoopMap({ conversationId, start, canSave, onClose }: { conversationId?: string; start?: LoopMapAnswers; canSave: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [id, setId] = useState(conversationId && `${conversationId}-${Date.now().toString(36)}`);
  const [answers, setAnswers] = useState<LoopMapAnswers>(start || {});
  const [view, setView] = useState<'loading' | 'ask' | 'map' | 'edit' | 'list' | 'help'>(canSave ? 'loading' : 'ask');
  const [step, setStep] = useState(0);
  const [saved, setSaved] = useState<SavedMap[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [help, setHelp] = useState('');
  const [helpFrom, setHelpFrom] = useState<'ask' | 'edit'>('ask');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    if (!canSave) return;
    let active = true;
    request().then(({ maps }: { maps: SavedMap[] }) => {
      if (!active) return;
      setSaved(maps);
      // One chat can hold more than one story, so match the story as well as the chat.
      const mine = conversationId ? maps.find(m => m.id.startsWith(conversationId) && (m.answers.event === start?.event || (start?.need && m.answers.need === start.need))) : undefined;
      if (mine) { setId(mine.id); setAnswers(mine.answers); setView('map'); } else setView(conversationId ? 'ask' : 'list');
    }).catch(e => { if (active) { setNote((e as Error).message); setView(conversationId ? 'ask' : 'list'); } });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `start` is a snapshot taken when the dialog opens.
  }, [canSave, conversationId]);

  const isSaved = saved.some(m => m.id === id);
  const q = LOOP_MAP_QUESTIONS[step];
  const set = (key: LoopMapKey, value: string) => { setAnswers(a => ({ ...a, [key]: value })); setDirty(true); setNote(''); };
  /** Words about suicide, abuse or danger go to help, not into a picture. */
  function safe(...texts: Array<string | undefined>) {
    for (const text of texts) {
      const risk = text ? mapRisk(text) : null;
      if (risk) { showHelp(risk, text); return false; }
    }
    return true;
  }
  function showHelp(risk: SafetyRisk, text = '') {
    setHelp(safetyReply(risk, text).text); setHelpFrom(view === 'edit' ? 'edit' : 'ask'); setView('help');
  }
  /** Word lists miss most real wording, so the AI reads the answers before anything is drawn. If it cannot, nothing is drawn. */
  async function draw(next: LoopMapAnswers) {
    if (busy || !safe(...LOOP_MAP_KEYS.map(k => next[k]))) return;
    setBusy(true); setNote('');
    try {
      const { risk } = await request('/check', 'POST', { answers: next }) as { risk: SafetyRisk | null };
      if (risk) showHelp(risk); else setView('map');
    } catch (e) { setNote((e as Error).message); } finally { setBusy(false); }
  }
  function go(skip = false) {
    if (!skip && !safe(answers[q.key])) return;
    const next = { ...answers };
    if (skip) { delete next[q.key]; if (q.key === 'filter') delete next.past; setAnswers(next); }
    // Without a rule there is nothing to ask the origin of.
    const last = step === LOOP_MAP_QUESTIONS.length - 1 || (q.key === 'filter' && !next.filter?.trim());
    if (last) void draw(next); else setStep(step + 1);
  }
  async function save() {
    if (!id || busy) return;
    setBusy(true); setNote('');
    try {
      const { map } = await request('/' + id, 'PUT', { answers }) as { map: SavedMap };
      setSaved(list => [map, ...list.filter(m => m.id !== map.id)]); setDirty(false); setNote('เก็บภาพนี้แล้ว');
    } catch (e) { setNote((e as Error).message); } finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true); setNote('');
    try {
      await request('/' + id, 'DELETE');
      setSaved(list => list.filter(m => m.id !== id)); setDeleting(false); setDirty(true); setNote('ลบภาพที่เก็บไว้แล้ว');
      if (!conversationId) { setDirty(false); setView('list'); }
    } catch (e) { setNote((e as Error).message); } finally { setBusy(false); }
  }
  function close() {
    if (!busy && (!dirty || view === 'help' || window.confirm('ภาพนี้ยังไม่ได้เก็บ ปิดเลยไหม?'))) onClose();
  }

  return <dialog ref={dialog} className="loop-map-dialog" aria-labelledby="loop-map-title" onCancel={e => { e.preventDefault(); close(); }}>
    <header><h2 id="loop-map-title">{view === 'help' ? 'ขอดูแลเธอก่อน' : view === 'list' ? 'ภาพวงจรที่เก็บไว้' : 'วงจรของเรื่องนี้'}</h2><button type="button" className="loop-map-close" onClick={close} disabled={busy} aria-label="ปิด">✕</button></header>
    {view === 'loading' && <p role="status">กำลังเปิด...</p>}
    {view === 'ask' && <form onSubmit={e => { e.preventDefault(); if (answers[q.key]?.trim()) go(); }}>
      <p className="loop-map-small">ข้อ {step + 1} จาก {LOOP_MAP_QUESTIONS.length} ข้ามได้ทุกข้อ</p>
      <label htmlFor="loop-map-answer">{q.question}</label>
      <p>{q.hint}</p>
      {q.key === 'past' && answers.filter && <p className="loop-map-rule">“{answers.filter}”</p>}
      {q.chips && <div className="loop-map-row">{q.chips.map(c => <button type="button" key={c} aria-pressed={answers[q.key] === c} onClick={() => set(q.key, c)}>{c}</button>)}</div>}
      <textarea id="loop-map-answer" key={q.key} autoFocus={!q.chips} rows={3} maxLength={LOOP_MAP_MAX} placeholder={q.example} value={answers[q.key] || ''} onChange={e => set(q.key, e.target.value)}/>
      <div className="loop-map-row">
        {step > 0 && <button type="button" onClick={() => setStep(step - 1)} disabled={busy}>ย้อนกลับ</button>}
        <button type="button" onClick={() => go(true)} disabled={busy}>ข้ามข้อนี้</button>
        <button type="submit" className="main" disabled={busy || !answers[q.key]?.trim()}>{busy ? 'กำลังทำภาพ...' : 'ต่อไป'}</button>
      </div>
    </form>}
    {view === 'map' && <>
      <LoopMapPicture answers={answers}/>
      {LOOP_MAP_KEYS.some(k => (answers[k]?.length || 0) > 45) && <p className="loop-map-small">คำที่ยาวจะถูกย่อในภาพ อ่านเต็มได้ตรง “แก้คำในภาพ”</p>}
      <p>เส้นประคือผลที่ย้อนกลับไปย้ำกฎเดิม พอเห็นวงนี้บ่อยๆ เธอจะค่อยๆ รู้ตัวทันขึ้น ตอนแรกเห็นทีหลังก็นับ</p>
      <div className="loop-map-row">
        <button type="button" onClick={() => { setNote(''); setView('edit'); }}>แก้คำในภาพ</button>
        {canSave && id && <button type="button" className="main" onClick={() => void save()} disabled={busy || (isSaved && !dirty)}>{isSaved && !dirty ? 'เก็บแล้ว' : 'เก็บภาพนี้'}</button>}
        {!conversationId && <button type="button" onClick={() => { setDirty(false); setView('list'); }}>ดูภาพอื่น</button>}
        {isSaved && !deleting && <button type="button" onClick={() => setDeleting(true)}>ลบ</button>}
      </div>
      {deleting && <div className="loop-map-row" role="alert"><span>ลบภาพนี้เลยไหม?</span><button type="button" onClick={() => void remove()} disabled={busy}>ลบเลย</button><button type="button" onClick={() => setDeleting(false)}>ไม่ลบ</button></div>}
      <p className="loop-map-small">ภาพนี้มาจากคำของเธอเอง ใช้ช่วยมองตัวเอง ไม่ใช่ผลตรวจทางจิตวิทยา ไม่ใช่ทุกอารมณ์จะมาจากเรื่องเก่า บางครั้งอีกฝ่ายก็ทำไม่ดีจริงๆ{canSave ? ' ถ้ากดเก็บ จะมีแค่เธอที่เปิดดูได้ในแอป' : ' ถ้าอยากเก็บภาพ ต้องเข้าบัญชีก่อน'}</p>
    </>}
    {view === 'edit' && <form onSubmit={e => { e.preventDefault(); void draw(answers); }}>
      <p>แก้ให้เป็นคำของเธอ ช่องไหนไม่อยากใส่ เว้นว่างได้</p>
      {LOOP_MAP_KEYS.map(k => <label key={k}>{LABELS[k]}<textarea rows={2} maxLength={LOOP_MAP_MAX} value={answers[k] || ''} onChange={e => set(k, e.target.value)}/></label>)}
      <div className="loop-map-row"><button type="submit" className="main" disabled={busy}>{busy ? 'กำลังทำภาพ...' : 'ดูภาพ'}</button></div>
    </form>}
    {view === 'list' && (saved.length ? <ul>{saved.map(m => <li key={m.id}><button type="button" onClick={() => { setId(m.id); setAnswers(m.answers); setDirty(false); setNote(''); setView('map'); }}>{m.answers.event || m.answers.need || 'วงจรของฉัน'}<small>{new Date(m.updatedAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' })}</small></button></li>)}</ul>
      : <p>ยังไม่มีภาพที่เก็บไว้ คุยจนเจอสิ่งที่ต้องการแล้ว จะมีปุ่มให้ทำภาพ</p>)}
    {view === 'help' && <div role="alert">
      {help.split('\n').filter(Boolean).map((line, i) => <p key={i}>{line}</p>)}
      <div className="loop-map-row"><a href="tel:1323">โทร 1323 สุขภาพจิต</a><a href="tel:1300">โทร 1300 ถูกทำร้าย</a><a href="tel:191">โทร 191 เหตุด่วน</a><a href="tel:1669">โทร 1669 ฉุกเฉิน</a></div>
      <p>ข้อนี้เราไม่เอาไปใส่ในภาพนะ กลับไปคุยกันต่อในแชตได้</p>
      <div className="loop-map-row"><button type="button" className="main" onClick={onClose}>กลับไปที่แชต</button><button type="button" onClick={() => setView(helpFrom)}>ไม่ใช่เรื่องนี้ ขอแก้คำ</button></div>
    </div>}
    {view !== 'help' && view !== 'loading' && <p className="loop-map-small loop-map-help">ถ้ามีใครทำร้ายเธอ หรือเธอไม่อยากมีชีวิตอยู่ เรื่องนี้ไม่ต้องทำเป็นภาพ โทร <a href="tel:1300">1300</a> หรือ <a href="tel:1323">1323</a> ได้ 24 ชม. เหตุด่วนโทร <a href="tel:191">191</a></p>}
    {note && <p role="status" className="loop-map-note" ref={el => el?.scrollIntoView({ block: 'nearest' })}>{note}</p>}
  </dialog>;
}
