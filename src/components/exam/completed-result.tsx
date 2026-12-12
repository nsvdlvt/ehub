import {notFound} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {requireStudentUser,requireTeacherUser,canAccessAssignment} from "@/lib/permissions/rbac";
import {canStudentViewCorrectAnswers,canStudentViewScore,canStudentViewExplanations} from "@/features/grading/visibility";
import {storedScore,formatFractionAsDecimal as fmt,officialScore} from "@/features/grading/rational";
import {ResultView,type ReviewRow} from "./result-view";
import type {StudentAnswerPayload,RichTextDoc} from "@/types/database";

type ReviewPayload = {
 events: {event_type:string; occurred_at:string; duration_ms:number|null; submission_mode?:string}[];
 questions: {
   id:string; question_type:string; prompt_json:RichTextDoc; prompt_text:string; points:number;
   reading_groups?:ReviewRow["group"]; video?:string; explanation_json?:RichTextDoc;
   question_options?:{id:string;order_index:number;content_json:RichTextDoc;content_text:string;is_correct:boolean}[];
   answer_key?:{accepted_answers?:string[];boolean_value?:boolean};
   answer_data?:StudentAnswerPayload; answered:boolean; is_correct:boolean;
   maximum_exact?:import("@/features/grading/rational").RationalScore;
   earned_exact?:import("@/features/grading/rational").RationalScore;
   max_points:number; points_awarded:number;
 }[];
};

export async function CompletedResult({id,teacher=false,payload}:{id:string;teacher?:boolean;payload:ReviewPayload}){
 const user=teacher?await requireTeacherUser():await requireStudentUser();
 const db=await createSupabaseServerClient();
 const {data:e}=await db.from("exam_attempts").select("*").eq("id",id).eq("school_id",user.schoolId!).neq("status","in_progress").maybeSingle();
 if(!e || (teacher?!(await canAccessAssignment(user,e.assignment_id)):e.student_id!==user.id)) notFound();
 const {data:a}=await db.from("assignments").select("*").eq("school_id",user.schoolId!).eq("id",e.assignment_id).single();
 if(!a) notFound();
 const score=teacher||canStudentViewScore(a);
 const review=teacher||canStudentViewCorrectAnswers(a);
 const allowed=(field:string)=>review&&(teacher||a.review_permissions?.[field]!==false);
 const solutions=review&&(teacher||canStudentViewExplanations(a));
 const explanations=solutions&&allowed("explanation");
 const status=allowed("status")&&allowed("keys");
 const keysVisible=allowed("keys");
 const chosenVisible=allowed("chosen");
 const {data:history,error}=await db.from("exam_attempts").select("id,attempt_number,earned_exact,total_score").eq("school_id",user.schoolId!).eq("assignment_id",a.id).eq("student_id",e.student_id).neq("status","in_progress").order("attempt_number");
 if(error) throw error;
 const timeline:{time:string;label:string}[]=[];
 const historyVisible=teacher||(score&&a.review_permissions?.history!==false);
 if(historyVisible){
   const events=payload.events;
   const add=(time:string|null,label:string)=>{
     if(time) timeline.push({time:new Date(time).toLocaleTimeString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"}),label});
   };
   add(e.started_at,"Bắt đầu làm bài");
   let automatic=e.status==="auto_submitted";
   const labels:Record<string,string>={
     TAB_HIDDEN:"Rời màn hình làm bài", WINDOW_BLUR:"Cửa sổ mất tiêu điểm",
     TAB_VISIBLE:"Quay lại màn hình làm bài", WINDOW_FOCUS:"Trở lại cửa sổ",
     DISCONNECTED:"Mất kết nối", RECONNECTED:"Khôi phục kết nối"
   };
   for(const event of events){
     if(event.event_type==="ATTEMPT_SUBMITTED"&&event.submission_mode==="auto_submitted") automatic=true;
     const label=labels[event.event_type];
     if(label) add(event.occurred_at,label+(event.duration_ms && event.duration_ms>0?" · "+Math.round(event.duration_ms/1000)+" giây":""));
   }
   add(e.submitted_at,automatic?"Tự động nộp bài":"Nộp bài thành công");
   add(e.graded_at,"Hệ thống hoàn tất chấm điểm");
 }
 const attempts=history.map(h=>({id:h.id,number:h.attempt_number,href:(teacher?"/teacher/grading/":"/student/results/")+h.id}));
 const scores=history.map(h=>storedScore(h.earned_exact,h.total_score));
 const official=officialScore(scores,a.scoring_method);
 const badge=!score?"":a.scoring_method==="average"?"Tính trung bình":history[scores.indexOf(official)]?.id===id?"Lấy điểm":"";
 const selected=score&&a.scoring_method!=="average"?history[scores.indexOf(official)]?.id:undefined;
 const seconds=Math.max(0,e.duration_seconds??Math.floor((Date.parse(e.submitted_at)-Date.parse(e.started_at))/1000));
 const rows:ReviewRow[]=[];
 const links:{href:string;label:string}[]=[];
 if(review&&allowed("questions")){
   for(const q of payload.questions){
     const ans=q;
     const data:StudentAnswerPayload=ans?.answer_data??{};
     const opts:{id:string;order_index:number;content_json:RichTextDoc;content_text:string;is_correct:boolean}[]=q.question_options??[];
     const group=Array.isArray(q.reading_groups)?q.reading_groups[0]:q.reading_groups;
     const max=storedScore(ans?.maximum_exact,ans?.max_points??q.points);
     const video=q.video;
     rows.push({id:q.id,text:q.prompt_text,prompt:q.prompt_json,
       group:group?{id:group.id,title:group.title,instructions:group.instructions,passage_content:group.passage_content,passage_text:group.passage_text}:undefined,
       options:opts.sort((x,y)=>x.order_index-y.order_index).map(o=>({id:o.id,doc:o.content_json,text:o.content_text,correct:keysVisible&&(o.is_correct),
       chosen:chosenVisible&&(q.question_type==="multiple_choice"?!!data.selected_option_ids?.includes(o.id):data.selected_option_id===o.id)})),
       order:e.option_order_map?.[q.id]??[],correct:status&&!!ans?.is_correct,answered:status&&(chosenVisible?Boolean(data.selected_option_id||data.selected_option_ids?.length||data.text_value?.trim()||data.boolean_value!==undefined||data.ordered_option_ids?.length||Object.keys(data.matching_pairs??{}).length):q.answered),
       response:!chosenVisible?"":data.text_value?.trim()||String(data.boolean_value??data.ordered_option_ids?.join(", ")??Object.values(data.matching_pairs??{}).join(", ")),
       keyText:!keysVisible?"":q.answer_key?.accepted_answers?.join(" / ")??String(q.answer_key?.boolean_value??""),
       points:!status?"":fmt(storedScore(ans?.earned_exact,ans?.points_awarded),4),maximum:max.numerator+"/"+max.denominator,
       explanation:explanations&&q.explanation_json?.content?.length?q.explanation_json:undefined,
       video:explanations&&video&&/^https?:\/\//i.test(video)?video:undefined});
   }
 }
 if(rows.length&&solutions&&allowed("solution")&&(teacher||a.solution_visible_to_students)){
   if(/^https?:\/\//i.test(a.solution_video_url)) links.push({href:a.solution_video_url,label:"Video lời giải toàn bài"});
   const {data:files}=await db.from("assignment_files").select("*").eq("assignment_id",a.id).eq("file_role","solution_file");
   for(const f of files??[]){
     const {data}=await db.storage.from(f.storage_bucket).createSignedUrl(f.storage_path,900);
     if(data) links.push({href:data.signedUrl,label:f.file_name});
   }
 }
 const student=teacher?(await db.from("profiles").select("full_name").eq("id",e.student_id).single()).data?.full_name:undefined;
 const code=(await db.from("classes").select("code").eq("id",a.class_id).single()).data?.code??a.class_id;
 return <ResultView key={id} title={a.title} student={student} active={id} timeline={historyVisible?timeline:undefined} selected={selected} attempts={attempts} rows={rows} order={review?e.question_order??[]:[]}
 back={teacher?"/teacher/classes/"+code+"/assignments/"+a.id:"/student/classes/"+code+"/assignments"}
 score={score?fmt(storedScore(e.earned_exact,e.total_score))+" / "+fmt(storedScore(e.maximum_exact,e.max_score)):"Đã nộp bài"}
 badge={badge} elapsed={Math.floor(seconds/60)+" phút "+seconds%60+" giây"}
 date={new Date(e.submitted_at).toLocaleString("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",dateStyle:"short",timeStyle:"short"})}
 statusVisible={status} keysVisible={keysVisible} solutions={explanations||links.length>0} links={links}/>;
}
