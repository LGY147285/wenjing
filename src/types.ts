export type QuestionType = 'single' | 'multiple' | 'truefalse' | 'fill' | 'solution';
export type Difficulty = '基础' | '中档' | '提高';

export interface WorkbookInfo {
  ready: boolean;
  bytes: number;
  url: string;
  downloadUrl: string;
}

export interface ExamOption {
  label: string;
  text: string;
}

export interface KnowledgePoint {
  name: string;
  summary: string;
  keywords: string[];
}

export interface ApproachStep {
  title: string;
  detail: string;
  keywords: string[];
}

export interface Pitfall {
  title: string;
  detail: string;
}

export interface Question {
  id: string;
  number: number;
  type: QuestionType;
  stem: string;
  options: ExamOption[];
  answer: string;
  acceptableAnswers: string[];
  explanation: string;
  knowledgePoints: KnowledgePoint[];
  approach: ApproachStep[];
  pitfalls: Pitfall[];
  check: string;
  difficulty: Difficulty;
  estimatedMinutes: number;
  points: number;
  answerPending?: boolean;
}

export interface Exam {
  id: string;
  title: string;
  subject: string;
  grade: string;
  description: string;
  durationMinutes: number;
  totalPoints: number;
  questions: Question[];
  source: 'sample' | 'upload' | 'ai' | 'rule';
  createdAt: string;
  updatedAt: string;
}

export interface ExamSummary {
  id: string;
  title: string;
  subject: string;
  grade: string;
  description: string;
  durationMinutes: number;
  totalPoints: number;
  questionCount: number;
  knowledgePointCount: number;
  source: Exam['source'];
  createdAt: string;
  updatedAt: string;
  hasWorkbook: boolean;
  workbookBytes?: number;
}

export interface AISettingsStatus {
  configured: boolean;
  provider: 'deepseek' | 'openai' | 'custom' | '';
  baseUrl: string;
  model: string;
  keyHint: string;
  hasKey: boolean;
  visionModel: string;
}

export interface ImportExtractResponse {
  exam: Exam;
  mode: 'ai' | 'rule';
  warnings: string[];
}

export interface AIEvaluation {
  summary: string;
  knowledgeAssessment: { name: string; level: string; evidence: string }[];
  thinkingAssessment: string;
  strengths: string[];
  gaps: string[];
  suggestions: string[];
  encouragement: string;
}

export interface AIReport {
  headline: string;
  overall: string;
  strengths: string[];
  patterns: string[];
  priorities: { title: string; why: string; action: string }[];
  reviewPlan: { when: string; task: string; minutes: number }[];
  closing: string;
}


export interface ExamDetail extends Exam, ExamSummary {
  workbook: WorkbookInfo;
}

export interface ExtractedFile {
  kind: 'pdf' | 'docx' | 'text' | 'html' | 'image';
  fileName: string;
  text: string;
  chars: number;
  pages?: number;
  warning?: string;
}

export interface HealthResponse {
  ok: boolean;
  name: string;
  version: string;
  aiConfigured: boolean;
  time: string;
}
