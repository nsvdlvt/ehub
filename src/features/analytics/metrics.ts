import {type RationalScore,storedScore,officialScore,formatFractionAsDecimal,compareFractions,multiplyFractions,parseDecimalToFraction} from "@/features/grading/rational";
export interface AttemptMetricInput {
  totalScore: number;
  exact?: RationalScore; maximum?:RationalScore; studentId?:string;
  maxScore: number;
}

export interface AssignmentSummaryStats {
  averageScore: number;
  highestScore: number;
  lowestScore: number;
  completionRate: number;
  distribution: Array<{ bucket: string; count: number }>;
}

export function computeAssignmentAnalytics(
  attempts: AttemptMetricInput[],
  totalAssignedStudents: number
): AssignmentSummaryStats {
  if (attempts.length === 0) {
    return {
      averageScore: 0,
      highestScore: 0,
      lowestScore: 0,
      completionRate: 0,
      distribution: [
        { bucket: "0-49%", count: 0 },
        { bucket: "50-69%", count: 0 },
        { bucket: "70-84%", count: 0 },
        { bucket: "85-100%", count: 0 },
      ],
    };
  }

  const scores=attempts.map(a=>storedScore(a.exact,a.totalScore));
  const averageScore=Number(formatFractionAsDecimal(officialScore(scores,"average")));
  const highestScore=Number(formatFractionAsDecimal(officialScore(scores,"highest")));
  const lowestScore=Number(formatFractionAsDecimal(scores.reduce((a,b)=>compareFractions(a,b)<0?a:b)));
  const completed=new Set(attempts.map((a,i)=>a.studentId??i)).size;
  const completionRate =
    totalAssignedStudents > 0
      ? Math.min(100, Number(((completed / totalAssignedStudents) * 100).toFixed(1)))
      : 100;

  const buckets = {
    "0-49%": 0,
    "50-69%": 0,
    "70-84%": 0,
    "85-100%": 0,
  };

  for (const a of attempts) {
    const max=storedScore(a.maximum,a.maxScore);
    const below=(limit:string)=>max.numerator==="0"||compareFractions(storedScore(a.exact,a.totalScore),multiplyFractions(max,parseDecimalToFraction(limit)))<0;
    if (below("0.5")) buckets["0-49%"] += 1;
    else if (below("0.7")) buckets["50-69%"] += 1;
    else if (below("0.85")) buckets["70-84%"] += 1;
    else buckets["85-100%"] += 1;
  }

  return {
    averageScore,
    highestScore,
    lowestScore,
    completionRate,
    distribution: Object.entries(buckets).map(([bucket, count]) => ({ bucket, count })),
  };
}
