import {describe,it,expect} from "vitest";
import {parseDecimalToFraction as parse,distributeScores,calculateAttemptScore,formatFractionAsDecimal as format,validateTotalScore,officialScore,zero,reduceFraction} from "@/features/grading/rational";
import {gradeSingleQuestion} from "@/features/grading/auto-grader";
describe("Exact scoring",()=>{
 for(const [input,count,num,den] of [["10",3,"10","3"],["10",43,"10","43"],["10",64,"5","32"],["10",80,"1","8"],["7.5",43,"15","86"],["100",37,"100","37"]] as const){
   it(input+" / "+count,()=>{
     const total=parse(input);
     const scores=distributeScores(total,Array.from({length:count},()=>({points:1})));
     expect(scores.every(s=>s.numerator===num&&s.denominator===den)).toBe(true);
     expect(validateTotalScore(JSON.parse(JSON.stringify(scores)),total)).toBe(true);
     for(const answer of ["right","wrong",undefined]){
       const earned=calculateAttemptScore(scores.map((maximum,i)=>({maximum,correct:!!gradeSingleQuestion({
         id:String(i),question_type:"single_choice",points:1,answer_key:{},
         options:["wrong","right"].map((id,k)=>({id,order_index:k,is_correct:k===1,match_target:null}))
       },{selected_option_id:answer}).isCorrect})));
       expect(earned).toEqual(answer==="right"?total:zero);
     }
   });
 }
 it("preserves locks, weights and exact averages",()=>{
   const scores=distributeScores(parse("10"),Array.from({length:43},(_,i)=>({points:1,locked:i<2})));
   expect(scores[2]).toEqual({numerator:"8",denominator:"41"});
   expect(distributeScores(parse("9"),[{points:1},{points:1,weight:"2"}])).toEqual([parse("3"),parse("6")]);
   expect(officialScore([scores[2],zero],"average")).toEqual({numerator:"4",denominator:"41"});
   expect(officialScore([scores[2],parse("0.1951")],"highest")).toEqual(scores[2]);
   expect(()=>distributeScores(parse("1"),[{points:1,locked:true},{points:1}])).toThrow();
   expect(()=>reduceFraction({numerator:"1",denominator:"0"})).toThrow();
 });
 it("rounds only on display",()=>{
   const earned=calculateAttemptScore(Array.from({length:45},()=>({maximum:parse("0.15625"),correct:true})));
   expect(format(earned)).toBe("7.03");
   expect(format(earned,5)).toBe("7.03125");
   expect(earned).toEqual({numerator:"225",denominator:"32"});
   expect(format(parse("10"))).toBe("10");
 });
});
