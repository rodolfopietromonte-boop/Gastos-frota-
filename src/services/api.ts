import type {
  DashboardResponse,
  Fornecedor,
  GlobalFilters,
  HistoricoLotacao,
  Lancamento,
  MetaData,
  SetorDotacao,
  Veiculo,
} from '../types/index.ts';

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Erro HTTP ${res.status}`);
  }
  return data;
}

export function buildFilterParams(filters: GlobalFilters): URLSearchParams {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v) params.set(k, v);
  }
  return params;
}

export const api = {
  getMeta: () => request<MetaData>('/api/meta'),
  createSetor: (payload: { lotacao: string; projeto_atividade: string; descricao_dotacao?: string }) =>
    request<SetorDotacao>('/api/meta/setores', { method: 'POST', body: JSON.stringify(payload) }),

  getDashboard: (filters: GlobalFilters) => {
    const qs = buildFilterParams(filters).toString();
    return request<DashboardResponse>(`/api/dashboard?${qs}`);
  },

  getLancamentos: (filters: GlobalFilters, q = '', somenteAlertas = false) => {
    const params = buildFilterParams(filters);
    if (q.trim()) params.set('q', q.trim());
    if (somenteAlertas) params.set('somente_alertas', '1');
    return request<Lancamento[]>(`/api/lancamentos?${params.toString()}`);
  },

  createLancamento: (payload: Partial<Lancamento>) =>
    request<Lancamento>('/api/lancamentos', { method: 'POST', body: JSON.stringify(payload) }),

  updateLancamento: (id: number, payload: Partial<Lancamento>) =>
    request<Lancamento>(`/api/lancamentos/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),

  pagarLancamento: (id: number, data_pagamento?: string) =>
    request<Lancamento>(`/api/lancamentos/${id}/pagar`, {
      method: 'PATCH',
      body: JSON.stringify({ data_pagamento }),
    }),

  deleteLancamento: (id: number) =>
    request<{ ok: boolean }>(`/api/lancamentos/${id}`, { method: 'DELETE' }),

  getVeiculos: () => request<Veiculo[]>('/api/veiculos'),
  createVeiculo: (payload: Partial<Veiculo>) =>
    request<Veiculo>('/api/veiculos', { method: 'POST', body: JSON.stringify(payload) }),
  updateVeiculo: (id: number, payload: Partial<Veiculo>) =>
    request<Veiculo>(`/api/veiculos/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  transferirVeiculo: (
    id: number,
    payload: { nova_lotacao: string; novo_projeto_atividade: string; motivo: string; data_transferencia?: string },
  ) =>
    request<Veiculo>(`/api/veiculos/${id}/transferir`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getVeiculoHistorico: (id: number) =>
    request<{ veiculo: Veiculo; transferencias: HistoricoLotacao[]; manutencoes: Lancamento[] }>(
      `/api/veiculos/${id}/historico`,
    ),
  deleteVeiculo: (id: number) =>
    request<{ ok: boolean }>(`/api/veiculos/${id}`, { method: 'DELETE' }),

  getFornecedores: () => request<Fornecedor[]>('/api/fornecedores'),
  createFornecedor: (payload: Partial<Fornecedor>) =>
    request<Fornecedor>('/api/fornecedores', { method: 'POST', body: JSON.stringify(payload) }),
  updateFornecedor: (id: number, payload: Partial<Fornecedor>) =>
    request<Fornecedor>(`/api/fornecedores/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteFornecedor: (id: number) =>
    request<{ ok: boolean }>(`/api/fornecedores/${id}`, { method: 'DELETE' }),

  syncExcelBase64: (base64: string, filename: string) =>
    request<{ ok: boolean; mode: string; processados?: number; ajustados?: number; inseridos?: number }>(
      '/api/excel/sync-base64',
      { method: 'POST', body: JSON.stringify({ base64, filename }) },
    ),
};
