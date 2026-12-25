import type {
  AIEvaluation, AIReport, AISettingsStatus, Exam, ExamDetail, ExamSummary, ExtractedFile,
  HealthResponse, ImportExtractResponse
} from './types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ApiError('无法连接本地服务。请确认问径正在运行，然后重试。', 0);
  }
  let payload: any = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    payload = await response.json().catch(() => null);
  } else {
    const text = await response.text().catch(() => '');
    payload = text ? { error: text } : null;
  }
  if (!response.ok) {
    throw new ApiError(payload?.error || `请求失败（${response.status}）。请稍后再试。`, response.status);
  }
  return payload as T;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const api = {
  health: () => request<HealthResponse>('/api/health'),
  listExams: () => request<{ exams: ExamSummary[] }>('/api/exams'),
  getExam: (id: string) => request<{ exam: ExamDetail }>(`/api/exams/${encodeURIComponent(id)}`),
  createExam: (exam: Exam) => request<{ exam: ExamDetail; warnings: string[] }>('/api/exams', json('POST', { exam })),
  updateExam: (id: string, exam: Exam) => request<{ exam: ExamDetail; warnings: string[] }>(`/api/exams/${encodeURIComponent(id)}`, json('PUT', { exam })),
  deleteExam: (id: string) => request<{ ok: true }>(`/api/exams/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  generateWorkbook: (id: string) => request<{ ok: true; bytes: number }>(`/api/exams/${encodeURIComponent(id)}/generate`, { method: 'POST' }),

  getSettings: () => request<AISettingsStatus>('/api/settings'),
  saveSettings: (settings: { provider: string; baseUrl: string; model: string; visionModel: string; apiKey?: string; clearKey?: boolean }) =>
    request<AISettingsStatus>('/api/settings', json('PUT', settings)),
  testSettings: () => request<{ ok: boolean; latencyMs: number; reply: string }>('/api/settings/test', { method: 'POST' }),

  uploadFile: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<ExtractedFile>('/api/import/file', { method: 'POST', body: form });
  },
  extractExam: (payload: { text: string; answerText?: string; meta: { title?: string; subject?: string; grade?: string; durationMinutes?: number } }) =>
    request<ImportExtractResponse>('/api/import/extract', json('POST', payload)),

  evaluateWithAI: (payload: { examId: string; questionId: string; sixQuestions: string[]; userAnswer: string; localSummary?: string }) =>
    request<{ evaluation: AIEvaluation }>('/api/ai/evaluate', json('POST', payload)),
  reportWithAI: (payload: { examId: string; summary: unknown }) =>
    request<{ report: AIReport }>('/api/ai/report', json('POST', payload)),
};
