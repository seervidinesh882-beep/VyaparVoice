export type TransactionKind = 'credit' | 'payment' | 'sale' | 'expense' | 'supplier_payment';
export type TransactionStatus = 'posted' | 'pending' | 'void';

export type Customer = {
  id: string;
  name: string;
  phone: string;
  openingBalance: number;
  createdAt: string;
  aliases?: string[];
  balance?: number;
};

export type Transaction = {
  id: string;
  customerId: string | null;
  name: string;
  amount: number;
  kind: TransactionKind;
  description: string;
  status: TransactionStatus;
  source: 'manual' | 'voice' | 'import';
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
  voidReason?: string;
};

export type VoiceDraft = {
  name: string;
  amount: number;
  kind: TransactionKind;
  note: string;
  status: 'pending';
  source: 'voice';
};

export type VoiceUnderstanding = {
  transcript: string;
  languageCode: string;
  languageProbability: number | null;
  isBusinessTransaction: boolean;
  draft: VoiceDraft | null;
  confidence: number;
  missingFields: string[];
  clarificationQuestion: string;
  provider: string;
  customerMatch?: { status: 'matched' | 'ambiguous' | 'unmatched'; customerId?: string; canonicalName?: string; candidates?: string[] };
};

export type VoiceStatus = {
  configured: boolean;
  provider: string;
  speechModel: string;
  speechMode: string;
  interpretationModel: string;
  supportedLanguages: string[];
  maximumClipSeconds: number;
  note: string;
};

export type Bootstrap = {
  shop: { id: string; name: string; currency: string; timezone: string };
  customers: Customer[];
  transactions: Transaction[];
  summary: Record<string, number | string>;
  storage: string;
};

const API_BASE = (import.meta as any).env?.VITE_API_BASE_URL || 'http://localhost:4100/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `API request failed (${response.status})`);
  return body as T;
}

export const api = {
  bootstrap: () => request<Bootstrap>('/bootstrap'),
  createTransaction: (payload: {
    name: string; amount: number; kind: TransactionKind; note: string;
    status: TransactionStatus; source: 'manual' | 'voice'; idempotencyKey: string;
  }) => request<Transaction>('/transactions', { method: 'POST', body: JSON.stringify(payload) }),
  confirmTransaction: (id: string) => request<Transaction>(`/transactions/${encodeURIComponent(id)}/confirm`, { method: 'PATCH', body: '{}' }),
  voidTransaction: (id: string, reason = 'Voided by shop owner') => request<Transaction>(`/transactions/${encodeURIComponent(id)}/void`, { method: 'POST', body: JSON.stringify({ reason }) }),
  createCustomer: (payload: { name: string; phone: string; openingBalance: number }) => request<Customer>('/customers', { method: 'POST', body: JSON.stringify(payload) }),
  mergeCustomer: (sourceCustomerId: string, targetCustomerId: string) => request<{ customer: Customer; mergedCustomerName: string; movedTransactions: number }>(`/customers/${encodeURIComponent(sourceCustomerId)}/merge`, { method: 'POST', body: JSON.stringify({ targetCustomerId }) }),
  resetDemo: () => request<{ ok: boolean; message: string }>('/demo/reset', { method: 'POST', body: '{}' }),
  voiceStatus: () => request<VoiceStatus>('/voice/status'),
  voiceUnderstand: async (audio: Blob) => {
    const response = await fetch(`${API_BASE}/voice/understand`, {
      method: 'POST',
      headers: { 'Content-Type': audio.type || 'audio/webm' },
      body: audio,
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `Voice AI request failed (${response.status})`);
    return body as VoiceUnderstanding;
  },
};
