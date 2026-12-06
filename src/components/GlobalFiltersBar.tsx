import { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Filter,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type { Fornecedor, GlobalFilters, MetaData, Veiculo } from '../types/index.ts';

interface GlobalFiltersBarProps {
  filters: GlobalFilters;
  meta: MetaData;
  veiculos: Veiculo[];
  fornecedores: Fornecedor[];
  showQuickSearch?: boolean;
  buscaRapida?: string;
  somenteAlertas?: boolean;
  qtdAlertas?: number;
  onBuscaChange?: (q: string) => void;
  onSomenteAlertasChange?: (v: boolean) => void;
  onChange: (next: GlobalFilters) => void;
  onReset: () => void;
}

export function GlobalFiltersBar({
  filters,
  meta,
  veiculos,
  fornecedores,
  showQuickSearch = false,
  buscaRapida = '',
  somenteAlertas = false,
  qtdAlertas = 0,
  onBuscaChange,
  onSomenteAlertasChange,
  onChange,
  onReset,
}: GlobalFiltersBarProps) {
  const [expanded, setExpanded] = useState(false);

  const dotacoes = [...new Set(meta.setores_dotacoes.map((s) => s.projeto_atividade))].sort();
  const placas = [
    ...new Set([...veiculos.map((v) => v.placa), ...meta.placas_especiais]),
  ].sort();

  const update = (field: keyof GlobalFilters, value: string) => {
    onChange({ ...filters, [field]: value });
  };

  const activeChips: Array<{ key: keyof GlobalFilters; label: string }> = [];
  if (filters.data_inicio) activeChips.push({ key: 'data_inicio', label: `De: ${filters.data_inicio}` });
  if (filters.data_fim) activeChips.push({ key: 'data_fim', label: `Até: ${filters.data_fim}` });
  if (filters.placa) activeChips.push({ key: 'placa', label: `Placa: ${filters.placa}` });
  if (filters.lotacao) activeChips.push({ key: 'lotacao', label: `Lotação: ${filters.lotacao}` });
  if (filters.projeto_atividade) {
    activeChips.push({ key: 'projeto_atividade', label: `Dotação: ${filters.projeto_atividade}` });
  }
  if (filters.fornecedor_id) {
    const f = fornecedores.find((x) => String(x.id) === filters.fornecedor_id);
    activeChips.push({ key: 'fornecedor_id', label: `Fornecedor: ${f?.nome || filters.fornecedor_id}` });
  }
  if (filters.tipo_despesa) activeChips.push({ key: 'tipo_despesa', label: `Tipo: ${filters.tipo_despesa}` });
  if (filters.situacao_empenho) {
    activeChips.push({ key: 'situacao_empenho', label: `Empenho: ${filters.situacao_empenho}` });
  }

  const hasAnyFilter = activeChips.length > 0 || Boolean(buscaRapida.trim()) || somenteAlertas;

  return (
    <section className="bg-white border border-slate-200 rounded-xl shadow-xs">
      {/* Barra Compacta Principal */}
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          {showQuickSearch && onBuscaChange ? (
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={buscaRapida}
                onChange={(e) => onBuscaChange(e.target.value)}
                placeholder="Buscar placa, empenho, NF, orçamento, E-Ciga..."
                className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50/70 focus:bg-white text-xs text-slate-900 focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              />
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <Filter className="w-4 h-4 text-teal-600" />
              <span>Filtros de Execução Orçamentária</span>
              <span className="text-slate-400 font-normal">
                · Base: {filters.data_base === 'eciga' ? 'Data E-Ciga' : 'Data NF'}
              </span>
            </div>
          )}

          {showQuickSearch && onSomenteAlertasChange && (
            <button
              type="button"
              onClick={() => onSomenteAlertasChange(!somenteAlertas)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                somenteAlertas
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <AlertTriangle className={`w-3.5 h-3.5 ${somenteAlertas ? 'text-amber-600' : 'text-amber-500'}`} />
              <span>Somente Alertas</span>
              {qtdAlertas > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-mono-num text-[11px] font-bold">
                  {qtdAlertas}
                </span>
              )}
            </button>
          )}

          {/* Chips dos filtros ativos */}
          {activeChips.map((chip) => (
            <span
              key={chip.key}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-xs font-medium"
            >
              <span className="max-w-[180px] truncate">{chip.label}</span>
              <button
                type="button"
                onClick={() => update(chip.key, '')}
                className="hover:text-teal-950 cursor-pointer"
                title="Remover filtro"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasAnyFilter && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-teal-700 hover:bg-teal-50 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Limpar</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              expanded || activeChips.length > 0
                ? 'border-teal-300 bg-teal-50/70 text-teal-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Filter className="w-3.5 h-3.5 text-teal-600" />
            <span>Filtros Avançados</span>
            {activeChips.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-teal-600 text-white font-mono-num text-[11px] font-bold">
                {activeChips.length}
              </span>
            )}
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Painel Completo Sob Demanda */}
      {expanded && (
        <div className="px-4 pb-4 pt-3 border-t border-slate-100 bg-slate-50/50 rounded-b-xl">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 gap-2.5 text-xs">
            <div>
              <label className="block text-slate-600 font-medium mb-1">Base Data</label>
              <select
                value={filters.data_base}
                onChange={(e) => update('data_base', e.target.value as 'eciga' | 'nf')}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800 focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              >
                <option value="eciga">Data E-Ciga</option>
                <option value="nf">Data Nota Fiscal</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-600 font-medium mb-1">Período Início</label>
              <input
                type="date"
                value={filters.data_inicio}
                onChange={(e) => update('data_inicio', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-slate-800 tabular-nums focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-slate-600 font-medium mb-1">Período Fim</label>
              <input
                type="date"
                value={filters.data_fim}
                onChange={(e) => update('data_fim', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-slate-800 tabular-nums focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              />
            </div>

            <div>
              <label className="block text-slate-600 font-medium mb-1">Placa</label>
              <select
                value={filters.placa}
                onChange={(e) => update('placa', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800 focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              >
                <option value="">Todas</option>
                {placas.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-600 font-medium mb-1">Lotação / Setor</label>
              <select
                value={filters.lotacao}
                onChange={(e) => update('lotacao', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800 focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              >
                <option value="">Todas</option>
                {meta.setores_dotacoes.map((s) => (
                  <option key={s.id} value={s.lotacao}>
                    {s.lotacao} ({s.projeto_atividade})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-600 font-medium mb-1">Projeto / Atividade</label>
              <select
                value={filters.projeto_atividade}
                onChange={(e) => update('projeto_atividade', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800 tabular-nums focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              >
                <option value="">Todas</option>
                {dotacoes.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-600 font-medium mb-1">Fornecedor</label>
              <select
                value={filters.fornecedor_id}
                onChange={(e) => update('fornecedor_id', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800 focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              >
                <option value="">Todos</option>
                {fornecedores.map((f) => (
                  <option key={f.id} value={String(f.id)}>
                    {f.nome}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-600 font-medium mb-1">Tipo Despesa</label>
              <select
                value={filters.tipo_despesa}
                onChange={(e) => update('tipo_despesa', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800 focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              >
                <option value="">Todos</option>
                <option value="Peça">Peça (Elem. 30)</option>
                <option value="Serviços">Serviços (Elem. 39)</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-600 font-medium mb-1">Situação Empenho</label>
              <select
                value={filters.situacao_empenho}
                onChange={(e) => update('situacao_empenho', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800 focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              >
                <option value="">Todas</option>
                {meta.situacoes_empenho.map((sit) => (
                  <option key={sit} value={sit}>
                    {sit}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
