/** One version of a test: how many visitors saw it, and how many of them ordered. */
export interface Group { visitors: number; orders: number }
export type Sides = 1 | 2;
export type Method = 'holm' | 'bonferroni';
export type Prior = 'jeffreys' | 'uniform' | [number, number];
export type Range = [number, number];

export interface TestOptions { alpha?: number; power?: number; sides?: Sides; versions?: number; correct?: boolean }
export interface PlanOptions extends TestOptions { baseline: number; lift: number }
export interface Plan { perVersion: number[]; total: number; days: number; weeks: number; runDays: number; alphaPerComparison: number }

export declare function normalCdf(z: number): number;
export declare function normalQuantile(p: number): number;
export declare function chiSquareP(chi2: number, df: number): number;
export declare function sampleSize(options: PlanOptions): number;
export declare function plan(options: PlanOptions & { dailyVisitors: number; split?: number[]; minDays?: number }): Plan;
export declare function detectableLift(options: TestOptions & { baseline: number; visitors: number }): number | null;

export interface SplitOptions { split?: number[]; threshold?: number; watch?: number }
export interface SplitResult {
  pValue: number; ok: boolean; status: 'ok' | 'watch' | 'broken' | 'too few';
  chi2: number; df: number; expected: number[]; threshold: number; reliable: boolean;
}
export declare function sampleRatio(visitors: number[], options?: SplitOptions): SplitResult;
export declare function sampleRatio(a: number, b: number, options?: SplitOptions): SplitResult;

export interface Comparison {
  rateA: number; rateB: number; lift: number | null; z: number; pValue: number; exactP: number;
  interval: Range; liftInterval: Range | null;
}
export declare function compare(a: Group, b: Group, options?: { alpha?: number; sides?: Sides }): Comparison;
export declare function compareMany(
  control: Group, versions: Group[], options?: { alpha?: number; sides?: Sides; method?: Method },
): Array<Comparison & { adjustedP: number; significant: boolean }>;
export declare function exactP(a: Group, b: Group, options?: { sides?: Sides }): number;
export declare function adjust(pValues: number[], method?: Method): number[];

export interface Check {
  name: 'split' | 'sample' | 'days' | 'orders';
  status: 'pass' | 'warn' | 'wait' | 'fail' | 'skip';
  message: string;
}
/** The plan the test was started with. `needed` is one number, or one per version. */
export interface TestPlan { needed: number | number[]; split?: number[]; days?: number; minDays?: number; minOrders?: number }
export interface Checked { checks: Check[]; warnings: string[]; progress: number }
export interface Verdict extends Comparison, Checked {
  verdict: 'invalid' | 'keep running' | 'no winner' | 'A wins' | 'B wins';
  reason: string; detectable: number | null;
}
export declare function verdict(a: Group, b: Group, options: TestPlan & { alpha?: number; sides?: Sides; power?: number }): Verdict;
export interface VerdictMany extends Checked {
  /** 'invalid', 'keep running', 'no winner', or the letter of the winner: 'A wins', 'B wins', 'C wins'. */
  verdict: string; reason: string; best: number | null;
  versions: Array<Comparison & { adjustedP: number; significant: boolean }>;
}
export declare function verdictMany(versions: Group[], options: TestPlan & { alpha?: number; sides?: Sides; method?: Method }): VerdictMany;

export interface Chance {
  rate: number; chanceToBeBest: number; chanceToBeatControl: number | null; expectedLoss: number; liftInterval: Range | null;
}
export interface BayesVerdict extends Checked {
  /** 'invalid', 'keep running', 'no winner', or the letter of the winner: 'A wins', 'B wins', 'C wins'. */
  verdict: string; reason: string; versions: Chance[]; best: number; bar: number; falseWinnerRate: number | null;
}
export declare function chanceToWin(versions: Group[], options?: { prior?: Prior; level?: number }): Chance[];
export declare function chanceOfLift(a: Group, b: Group, options?: { lift?: number; difference?: number; prior?: Prior }): number;
export declare function bayesVerdict(versions: Group[], options: TestPlan & { bar?: number; prior?: Prior; level?: number }): BayesVerdict;

export interface WeekRow {
  weeks: number; days: number; visitorsPerVersion: number; detectableLift: number | null;
  band: 'fine' | 'medium' | 'coarse' | 'none';
}
export declare function weeksTable(options: TestOptions & { weeklyVisitors: number; weeklyOrders: number; weeks?: number }): WeekRow[];

export interface Estimate { low: number; measured: number; high: number }
export interface Money {
  monthlyVisitors: number; months: number; ordersPerMonth: Estimate; perMonth: Estimate; total: Estimate;
  chanceOfLoss: number; chanceOfTarget: number | null; assumptions: string[];
}
export declare function moneyImpact(a: Group, b: Group, options: {
  orderValue: number; days?: number; monthlyVisitors?: number; trafficShare?: number;
  months?: number; alpha?: number; target?: number; prior?: Prior;
}): Money;
export declare function programImpact(
  wins: Array<{ month: number; perMonth: number }>,
  options?: { months?: number; discount?: number; lifetime?: number; decay?: number },
): { perMonth: number[]; cumulative: number[]; total: number };

export interface Preset { readonly alpha: number; readonly power: number; readonly bar: number }
export declare const presets: { readonly shop: Preset; readonly strict: Preset };
