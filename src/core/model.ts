export interface MatrixInput {
  name?: string;
  strength?: number;
  parameters: Record<string, string[]>;
  constraints?: ConstraintRule[];
}

export type Selector = Record<string, string | string[]>;

export type ConstraintRule =
  | { exclude: Selector }
  | { require: { if: Selector; then: Selector } };

export interface MatrixParameter {
  name: string;
  values: string[];
}

export interface Matrix {
  name: string;
  strength: number;
  parameters: MatrixParameter[];
  constraints: ConstraintRule[];
}

export interface TestCase {
  id: number;
  values: Record<string, string>;
}

export type CaseInput =
  | { id?: number; values: Record<string, string> }
  | Record<string, string>;

export interface CoverageStats {
  cartesianProduct: number;
  generatedCases: number;
  reductionPercent: number;
  totalValidTuples: number;
  coveredTuples: number;
  coveragePercent: number;
  excludedTuples: number;
}

export interface UncoveredTuple {
  parameters: string[];
  values: string[];
}

export interface InvalidCase {
  index: number;
  reason: string;
}

export interface CoverageCertificate {
  verified: boolean;
  uncoveredTuples: UncoveredTuple[];
  invalidCases: InvalidCase[];
}

export interface GenerationResult {
  name: string;
  strength: number;
  stats: CoverageStats;
  cases: TestCase[];
  certificate?: CoverageCertificate;
}
