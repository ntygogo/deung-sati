const fields = ['event','emotion','thought','body','need','pattern','learning','gratitude','action','followUp','psychology','brain','energy','reality','tool','practice'] as const;
export type RiverNote = Partial<Record<typeof fields[number],string>>;
export function readNote(raw:unknown): RiverNote {
  if (!raw || typeof raw !== 'object') return {};
  const result: RiverNote = {};
  for (const key of fields) {
    const value = (raw as Record<string,unknown>)[key];
    if(typeof value === 'string' && value.trim() && value.trim()!=='null') result[key] = value.trim().slice(0,450);
  }
  return result;
}
