"use client";
import {useEffect,useState} from "react";
import {useRouter} from "next/navigation";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";

export function RefreshResults(){
 const router=useRouter();
 useEffect(()=>{
   const timer=setInterval(()=>{if(!document.hidden) router.refresh()},15000);
   return ()=>clearInterval(timer);
 },[router]);
 return null;
}
export function KeyCorrection({aid,qid,options,multiple}:{aid:string;qid:string;options:{id:string;label:string;is_correct:boolean}[];multiple:boolean}){
 const [ids,setIds]=useState(options.filter(o=>o.is_correct).map(o=>o.id));
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 const router=useRouter();
 async function apply(){
   setBusy(true);setMessage("");
   try {
     const db=createSupabaseBrowserClient();
     const args={aid,qid,ids};
     const preview=await db.rpc("correct_exam_key",args);
     if(preview.error) throw preview.error;
     if(!confirm("Sửa đáp án và chấm lại "+preview.data+" lượt đã nộp của phiên bản đề này? Kết quả cũ sẽ được lưu trong lịch sử.")) return;
     const result=await db.rpc("correct_exam_key",{...args,expected:preview.data});
     if(result.error) throw result.error;
     setMessage("Đã cập nhật "+result.data+" lượt làm.");
     router.refresh();
   } catch(err){setMessage((err as Error).message)}
   finally {setBusy(false)}
 }
 return <details className="mt-3"><summary className="cursor-pointer text-primary">Sửa đáp án</summary>
 <fieldset disabled={busy} className="mt-2 flex flex-wrap items-center gap-4">
 {options.map(o=><label key={o.id}><input name={qid} type={multiple?"checkbox":"radio"} checked={ids.includes(o.id)}
 onChange={e=>setIds(!multiple?[o.id]:e.target.checked?[...ids,o.id]:ids.filter(id=>id!==o.id))}/> {o.label}</label>)}
 <button className="rounded bg-primary px-3 py-2 text-primary-foreground" disabled={!ids.length} onClick={apply}>Xem phạm vi chấm lại</button>
 <span role="status">{message}</span></fieldset></details>
}