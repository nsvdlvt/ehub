"use client";
import {useRouter} from "next/navigation";
import {
  ArrowLeft, Award, BookOpen, CalendarDays, ChartNoAxesColumn, Check, ChevronDown,
  ChevronRight, CircleCheck, CircleMinus, CircleX, ClipboardList, Clock3, ExternalLink,
  FileText, History, Lightbulb, X,
} from "lucide-react";
import Link from "next/link";
import {useState} from "react";
import {RichTextRenderer as Rich} from "@/components/shared/rich-text-renderer";
import type {RichTextDoc} from "@/types/database";

export type ReviewRow={
 id:string; prompt:RichTextDoc; text:string; group?:{id:string; title:string; instructions:string; passage_content:RichTextDoc; passage_text:string};
 options:{id:string; doc:RichTextDoc; text:string; chosen:boolean; correct:boolean}[];
 order:string[]; response:string; keyText:string; correct:boolean; answered:boolean; points:string; maximum:string;
 explanation?:RichTextDoc; video?:string;
};
export function reviewRows(rows:ReviewRow[],order:string[],original:boolean,statusVisible:boolean){
 const rank=new Map(order.map((id,i)=>[id,i]));
 return (original?rows:[...rows].sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity))).map(q=>{
   const opts=original||!q.order.length?q.options:[...q.options].sort((a,b)=>(q.order.includes(a.id)?q.order.indexOf(a.id):Infinity)-(q.order.includes(b.id)?q.order.indexOf(b.id):Infinity));
   const labels=(field:"correct"|"chosen")=>opts.map((o,i)=>o[field]?String.fromCharCode(65+i):"").filter(Boolean).join(", ");
   const chosen=labels("chosen")||q.response;
   return {...q,opts,chosen,keyLabel:labels("correct")||q.keyText,status:!statusVisible?3:!q.answered?2:q.correct?0:1};
 });
}
function Toggle({on, change, label}:{on:boolean;change:()=>void;label:string}) {
  return <button type="button" role="switch" aria-label={label} aria-checked={on} onClick={change}
    className={"flex h-6 w-11 shrink-0 items-center rounded-full p-1 transition-colors "+(on?"bg-blue-600":"bg-slate-300")}>
    <span className={"size-4 rounded-full bg-white shadow-sm transition-transform "+(on?"translate-x-5":"")}/>
  </button>;
}

const states = [
  {name:"Đúng", icon:CircleCheck, style:"text-emerald-700 bg-emerald-50"},
  {name:"Sai", icon:CircleX, style:"text-rose-700 bg-rose-50"},
  {name:"Chưa làm", icon:CircleMinus, style:"text-slate-600 bg-slate-100"},
];

function Status({value, compact=false}:{value:number;compact?:boolean}) {
  const state = states[value];
  if (!state) return null;
  const Icon = state.icon;
  return <span className={"inline-flex items-center justify-center gap-1 rounded-full text-xs font-semibold "+state.style+(compact?" size-6":" px-2 py-1")}>
    <Icon size={15}/><span className={compact?"sr-only":""}>{state.name}</span>
  </span>;
}

export function ResultView({timeline,selected,title,back,score,badge,elapsed,date,attempts,active,rows,order,solutions,links,student,statusVisible,keysVisible}:{
 timeline?:{time:string;label:string}[];selected?:string;
 statusVisible:boolean;keysVisible:boolean;title:string;back:string;score:string;badge:string;elapsed:string;date:string;attempts:{id:string;number:number;href:string}[];active:string;
 rows:ReviewRow[];order:string[];solutions:boolean;links:{href:string;label:string}[];student?:string
}){
 const router=useRouter();
 const [history,setHistory]=useState(false);
 const [drawer,setDrawer]=useState(false);
 const [original,setOriginal]=useState(false);
 const [show,setShow]=useState(false);
 const [focus,setFocus]=useState("");
 const list=reviewRows(rows,order,original,statusVisible);
 const [filter,setFilter]=useState<number|null>(null);
 const [earned,total]=score.split(" / ");
 const counts=states.map((_,i)=>list.filter(q=>q.status===i).length);
 const sheetGrid="grid grid-cols-[28px_1fr_1.15fr_1.4fr_1.2fr] items-center text-center";
 const seen=new Set<string>();
 return <div data-workspace-panel className="flex h-full min-h-0 flex-col overflow-hidden bg-white text-sm text-slate-800 [color-scheme:light] [&_button]:cursor-pointer [&_button:focus-visible]:outline-blue-500">
   <header className="flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 px-3 sm:px-5">
     <Link href={back} aria-label="Quay lại bài tập" className="flex shrink-0 items-center gap-2 font-medium text-slate-500 hover:text-blue-700">
       <ArrowLeft size={17}/><span className="hidden sm:inline">Bài tập</span>
     </Link>
     <ChevronRight size={15} className="hidden shrink-0 text-slate-400 sm:block"/>
     <h1 className="mr-auto truncate font-semibold" title={title}>{title}{student&&" · "+student}</h1>
     {solutions&&rows.length>0&&<div className="flex shrink-0 items-center gap-2 text-xs font-medium sm:text-sm">
       <Lightbulb size={17} className="hidden text-amber-600 sm:block"/>Lời giải
       <Toggle label="Lời giải" on={show} change={()=>setShow(!show)}/>
     </div>}
     {rows.length>0&&<button className="shrink-0 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white md:hidden"
       onClick={()=>setDrawer(!drawer)} aria-expanded={drawer}>{drawer?"Đóng":"Kết quả"}</button>}
   </header>
   <div className={"relative grid min-h-0 flex-1 grid-rows-1 bg-[#f5f7fb] "+(rows.length?"md:grid-cols-[minmax(0,1fr)_clamp(300px,20%,340px)]":"place-items-center p-3")}>
     {rows.length>0&&<div aria-label="Xem lại đề bài" role="region" className="ehub-scroll min-w-0 overflow-y-auto">
       <div className="sticky top-0 z-10 flex h-14 items-center justify-center gap-3 border-b border-slate-200 bg-[#f5f7fb]/95 text-[13px] font-medium backdrop-blur">
         <button onClick={()=>setOriginal(false)} className={original?"text-slate-500":"font-semibold text-blue-700"}>Đề học sinh làm</button>
         <Toggle on={original} change={()=>setOriginal(!original)} label="Đề gốc"/>
         <button onClick={()=>setOriginal(true)} className={original?"font-semibold text-blue-700":"text-slate-500"}>Đề gốc</button>
       </div>
       <div className="space-y-3 p-2 text-[15px] leading-relaxed [overflow-wrap:anywhere] sm:p-4">
         {show&&links.map(l=><a className="flex items-center gap-2 rounded-xl border border-blue-100 bg-white p-3 text-sm font-medium text-blue-700 hover:underline" key={l.href} href={l.href} target="_blank" rel="noreferrer"><FileText size={17}/>{l.label}<ExternalLink className="ml-auto" size={15}/></a>)}
         {list.map((q,i)=>{
           const group=q.group&&!seen.has(q.group.id)?q.group:null;
           if(group) seen.add(group.id);
           return <div key={q.id}>
             {group&&<div className="mb-3 whitespace-pre-wrap rounded-xl border border-slate-200 bg-white p-4">
               <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-blue-700"><BookOpen size={17}/>{group.title||"Đề bài chung"}</h2>
               {group.instructions&&<p className="mb-2 font-medium">{group.instructions}</p>}
               <Rich doc={group.passage_content} fallbackText={group.passage_text}/>
             </div>}
             <section id={"question-"+q.id} className={"scroll-mt-[68px] rounded-xl border bg-white p-3 shadow-[0_2px_4px_#192b4a05] sm:p-4 "+(focus===q.id?"border-blue-400 ring-2 ring-blue-100":"border-slate-200")}>
               <div className="mb-2 flex items-center gap-3">
                 <h2 className="font-bold text-blue-700">Câu {i+1}</h2>
                 <Status value={q.status}/>
                 {statusVisible&&<span className="ml-auto text-xs font-medium tabular-nums text-slate-500" title={"Tối đa "+q.maximum}>{q.points} điểm</span>}
               </div>
               <Rich className="font-medium" doc={q.prompt} fallbackText={q.text}/>
               {q.opts.map((o,k)=>{
                 const marked=o.chosen&&keysVisible&&statusVisible;
                 const border=marked?(o.correct?"border-emerald-500":"border-rose-500"):o.chosen?"border-blue-400":"border-slate-200";
                 const label=marked?(o.correct?"bg-emerald-600 text-white":"bg-rose-600 text-white"):o.chosen?"bg-blue-100 text-blue-800":"bg-slate-100 text-slate-600";
                 return <div key={o.id} className={"relative mt-2 flex min-h-11 overflow-hidden rounded-lg border "+border}>
                   <b className={"grid w-11 shrink-0 place-items-center text-sm "+label}>{String.fromCharCode(65+k)}{o.chosen&&<span className="sr-only"> đã chọn</span>}</b>
                   <Rich className="min-w-0 self-center py-2 pl-3 pr-11" doc={o.doc} fallbackText={o.text}/>
                   {o.correct?<span className="absolute bottom-0 right-0 size-10 bg-emerald-600 text-white [clip-path:polygon(100%_0,100%_100%,0_100%)]">
                     <Check className="absolute right-0.5 bottom-0.5" size={16} strokeWidth={3}/><span className="sr-only">Đáp án đúng</span>
                   </span>:marked?<X aria-label="Chọn sai" className="absolute right-3 top-1/2 -translate-y-1/2 text-rose-600" size={18}/>:null}
                 </div>;
               })}
               {q.response&&<p className="mt-2">Bạn trả lời · {q.response}</p>}
               {q.keyText&&<p className="font-medium text-emerald-700">Đáp án · {q.keyText}</p>}
               {show&&(q.explanation||q.video)&&<div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
                 <h3 className="mb-1 flex items-center gap-2 font-semibold text-amber-900"><Lightbulb size={16}/>Giải thích</h3>
                 {q.explanation&&<Rich doc={q.explanation}/>}
                 {q.video&&<a className="block text-blue-700 underline" href={q.video} target="_blank" rel="noreferrer">Video lời giải</a>}
               </div>}
             </section>
           </div>;
         })}
       </div>
     </div>}
     <aside className={"min-h-0 w-full flex-col border-slate-200 bg-white text-[13px] "+(!rows.length?"flex max-h-full max-w-md rounded-2xl border shadow-sm":drawer?"absolute inset-0 z-20 flex md:static md:border-l":"hidden border-l md:flex")}>
       <div className="shrink-0 px-4 pt-4">
         <div className="relative">
           <select className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-slate-200 bg-slate-50 pl-3 pr-8 font-semibold outline-blue-500" aria-label="Lần làm bài" value={active}
             onChange={event=>{const attempt=attempts.find(a=>a.id===event.target.value);if(attempt) router.push(attempt.href)}}>
             {attempts.map(a=><option key={a.id} value={a.id}>Lần làm bài {a.number}{a.id===selected?" · Lấy điểm":""}</option>)}
           </select>
           <ChevronDown size={16} className="pointer-events-none absolute top-3 right-3 text-slate-500"/>
         </div>
         {timeline&&<div className="mt-2 flex border-b border-slate-200">
           {["Kết quả","Lịch sử"].map((label,index)=><button key={label} aria-pressed={history===Boolean(index)}
             className={"flex flex-1 items-center justify-center gap-2 border-b-2 py-3 font-semibold "+(history===Boolean(index)?"border-blue-600 text-blue-700":"border-transparent text-slate-500 hover:text-blue-700")}
             onClick={()=>setHistory(Boolean(index))}>{index?<History size={16}/>:<ChartNoAxesColumn size={16}/>}{label}</button>)}
         </div>}
       </div>
       {history?<div key="history" className="ehub-scroll overflow-auto p-5">
         <h2 className="mb-5 text-sm font-semibold">Lịch sử làm bài</h2>
         <ol className="ml-2">{timeline?.map((event,i)=><li key={i} className="relative border-l border-slate-200 pb-6 pl-5 last:border-transparent">
           <span className="absolute -left-[5px] top-1 size-[9px] rounded-full bg-blue-600 ring-4 ring-blue-50"/>
           <time className="text-xs font-semibold tabular-nums text-blue-700">{event.time}</time>
           <p className="mt-1 text-slate-700">{event.label}</p>
         </li>)}</ol>
       </div>:<div key="summary" className="ehub-scroll overflow-auto p-4 tabular-nums">
         <div className="overflow-hidden rounded-xl border border-slate-200">
           <div className="relative isolate overflow-hidden bg-linear-to-br from-blue-500 via-blue-600 to-indigo-700 px-4 py-4 text-white">
             <div aria-hidden className="absolute -right-10 -bottom-20 -z-10 size-44 rounded-full border-[20px] border-white/10 ring-[18px] ring-white/5"/>
             <div className="flex items-center justify-between text-xs font-medium">
               <span className="flex items-center gap-1.5"><Award size={16}/>{total?"Điểm bài làm":"Trạng thái"}</span>
               {badge&&<span className="rounded-full bg-white/20 px-2 py-1">{badge}</span>}
             </div>
             <p className="mt-2 flex items-baseline gap-2 text-3xl font-bold tracking-tight">{earned}{total&&<span className="text-lg font-medium text-blue-100">/ {total}</span>}</p>
           </div>
           <dl className="space-y-2.5 p-3 text-xs">
             <div className="flex justify-between gap-1"><dt className="flex items-center gap-2 text-slate-500"><Clock3 size={15}/>Thời gian</dt><dd className="font-semibold">{elapsed}</dd></div>
             <div className="flex justify-between gap-1"><dt className="flex items-center gap-2 text-slate-500"><CalendarDays size={15}/>Nộp lúc</dt><dd className="font-semibold">{date}</dd></div>
           </dl>
         </div>
         {list.length>0&&<>
           <div className="mt-5 mb-3 flex items-center justify-between">
             <h2 className="flex items-center gap-2 text-sm font-bold"><ClipboardList size={16} className="text-blue-600"/>Phiếu bài làm</h2>
             {filter!==null?<button className="text-xs font-semibold text-blue-700" onClick={()=>setFilter(null)}>Tất cả ({list.length})</button>:<span className="text-xs text-slate-500">{list.length} câu</span>}
           </div>
           {statusVisible&&<div className="mb-3 grid grid-cols-3 gap-2">
             {states.map(({name,style},i)=><button key={name} aria-pressed={filter===i} disabled={!counts[i]}
               onClick={()=>setFilter(filter===i?null:i)}
               className={"rounded-lg py-2 text-xs font-medium transition hover:brightness-95 disabled:cursor-default "+style+(filter===i?" ring-1 ring-current":"")}>
               <strong className="mb-0.5 block text-lg leading-5">{counts[i]}</strong>{name}
             </button>)}
           </div>}
           <div className={sheetGrid+" sticky -top-4 z-10 rounded-md bg-slate-100 py-2.5 text-xs font-semibold text-slate-600"}>
             <span/><span>Câu</span><span>Chọn</span><span>{keysVisible?"Đáp án":""}</span><span>{statusVisible?"Điểm":""}</span>
           </div>
           {list.map((q,i)=>(filter===null||q.status===filter)&&<button key={q.id} aria-current={focus===q.id?"true":undefined}
             className={sheetGrid+" min-h-10 w-full border-b border-slate-100 py-1.5 text-[13px] [overflow-wrap:anywhere] hover:bg-blue-50 "+(focus===q.id?"bg-blue-50 text-blue-800":"")}
             onClick={()=>{setDrawer(false);setFocus(q.id);document.getElementById("question-"+q.id)?.scrollIntoView({block:"start"});}}>
             <span><Status value={q.status} compact/></span><span>{i+1}</span>
             <span className={q.status===1?"font-semibold text-rose-700":q.status===0?"font-semibold text-emerald-700":"font-medium"}>{q.chosen||"–"}</span>
             <span className="font-semibold">{q.keyLabel}</span><span title={"Tối đa "+q.maximum}>{q.points}</span>
           </button>)}
         </>}
       </div>}
     </aside>
   </div>
 </div>;
}
