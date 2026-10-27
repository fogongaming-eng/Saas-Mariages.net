/** Types partages pour le pipeline autonome d'amelioration UX. */

export type UXScore = {
  clicks: number;
  clarity: number;
  feedback: number;
  perf: number;
  coherence: number;
  a11y: number;
  total: number;
};

export type Reflection = {
  id: string;
  area: string;
  friction: string;
  proposal: string;
  score: UXScore;
  critique: string;
  refined: boolean;
};

export type ClineSpec = {
  id: string;
  title: string;
  area: string;
  problem: string;
  solution: string;
  files: string[];
  tests: string[];
  uxScore: number;
  createdAt: string;
};

export type EngineState = {
  area: string;
  currentReflection: Reflection | null;
  reflections: Reflection[];
  spec: ClineSpec | null;
  iterations: number;
  maxIterations: number;
  done: boolean;
};
