export type RationalScore = { numerator: string; denominator: string };
type R = RationalScore;
const B = BigInt;
export function normalizeFraction(n: bigint, d = B(1)): R {
  if (!d) throw Error("Mẫu số bằng 0");
  if (d < B(0)) { n = -n; d = -d; }
  let a = n < B(0) ? -n : n, b = d;
  while (b) [a,b] = [b,a%b];
  return { numerator: String(n/a), denominator: String(d/a) };
}
export const zero = normalizeFraction(B(0));
export function reduceFraction(r:R) {
  if (!/^-?\d{1,512}$/.test(r.numerator) || !/^\d{1,512}$/.test(r.denominator)) throw Error("Điểm không hợp lệ");
  return normalizeFraction(B(r.numerator),B(r.denominator));
}
export function parseDecimalToFraction(input:string) {
  const s = input.trim().replace(",",".");
  if (s.length > 64 || !/^-?\d+(\.\d+)?$/.test(s)) throw Error("Điểm không hợp lệ");
  return normalizeFraction(B(s.replace(".","")), B(10)**B(s.split(".")[1]?.length ?? 0));
}
const n=(r:R)=>B(r.numerator), d=(r:R)=>B(r.denominator);
export const addFractions=(a:R,b:R)=>normalizeFraction(n(a)*d(b)+n(b)*d(a),d(a)*d(b));
export const subtractFractions=(a:R,b:R)=>normalizeFraction(n(a)*d(b)-n(b)*d(a),d(a)*d(b));
export const multiplyFractions=(a:R,b:R)=>normalizeFraction(n(a)*n(b),d(a)*d(b));
export const divideFractions=(a:R,b:R)=>normalizeFraction(n(a)*d(b),d(a)*n(b));
export const compareFractions=(a:R,b:R)=>Math.sign(Number(n(subtractFractions(a,b))));
export const sumFractions=(values:R[])=>values.reduce(addFractions,zero);
export const validateTotalScore=(values:R[],total:R)=>values.every(v=>n(v)>B(0)&&d(v)>B(0)) && !compareFractions(sumFractions(values),total);
export function formatFractionAsDecimal(r:R, digits=2) {
  const abs=n(r)<B(0)?-n(r):n(r);
  const units=(abs*B(10)**B(digits)*B(2)+d(r))/(B(2)*d(r));
  const s=String(units).padStart(digits+1,"0");
  return (units && n(r)<B(0)?"-":"")+(digits?(s.slice(0,-digits)+"."+s.slice(-digits)).replace(/\.?0+$/,""):s);
}
export type ScoreSettings={exactScore?:R; scoreTarget?:string; locked?:boolean; weight?:string};
export function questionScore(q:ScoreSettings & {points:number}) {
  return q.exactScore ? reduceFraction(q.exactScore) : parseDecimalToFraction(String(q.points));
}
export function distributeScores(total:R,items:(ScoreSettings & {points:number})[]) {
  const rest=subtractFractions(total,sumFractions(items.filter(i=>i.locked).map(questionScore)));
  const weights=items.map(i=>i.locked?zero:parseDecimalToFraction(i.weight||"1"));
  const sum=sumFractions(weights);
  const scores=items.map((i,k)=>i.locked?questionScore(i):multiplyFractions(rest,divideFractions(weights[k],sum)));
  if(!validateTotalScore(scores,total)||weights.some(w=>n(w)<B(0))) throw Error("Kiểm tra điểm khóa và trọng số");
  return scores;
}
export function calculateAttemptScore(rows:{maximum:R; correct:boolean}[]) {
  return sumFractions(rows.map(r=>r.correct?r.maximum:zero));
}
export function officialScore(scores:R[],method:string) {
  if(!scores.length) throw Error("Thiếu lượt làm");
  if(method==="average") return divideFractions(sumFractions(scores),normalizeFraction(B(scores.length)));
  if(method==="latest") return scores[scores.length-1];
  if(method==="first") return scores[0];
  return scores.reduce((a,b)=>compareFractions(a,b)>=0?a:b);
}
export const storedScore=(exact:R|null|undefined,legacy:number)=>exact?reduceFraction(exact):parseDecimalToFraction(String(legacy??0));
