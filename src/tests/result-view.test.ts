import {it,expect} from "vitest";
import {reviewRows,type ReviewRow} from "@/components/exam/result-view";
import {resolveStudentResultAccess} from "@/features/grading/exam-policies";
import {computeAssignmentAnalytics} from "@/features/analytics/metrics";
it("maps both orders by stable IDs without altering points or source rows",()=>{
 const doc={type:"doc" as const,content:[]};
 const row:ReviewRow={id:"q1",group:undefined,prompt:doc,text:"",response:"",keyText:"",correct:false,answered:true,points:"0",maximum:"5/32",order:["two","one"],
 options:[{id:"one",doc,text:"",correct:true,chosen:false},{id:"two",doc,text:"",correct:false,chosen:true}]};
 const rows=[row,{...row,id:"q2",answered:false,options:[]}];
 const order=["q2","q1"];
 const shuffled=reviewRows(rows,order,false,true);
 expect(shuffled[0].status).toBe(2);
 expect(shuffled[1]).toMatchObject({id:"q1",chosen:"A",keyLabel:"B",status:1,points:"0"});
 expect(reviewRows(rows,order,true,true)[0]).toMatchObject({id:"q1",chosen:"B",keyLabel:"A",status:1,points:"0"});
 expect(reviewRows(rows,order,true,false)[0].status).toBe(3);
 expect(row.options[0].id).toBe("one");
});
it("respects scheduled and blocked review",()=>{
 const policy={result_release_mode:"after_deadline" as const,due_at:"2026-01-01",student_result_permission:"score_answers_and_explanations" as const};
 expect(resolveStudentResultAccess(policy,new Date("2025-12-31")).canViewScore).toBe(false);
 expect(resolveStudentResultAccess({...policy,prevent_answer_review:true},new Date("2026-01-02"))).toEqual({canViewScore:true,canViewAnswers:false,canViewExplanations:false});
});
it("uses exact analytics before rounding and counts one student once",()=>{
 const stats=computeAssignmentAnalytics([{studentId:"a",totalScore:0.5,maxScore:1,exact:{numerator:"499",denominator:"1000"}},{studentId:"a",totalScore:0,maxScore:1}],2);
 expect(stats.completionRate).toBe(50);
 expect(stats.distribution[0].count).toBe(2);
});
