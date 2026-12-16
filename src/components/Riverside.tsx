import {useState,useRef,useEffect,useLayoutEffect} from 'react';
import {Menu,History,NotebookPen,ChevronRight,Heart,Moon,ArrowUp,ArrowLeft,X,MessageCirclePlus,Leaf} from 'lucide-react';
import {Notebook} from './Notebook';
import {BetaTrialNotice} from './BetaTrialNotice';
import {useAuth} from '../context/AuthContext';
import {useBetaTrial} from '../context/BetaTrialContext';
import type {ChatMessage} from '../shared/chat-protocol';
import {readNote,type RiverNote} from '../shared/riverside';
import './Riverside.css';

interface Props {
  messages:ChatMessage[]; busy:boolean; ready:boolean; error:string; home:boolean;
  send:(text:string)=>void; fresh:()=>Promise<void>; history:()=>Promise<void>;
  menu:()=>void; resume:()=>void; back:()=>void; reload:()=>void; loops:()=>void; phase:()=>void;
}
const labels:Record<string,string>={event:'เกิดอะไรขึ้น',emotion:'ตอนนั้นฉันรู้สึก',body:'สิ่งที่สังเกตในร่างกาย',thought:'ตอนนั้นฉันคิดว่า',need:'สิ่งที่ฉันต้องการ',pattern:'วงจรที่สังเกตเห็น',learning:'สิ่งที่ได้เรียนรู้',gratitude:'สิ่งที่อยากขอบคุณ',action:'ก้าวที่ฉันเลือก',followUp:'หลังจากได้ลอง'};
function noteText(n:RiverNote){
  return Object.entries(labels).flatMap(([k,l])=>n[k as keyof RiverNote]?[l+'\n'+n[k as keyof RiverNote]]:[]).join('\n\n');
}
export function Riverside(p:Props){
 const {currentUser}=useAuth();
 const {trial}=useBetaTrial();
 const [value,setValue]=useState('');
 const [sheet,setSheet]=useState<'info'|'menu'|'guide'|'journal'|null>(null);
 const [book,setBook]=useState<string|null>(null);
 const [issue,setIssue]=useState('');
 const [pending,setPending]=useState(false);
 const input=useRef<HTMLTextAreaElement>(null), log=useRef<HTMLDivElement>(null), modal=useRef<HTMLDialogElement>(null), root=useRef<HTMLElement>(null);
 const all=p.messages.filter(m=>m.id!=='welcome');
 const last=all.at(-1);
 const n=readNote(last?.structuredTurn?.river);
 const safe=last?.role==='ai'&&last.structuredTurn?.safety_state==='normal'&&!last.hasError&&!p.busy;
 const expl=!!(n.psychology||n.reality||n.brain||n.energy);
 const hasContext=all.filter(m=>m.role==='user').length>=2 && !/ระบาย|แค่ฟัง|ฟังก่อน/.test(latestText());
 function latestText(){return [...all].reverse().find(x=>x.role==='user')?.text||''}
 const exhausted=trial?.quota?.remaining===0;
 const locked=!p.ready||p.busy||pending||exhausted;
 const intro=p.home||!all.length;
 const latest=latestText();
 useEffect(()=>{if(sheet)modal.current?.showModal();else modal.current?.close()},[sheet]);
 useLayoutEffect(()=>{const e=input.current;if(e){e.style.height='auto';e.style.height=Math.min(e.scrollHeight,120)+'px'}},[value]);
 useLayoutEffect(()=>{if(log.current)log.current.scrollTop=log.current.scrollHeight},[last?.text,all.length,intro,p.busy]);
 useEffect(()=>{
  const viewport=window.visualViewport;
  const resize=()=>{if(viewport&&root.current){root.current.style.maxHeight=viewport.height+'px';if(document.activeElement===input.current&&log.current)log.current.scrollTop=log.current.scrollHeight}};
  resize();viewport?.addEventListener('resize',resize);return()=>viewport?.removeEventListener('resize',resize)
 },[]);
 const fill=(v:string)=>{setValue(v);input.current?.focus()};
 const task=async(fn:()=>Promise<void>)=>{if(p.busy||pending)return;setSheet(null);setPending(true);setIssue('');try{await fn()}catch{setIssue('เปิดบทสนทนาไม่สำเร็จ ลองอีกครั้งนะ')}finally{setPending(false)}};
 const journal=(v:string)=>{setSheet(null);setBook(v)};
 const choose=(s:string)=>{setSheet(null);fill(s)};
 const start=()=>{if(!value.trim()||confirm('เริ่มเรื่องใหม่และทิ้งข้อความที่ยังไม่ได้ส่งไหม?'))void task(p.fresh)};
 return <main className={'river'+(intro?' welcome':'')} ref={root}>
 <header>
 <button aria-label={p.home?'เมนู':'หน้าหลัก'} onClick={p.home?()=>setSheet('menu'):p.back}>{p.home?<Menu/>:<ArrowLeft/>}</button>
 <strong>{!intro&&<img src="/images/deung-sati-selfie.webp" alt=""/>}ดึงสติ</strong>
 <button aria-label="สมุดของฉัน" onClick={()=>safe&&latest?setSheet('journal'):journal('')}><NotebookPen/></button>
 </header>
 {intro?<div className="r-start">
 <figure role="img" aria-label="น้องดึงสติริมลำธาร"/>
 <h1>วันนี้ใจเป็นยังไงบ้าง</h1><p>เล่าได้เลยนะ ไม่ต้องเรียบเรียงให้ดี</p>
 {all.length?<><button className="r-row" onClick={p.resume}><History/>กลับไปคุยเรื่องล่าสุด<ChevronRight/></button>
 <button className="r-row" onClick={start} disabled={p.busy||pending}><MessageCirclePlus/>เริ่มเรื่องใหม่<ChevronRight/></button></>:
 <><small>ถ้ายังเริ่มไม่ถูก ลองเลือกสักประโยค</small>
 {['น้อยใจเขา แต่ไม่รู้จะพูดยังไง','งานจบแล้ว แต่ใจยังคิดวน'].map((s,i)=><button key={s} className="r-row" onClick={()=>fill(s)}>{i?<Moon/>:<Heart/>}{s}<ChevronRight/></button>)}</>}
 </div>:<div className="r-log" ref={log} role="log" aria-label="บทสนทนา">
 {all.map(m=><div key={m.id} className={m.role==='user'?'r-user':'r-ai'}>{m.text||(p.busy?'กำลังฟังอยู่…':'ข้อความไม่สมบูรณ์')}</div>)}
 {last?.hasError&&latest&&<button onClick={()=>fill(latest)}>แก้ข้อความแล้วลองส่งใหม่</button>}
 {safe&&<>
 {!expl&&hasContext&&<button className="r-link" onClick={()=>fill('ช่วยอธิบายความรู้สึกนี้ผ่านจิตวิทยา สมอง และอุปมาเรื่องแรงใจ แล้วช่วยแยกสิ่งที่รู้กับสิ่งที่คิด')}><Leaf/>ขอให้ช่วยอธิบายความรู้สึก ›</button>}
 {expl&&<button className="r-link" onClick={()=>setSheet('info')}><Leaf/>ทำไมเราถึงรู้สึกแบบนี้?<ChevronRight/></button>}
 {(n.learning||n.action)?<button className="r-link" onClick={()=>setSheet('journal')}>เก็บบทเรียนนี้ไว้ในสมุด ›</button>:<button className="r-link" onClick={()=>setSheet('guide')}>อยากให้ช่วยอีกแบบ ›</button>}
 </>}
 </div>}
 {(issue||p.error)&&<div role="alert">{issue||p.error}<button onClick={()=>{setIssue('');p.reload()}}>ลองอีกครั้ง</button></div>}
 {(!p.ready||exhausted)&&<BetaTrialNotice compact/>}
 <form onSubmit={e=>{e.preventDefault();if(!locked&&value.trim()){p.send(value.trim());setValue('')}}}>
 <textarea ref={input} value={value} onChange={e=>setValue(e.target.value)} aria-label="ข้อความ" placeholder={p.home&&all.length?'คุยต่อจากเรื่องล่าสุด…':'เขียนเรื่องในใจ…'} rows={1} maxLength={6000}/>
 <button aria-label="ส่ง" disabled={locked||!value.trim()}><ArrowUp/></button>
 </form>
 <footer>แชทกับ AI · อาจเข้าใจคลาดเคลื่อนได้</footer>
 {sheet&&<dialog ref={modal} className="river-sheet" onCancel={()=>setSheet(null)} aria-label="ตัวเลือกดึงสติ">
 <button aria-label="ปิด" className="r-close" onClick={()=>setSheet(null)}><X/></button>
 {sheet==='menu'&&<><h2>พื้นที่ของฉัน</h2>
 <button disabled={p.busy} onClick={()=>void task(p.history)}>ประวัติแชท</button>
 <button onClick={()=>{setSheet(null);p.loops()}}>ลูปที่เคยบันทึก</button>
 <button onClick={()=>{setSheet(null);p.phase()}}>ห้องน้องดึงสติ</button>
 <button onClick={()=>{setSheet(null);p.menu()}}>บัญชีและความช่วยเหลือ</button><BetaTrialNotice/></>}
 {sheet==='info'&&<><h2>ลองฟังใจอีกนิด</h2><p>{n.psychology||'ลองดูว่ามุมไหนตรงกับเรานะ'}</p>
 {[[n.brain,'สมองกับความรู้สึก'],[n.energy,'ลองมองผ่านพลังงาน · อุปมา'],[n.reality,'แยกสิ่งที่รู้กับสิ่งที่ใจเติม']].map(([v,l])=>v&&<details key={l}><summary>{l}</summary><p>{v}</p></details>)}
 <button onClick={()=>setSheet('guide')}>อยากลองฝึกดู ›</button><button className="r-solid" onClick={()=>setSheet(null)}>กลับไปเล่าต่อ</button></>}
 {sheet==='guide'&&<><h2>ตอนนี้อยากได้อะไร</h2>{n.tool&&<p>{n.tool}<br/>{n.practice}</p>}
 {['ขอเล่าต่อ ช่วยฟังก่อนนะ','ช่วยแยกเรื่องจริงกับสิ่งที่ฉันคิด','ฉันกำลังวนลูปอะไรอยู่','ช่วยคิดทางออกที่ทำได้จริง',n.tool?'พาฉันฝึก '+n.tool+' ทีละขั้น':'พาฉันฝึกทีละขั้น','ช่วยซ้อมคุยกับฉันหน่อย','ฉันลองทำแล้ว อยากทบทวนผล'].map(s=><button key={s} onClick={()=>choose(s)}>{s}</button>)}
 <small>เลือกเพื่อใส่ในช่องพิมพ์ แก้ไขได้ก่อนส่ง</small></>}
 {sheet==='journal'&&<><h2>บทเรียนของฉัน</h2><p>อยากเก็บอะไรจากวันนี้ไว้บ้าง? ขอบคุณตัวเองได้ถ้าพร้อม หรือข้ามไปก่อนก็ได้</p>
 <p>ก้าวถัดไปของเราตรงกับความจริงและดูแลทั้งเราและคนอื่นยังไงบ้าง?</p>
 <button className="r-solid" onClick={()=>journal(noteText(n)||latest||'')}>ตรวจและแก้ร่างก่อนเก็บ</button>
 <button onClick={()=>setSheet('guide')}>ฝึกต่อหรือทบทวนผล</button>
 <button onClick={()=>journal('')}>เปิดสมุดของฉัน</button>
 <button onClick={()=>choose('ช่วยทบทวนบทเรียนและสิ่งที่ฉันอยากลองทำ โดยใช้เฉพาะเรื่องที่ฉันเล่า')}>ขอให้ช่วยทบทวนก่อน</button></>}
 </dialog>}
 {book!==null&&currentUser&&<Notebook ownerId={currentUser.id} draft={book} onClose={()=>setBook(null)}/>}
 </main>
}
