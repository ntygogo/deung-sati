import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeDeungSatiResponse } from '../aiProvider.js';
import { readNote } from '../../src/shared/riverside.js';
test('keep only short typed notes, never invent gratitude',()=>{
 assert.deepEqual(readNote({emotion:' โกรธ ',learning:{},unknown:'test'}),{emotion:'โกรธ'});
 assert.equal(readNote({event:'x'.repeat(900)}).event?.length,450);
});
test('accept optional explanation only for normal Riverside turns',()=>{
 for (const safety of ['normal','crisis','concern']){
 const raw=JSON.stringify({safety,assistantMessage:'ฟังอยู่นะ',river:{brain:'ข้อมูล',learning:'เข้าใจแล้ว'}});
 const {turn}=sanitizeDeungSatiResponse(raw,undefined,true);
 assert.equal(turn.river?.brain,safety==='normal'?'ข้อมูล':undefined);
 assert.equal(sanitizeDeungSatiResponse(raw).turn.river,undefined);
 }
});
