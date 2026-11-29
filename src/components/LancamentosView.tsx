import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Edit3,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../services/api.ts';
import type { Fornecedor, Lancamento, MetaData, Veiculo } from '../types/index.ts';
import { formatBRL, formatDateBR } from '../utils/format.ts';

interface LancamentosViewProps {
  lancamentos: Lancamento[];
  meta: MetaData;
  veiculos: Veiculo[];
  fornecedores: Fornecedor[];
  buscaRapida: string;
  somenteAlertas: boolean;
  onBuscaChange: (q: string) => void;
  onSomenteAlertasChange: (v: boolean) => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error' | 'warn') => void;
}

interface FormState {
  id: number | null;
  fornecedor_id: string;
  tipo_despesa: 'Peça' | 'Serviços';
  numero_orcamento: string;
  data_eciga: string;
  identificador_eciga_1: string;
  placa: string;
  lotacao: string;
  projeto_atividade: string;
  valor: string;
  numero_empenho: string;
  situacao_empenho: string;
  numero_nf: string;
  identificador_eciga_2: string;
  data_envio_nf: string;
  status_pagamento: 'Pendente' | 'Pago';
  data_pagamento: string;
  observacoes: string;
}

function makeEmptyForm(meta: MetaData, fornecedores: Fornecedor[]): FormState {
  const firstSetor = meta.setores_dotacoes[0];
  return {
    id: null,
    fornecedor_id: fornecedores[0] ? String(fornecedores[0].id) : '',
    tipo_despesa: 'Peça',
    numero_orcamento: 'NÃO TEM',
    data_eciga: new Date().toISOString().slice(0, 10),
    identificador_eciga_1: '',
    placa: '',
    lotacao: firstSetor?.lotacao || 'Coordenação Geral',
    projeto_atividade: firstSetor?.projeto_atividade || '2302',
    valor: '',
    numero_empenho: '',
    situacao_empenho: 'ESTIMATIVO',
    numero_nf: '',
    identificador_eciga_2: '',
    data_envio_nf: '',
    status_pagamento: 'Pendente',
    data_pagamento: '',
    observacoes: '',
  };
}

export function LancamentosView({
  lancamentos,
  meta,
  veiculos,
  fornecedores,
  buscaRapida,
  somenteAlertas,
  onBuscaChange,
  onSomenteAlertasChange,
  onSaved,
  onToast,
}: LancamentosViewProps) {
  const [form, setForm] = useState<FormState>(() => makeEmptyForm(meta, fornecedores));
  const [saving, setSaving] = useState(false);

  const placasSugeridas = [
    ...new Set([...veiculos.map((v) => v.placa), ...meta.placas_especiais]),
  ].sort();

  const handlePlacaChange = (rawPlaca: string) => {
    const upper = rawPlaca.toUpperCase();
    const matched = veiculos.find((v) => v.placa.toUpperCase() === upper.trim());
    if (matched) {
      setForm((prev) => ({
        ...prev,
        placa: upper,
        lotacao: matched.lotacao,
        projeto_atividade: matched.projeto_atividade,
      }));
    } else {
      setForm((prev) => ({ ...prev, placa: upper }));
    }
  };

  const handleLotacaoChange = (lotacao: string) => {
    const setor = meta.setores_dotacoes.find((s) => s.lotacao === lotacao);
    setForm((prev) => ({
      ...prev,
      lotacao,
      projeto_atividade: setor ? setor.projeto_atividade : prev.projeto_atividade,
    }));
  };

  const resetForm = () => {
    setForm(makeEmptyForm(meta, fornecedores));
  };

  const populateForm = (item: Lancamento, asDuplicate: boolean) => {
    setForm({
      id: asDuplicate ? null : item.id,
      fornecedor_id: String(item.fornecedor_id),
      tipo_despesa: item.tipo_despesa,
      numero_orcamento: item.numero_orcamento || 'NÃO TEM',
      data_eciga: item.data_eciga || '',
      identificador_eciga_1: item.identificador_eciga_1 || '',
      placa: asDuplicate ? '' : item.placa,
      lotacao: item.lotacao,
      projeto_atividade: item.projeto_atividade,
      valor: String(item.valor),
      numero_empenho: item.numero_empenho || '',
      situacao_empenho: item.situacao_empenho || 'ESTIMATIVO',
      numero_nf: item.numero_nf || '',
      identificador_eciga_2: item.identificador_eciga_2 || '',
      data_envio_nf: item.data_envio_nf || '',
      status_pagamento: item.status_pagamento,
      data_pagamento: item.data_pagamento || '',
      observacoes: asDuplicate
        ? `${item.observacoes ? item.observacoes + ' · ' : ''}Duplicado do lançamento #${item.id}`
        : item.observacoes || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (asDuplicate) {
      onToast(`Dados copiados do lançamento #${item.id}. Informe a nova placa e salve.`);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        fornecedor_id: Number(form.fornecedor_id),
        tipo_despesa: form.tipo_despesa,
        numero_orcamento: form.numero_orcamento,
        data_eciga: form.data_eciga,
        identificador_eciga_1: form.identificador_eciga_1,
        placa: form.placa || 'USO GERAL',
        lotacao: form.lotacao,
        projeto_atividade: form.projeto_atividade,
        valor: Number(form.valor),
        numero_empenho: form.numero_empenho,
        situacao_empenho: form.situacao_empenho,
        numero_nf: form.numero_nf,
        identificador_eciga_2: form.identificador_eciga_2,
        data_envio_nf: form.data_envio_nf,
        status_pagamento: form.status_pagamento,
        data_pagamento: form.status_pagamento === 'Pago' ? form.data_pagamento : '',
        observacoes: form.observacoes,
      };

      if (form.id) {
        await api.updateLancamento(form.id, payload);
        onToast(`Lançamento #${form.id} atualizado e sincronizado na planilha.`);
      } else {
        await api.createLancamento(payload);
        onToast('Novo lançamento registrado e sincronizado na planilha.');
      }
      resetForm();
      await onSaved();
    } catch (err) {
      onToast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleMarcarPago = async (id: number) => {
    try {
      await api.pagarLancamento(id);
      onToast(`Lançamento #${id} liquidado como Pago.`);
      await onSaved();
    } catch (err) {
      onToast((err as Error).message, 'error');
    }
  };

  const handleExcluir = async (id: number) => {
    try {
      await api.deleteLancamento(id);
      onToast(`Lançamento #${id} removido.`);
      await onSaved();
    } catch (err) {
      onToast((err as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Formulário Ágil E-Ciga */}
      <div className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex items-center justify-between gap-4 pb-3 mb-3 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Plus className="w-4 h-4 text-teal-700" />
            {form.id
              ? `Editando Lançamento #${form.id}`
              : 'Novo Lançamento de Despesa / Manutenção (E-Ciga)'}
          </h2>
          {form.id && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 hover:underline cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Cancelar Edição
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
          <div className="lg:col-span-2">
            <label className="block font-medium text-slate-600 mb-1">Fornecedor *</label>
            <select
              required
              value={form.fornecedor_id}
              onChange={(e) => setForm({ ...form, fornecedor_id: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 bg-white"
            >
              {fornecedores.map((f) => (
                <option key={f.id} value={String(f.id)}>
                  {f.nome}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">Tipo de Despesa *</label>
            <select
              required
              value={form.tipo_despesa}
              onChange={(e) => setForm({ ...form, tipo_despesa: e.target.value as 'Peça' | 'Serviços' })}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 bg-white"
            >
              <option value="Peça">Peça [Elemento 30]</option>
              <option value="Serviços">Serviços [Elemento 39]</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">Nº Orçamento</label>
            <input
              type="text"
              value={form.numero_orcamento}
              onChange={(e) => setForm({ ...form, numero_orcamento: e.target.value })}
              placeholder="ORC-2026/001 ou NÃO TEM"
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">Data Inserção E-Ciga</label>
            <input
              type="date"
              value={form.data_eciga}
              onChange={(e) => setForm({ ...form, data_eciga: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 tabular-nums"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">ID E-Ciga 1 (Orç./OS)</label>
            <input
              type="text"
              value={form.identificador_eciga_1}
              onChange={(e) => setForm({ ...form, identificador_eciga_1: e.target.value })}
              placeholder="UUID / Hash E-Ciga"
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono-num"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">Placa do Veículo *</label>
            <input
              type="text"
              list="placas-lancamento-list"
              required
              value={form.placa}
              onChange={(e) => handlePlacaChange(e.target.value)}
              placeholder="Ex: QHA-4512 ou USO GERAL"
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-semibold font-mono-num uppercase"
            />
            <datalist id="placas-lancamento-list">
              {placasSugeridas.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">Setor / Lotação *</label>
            <select
              required
              value={form.lotacao}
              onChange={(e) => handleLotacaoChange(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 bg-white"
            >
              {meta.setores_dotacoes.map((s) => (
                <option key={s.id} value={s.lotacao}>
                  {s.lotacao} ({s.projeto_atividade})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">Projeto / Atividade</label>
            <input
              type="text"
              value={form.projeto_atividade}
              onChange={(e) => setForm({ ...form, projeto_atividade: e.target.value })}
              placeholder="Ex: 2320"
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono-num font-semibold"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">Valor (R$) *</label>
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={form.valor}
              onChange={(e) => setForm({ ...form, valor: e.target.value })}
              placeholder="0.00"
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono-num font-bold text-[#0f2544]"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">Nº Empenho</label>
            <input
              type="text"
              value={form.numero_empenho}
              onChange={(e) => setForm({ ...form, numero_empenho: e.target.value })}
              placeholder="Ex: 1024/2026"
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono-num"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">Situação Empenho</label>
            <select
              value={form.situacao_empenho}
              onChange={(e) => setForm({ ...form, situacao_empenho: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 bg-white"
            >
              {meta.situacoes_empenho.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">Nº Nota Fiscal</label>
            <input
              type="text"
              value={form.numero_nf}
              onChange={(e) => setForm({ ...form, numero_nf: e.target.value })}
              placeholder="Ex: NF-004512"
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono-num"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">ID E-Ciga 2 (Liq./NF)</label>
            <input
              type="text"
              value={form.identificador_eciga_2}
              onChange={(e) => setForm({ ...form, identificador_eciga_2: e.target.value })}
              placeholder="UUID / Hash NF"
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono-num"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">Data Envio NF</label>
            <input
              type="date"
              value={form.data_envio_nf}
              onChange={(e) => setForm({ ...form, data_envio_nf: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 tabular-nums"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">Status Pagamento</label>
            <select
              value={form.status_pagamento}
              onChange={(e) => setForm({ ...form, status_pagamento: e.target.value as 'Pendente' | 'Pago' })}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 bg-white"
            >
              <option value="Pendente">Pendente</option>
              <option value="Pago">Pago</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-600 mb-1">Data Pagamento</label>
            <input
              type="date"
              value={form.data_pagamento}
              onChange={(e) => setForm({ ...form, data_pagamento: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 tabular-nums"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block font-medium text-slate-600 mb-1">
              Observações / Alertas Administrativos
            </label>
            <input
              type="text"
              value={form.observacoes}
              onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
              placeholder="Ex: Pendente para assinar, Nota arquivada sem motivo, CI 142/2026..."
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-6 flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50 font-medium whitespace-nowrap cursor-pointer"
            >
              Limpar Formulário
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-md bg-teal-700 hover:bg-teal-800 text-white font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Salvando...' : form.id ? 'Atualizar Lançamento' : 'Salvar e Sincronizar Planilha'}
            </button>
          </div>
        </form>
      </div>

      {/* Grid Estilo Planilha */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 bg-[#0f2544] text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <h3 className="text-sm font-semibold">
              Planilha de Lançamentos &amp; E-Ciga ({lancamentos.length})
            </h3>
            <label className="inline-flex items-center gap-2 text-xs text-amber-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={somenteAlertas}
                onChange={(e) => onSomenteAlertasChange(e.target.checked)}
                className="rounded border-slate-400"
              />
              <span>Exibir somente pendências / alertas</span>
            </label>
          </div>

          <div className="relative w-full sm:w-80">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={buscaRapida}
              onChange={(e) => onBuscaChange(e.target.value)}
              placeholder="Busca rápida: Placa, Orçamento, Empenho, NF, E-Ciga..."
              className="w-full pl-8 pr-3 py-1.5 rounded bg-white text-slate-900 text-xs focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-[600px]">
          <table className="w-full text-[11px] whitespace-nowrap">
            <thead className="bg-slate-50 text-slate-700 border-b border-slate-200 sticky top-0 z-10">
              <tr>
                <th className="p-2.5 text-left font-semibold">ID</th>
                <th className="p-2.5 text-left font-semibold">Situação</th>
                <th className="p-2.5 text-left font-semibold">Placa</th>
                <th className="p-2.5 text-left font-semibold">Lotação / Dotação</th>
                <th className="p-2.5 text-left font-semibold">Fornecedor</th>
                <th className="p-2.5 text-left font-semibold">Tipo</th>
                <th className="p-2.5 text-right font-semibold">Valor (R$)</th>
                <th className="p-2.5 text-left font-semibold">Orçamento / E-Ciga 1</th>
                <th className="p-2.5 text-left font-semibold">Data E-Ciga</th>
                <th className="p-2.5 text-left font-semibold">Empenho / Natureza</th>
                <th className="p-2.5 text-left font-semibold">NF / E-Ciga 2</th>
                <th className="p-2.5 text-left font-semibold">Envio NF</th>
                <th className="p-2.5 text-left font-semibold">Pagamento</th>
                <th className="p-2.5 text-left font-semibold">Observações</th>
                <th className="p-2.5 text-center font-semibold sticky right-0 bg-slate-50 border-l border-slate-200">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lancamentos.length === 0 ? (
                <tr>
                  <td colSpan={15} className="p-8 text-center text-slate-500">
                    Nenhum lançamento encontrado com os filtros aplicados.
                  </td>
                </tr>
              ) : (
                lancamentos.map((l) => {
                  const alertas = l.alertas || [];
                  const hasAlert = alertas.length > 0;
                  return (
                    <tr
                      key={l.id}
                      className={hasAlert ? 'bg-amber-50/70 hover:bg-amber-50' : 'hover:bg-slate-50'}
                    >
                      <td className="p-2 font-mono-num text-slate-500">#{l.id}</td>
                      <td className="p-2">
                        {hasAlert ? (
                          <span
                            title={alertas.map((a) => a.texto).join(' | ')}
                            className="inline-flex items-center gap-1 text-rose-700 font-semibold"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Alerta
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Regular
                          </span>
                        )}
                      </td>
                      <td className="p-2">
                        <div className="font-semibold font-mono-num text-[#0f2544]">{l.placa}</div>
                        {l.sem_vinculo && (
                          <div className="text-[10px] text-amber-800">Sem vínculo frota</div>
                        )}
                      </td>
                      <td className="p-2">
                        <span className="text-slate-800">{l.lotacao}</span>
                        <span className="text-slate-400"> · </span>
                        <span className="font-mono-num text-slate-600">{l.projeto_atividade || '—'}</span>
                      </td>
                      <td className="p-2 max-w-[180px] truncate" title={l.fornecedor_nome}>
                        {l.fornecedor_nome}
                      </td>
                      <td className="p-2">
                        <span
                          className={`font-medium ${
                            l.tipo_despesa === 'Peça' ? 'text-teal-700' : 'text-[#16325b]'
                          }`}
                        >
                          {l.tipo_despesa === 'Peça' ? 'Peça (30)' : 'Serviços (39)'}
                        </span>
                      </td>
                      <td className="p-2 text-right font-mono-num font-bold text-slate-900">
                        {formatBRL(l.valor)}
                      </td>
                      <td className="p-2">
                        <div className="font-mono-num">{l.numero_orcamento || '—'}</div>
                        {l.identificador_eciga_1 && (
                          <div className="text-[10px] text-slate-400 font-mono-num">
                            {l.identificador_eciga_1}
                          </div>
                        )}
                      </td>
                      <td className="p-2 font-mono-num">{formatDateBR(l.data_eciga)}</td>
                      <td className="p-2">
                        <div className="font-mono-num">{l.numero_empenho || '—'}</div>
                        <div
                          className={`text-[10px] font-semibold ${
                            l.situacao_empenho === 'ESTIMATIVO' ? 'text-amber-700' : 'text-slate-600'
                          }`}
                        >
                          {l.situacao_empenho}
                        </div>
                      </td>
                      <td className="p-2">
                        <div className="font-mono-num">
                          {l.numero_nf || <span className="text-rose-700">Sem NF</span>}
                        </div>
                        {l.identificador_eciga_2 && (
                          <div className="text-[10px] text-slate-400 font-mono-num">
                            {l.identificador_eciga_2}
                          </div>
                        )}
                      </td>
                      <td className="p-2 font-mono-num">{formatDateBR(l.data_envio_nf)}</td>
                      <td className="p-2">
                        {l.status_pagamento === 'Pago' ? (
                          <div>
                            <span className="font-semibold text-emerald-700">Pago</span>
                            <div className="text-[10px] text-slate-500 font-mono-num">
                              {formatDateBR(l.data_pagamento)}
                            </div>
                          </div>
                        ) : (
                          <span className="font-semibold text-amber-700">Pendente</span>
                        )}
                      </td>
                      <td className="p-2 max-w-[240px] truncate text-slate-600" title={l.observacoes}>
                        {l.observacoes || '—'}
                      </td>
                      <td className="p-2 sticky right-0 bg-white border-l border-slate-200">
                        <div className="flex items-center justify-center gap-1">
                          {l.status_pagamento !== 'Pago' && (
                            <button
                              type="button"
                              onClick={() => handleMarcarPago(l.id)}
                              title="Liquidar / Marcar como Pago hoje"
                              className="p-1.5 rounded hover:bg-emerald-50 text-emerald-700 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => populateForm(l, true)}
                            title="Duplicar lançamento (mesma OS/Empenho para outra placa)"
                            className="p-1.5 rounded hover:bg-teal-50 text-teal-700 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => populateForm(l, false)}
                            title="Editar lançamento"
                            className="p-1.5 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExcluir(l.id)}
                            title="Excluir lançamento"
                            className="p-1.5 rounded hover:bg-rose-50 text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
