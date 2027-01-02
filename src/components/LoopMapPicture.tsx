import type { LoopMapAnswers, LoopMapKey } from '../shared/loopMap';

const BUST = 'M0 760C10 660 90 622 190 600C216 592 222 566 218 524C190 534 140 536 122 508C110 490 120 472 113 454C103 446 102 438 113 430C100 422 98 410 106 398C108 384 68 380 62 362C58 348 92 312 96 280C90 250 92 220 100 190C125 70 240 10 360 20C500 32 580 140 565 270C556 350 500 410 490 470C484 540 500 585 540 600C610 620 680 660 690 760Z';
// Left, top and width on a 1080 x 2080 canvas; text is clamped to the lines that fit, the full words stay in the edit list.
const NODES: Array<{ key: LoopMapKey | 'sense'; label: string; x: number; y: number; w: number; lines: number; look: string }> = [
  { key: 'event', label: '1 เรื่องที่มากระทบ', x: 30, y: 30, w: 500, lines: 4, look: 'box' },
  { key: 'past', label: 'ตัวกรองมาจากไหน', x: 590, y: 30, w: 460, lines: 4, look: 'box' },
  { key: 'sense', label: '2 รับเข้ามา', x: 320, y: 530, w: 460, lines: 1, look: 'plain' },
  { key: 'filter', label: '3 กฎในใจ (ตัวกรอง)', x: 320, y: 680, w: 560, lines: 2, look: 'stone' },
  { key: 'story', label: '4 เรื่องที่หัวเล่า', x: 345, y: 905, w: 500, lines: 2, look: 'plain' },
  { key: 'feel', label: '5 อารมณ์และร่างกาย', x: 400, y: 1110, w: 400, lines: 2, look: 'plain' },
  { key: 'need', label: '8 สิ่งที่ต้องการจริงๆ', x: 270, y: 1325, w: 660, lines: 2, look: 'need' },
  { key: 'act', label: '6 สิ่งที่ทำไป', x: 30, y: 1560, w: 480, lines: 2, look: 'box' },
  { key: 'result', label: '7 ผลที่ตามมา', x: 30, y: 1822, w: 480, lines: 2, look: 'box' },
  { key: 'fresh', label: 'ทางออกจากวง', x: 570, y: 1600, w: 480, lines: 4, look: 'exit' },
];
const LINES: Array<[string, 'in' | 'loop' | 'out']> = [
  ['M280 300 C280 400 330 480 400 540', 'in'], ['M830 300 C1030 440 1010 640 885 740', 'in'], ['M590 640 V678', 'in'],
  ['M590 860 V902', 'in'], ['M590 1068 V1106', 'in'], ['M390 1215 C130 1260 120 1420 190 1556', 'loop'],
  ['M270 1765 V1816', 'in'], ['M28 1900 C-10 1560 20 920 312 770', 'loop'], ['M740 1500 C780 1525 800 1550 808 1594', 'out'],
];
const COLORS = { in: '#fff1df', loop: '#ff9a80', out: '#ffd88f' };

export function LoopMapPicture({ answers }: { answers: LoopMapAnswers }) {
  return <div className="loop-map-picture" role="img" aria-label="ภาพคนหันข้าง เรื่องที่มากระทบผ่านกฎในใจ เป็นความคิด อารมณ์ การกระทำ ผล แล้วย้อนกลับไปย้ำกฎเดิม">
    <svg viewBox="0 0 1080 2080" aria-hidden="true">
      <defs>
        <linearGradient id="lm-sky" x2="0" y2="1"><stop stopColor="#1d1a44"/><stop offset=".6" stopColor="#4b2c5a"/><stop offset="1" stopColor="#8a4660"/></linearGradient>
        <linearGradient id="lm-sea" x2="0" y2="1"><stop stopColor="#34809a"/><stop offset=".45" stopColor="#1d5273"/><stop offset="1" stopColor="#0c1f45"/></linearGradient>
        <radialGradient id="lm-glow"><stop stopColor="#ffd88f" stopOpacity=".7"/><stop offset="1" stopColor="#ffd88f" stopOpacity="0"/></radialGradient>
        <clipPath id="lm-bust"><path d={BUST}/></clipPath>
        {(Object.keys(COLORS) as Array<keyof typeof COLORS>).map(k => <marker key={k} id={`lm-${k}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill={COLORS[k]}/></marker>)}
      </defs>
      <rect width="1080" height="2080" fill="url(#lm-sky)"/>
      <g fill="#fff1df" opacity=".5">{Array.from({ length: 40 }, (_, i) => <circle key={i} cx={(i * 397) % 1080} cy={(i * 211) % 1250} r={1.5 + (i % 3)}/>)}</g>
      <g transform="translate(130 440) scale(1.37)">
        <path d={BUST} fill="url(#lm-sea)" stroke="#bfe3e6" strokeOpacity=".55" strokeWidth="3"/>
        <g clipPath="url(#lm-bust)"><ellipse cx="350" cy="710" rx="330" ry="160" fill="url(#lm-glow)"/></g>
      </g>
      {LINES.map(([d, kind]) => <path key={d} d={d} fill="none" stroke={COLORS[kind]} strokeWidth="7" strokeLinecap="round" strokeDasharray={d.startsWith('M28 ') ? '4 18' : undefined} markerEnd={`url(#lm-${kind})`}/>)}
    </svg>
    {NODES.map(n => {
      const text = n.key === 'sense' ? 'ตา หู จมูก ลิ้น กาย ใจ' : answers[n.key];
      return <div key={n.key} className={`loop-map-node ${n.look} ${text ? '' : 'empty'}`} style={{ left: `${n.x / 10.8}%`, top: `${n.y / 20.8}%`, width: `${n.w / 10.8}%` }}>
        <b>{n.label}</b><span style={{ WebkitLineClamp: n.lines }}>{text || (n.key === 'fresh' ? 'ยังไม่ได้เลือก' : 'ยังไม่ได้ตอบ')}</span>
      </div>;
    })}
  </div>;
}
