export interface AttemptMetricInput {
  totalScore: number;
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

  const scores = attempts.map((a) => a.totalScore);
  const sum = scores.reduce((acc, s) => acc + s, 0);
  const averageScore = Number((sum / scores.length).toFixed(2));
  const highestScore = Math.max(...scores);
  const lowestScore = Math.min(...scores);
  const completionRate =
    totalAssignedStudents > 0
      ? Math.min(100, Number(((attempts.length / totalAssignedStudents) * 100).toFixed(1)))
      : 100;

  const buckets = {
    "0-49%": 0,
    "50-69%": 0,
    "70-84%": 0,
    "85-100%": 0,
  };

  for (const a of attempts) {
    const pct = a.maxScore > 0 ? (a.totalScore / a.maxScore) * 100 : 0;
    if (pct < 50) buckets["0-49%"] += 1;
    else if (pct < 70) buckets["50-69%"] += 1;
    else if (pct < 85) buckets["70-84%"] += 1;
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
