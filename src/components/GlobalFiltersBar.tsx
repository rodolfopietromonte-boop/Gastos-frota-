import { Filter, RotateCcw } from 'lucide-react';
import type { Fornecedor, GlobalFilters, MetaData, Veiculo } from '../types/index.ts';

interface GlobalFiltersBarProps {
  filters: GlobalFilters;
  meta: MetaData;
  veiculos: Veiculo[];
  fornecedores: Fornecedor[];
  onChange: (next: GlobalFilters) => void;
  onReset: () => void;
}

export function GlobalFiltersBar({
  filters,
  meta,
  veiculos,
  fornecedores,
  onChange,
  onReset,
}: GlobalFiltersBarProps) {
  const dotacoes = [...new Set(meta.setores_dotacoes.map((s) => s.projeto_atividade))].sort();
  const placas = [
    ...new Set([...veiculos.map((v) => v.placa), ...meta.placas_especiais]),
  ].sort();

  const update = (field: keyof GlobalFilters, value: string) => {
    onChange({ ...filters, [field]: value });
  };

  const hasActiveFilter = Boolean(
    filters.data_inicio ||
      filters.data_fim ||
      filters.placa ||
      filters.lotacao ||
      filters.projeto_atividade ||
      filters.fornecedor_id ||
      filters.tipo_despesa ||
      filters.situacao_empenho,
  );

  return (
    <section className="bg-white border border-slate-200 rounded-lg p-4">
      <div className="flex items-center justify-between gap-4 mb-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Filter className="w-4 h-4 text-teal-700" />
          <span>Filtros Globais de Execução Orçamentária</span>
        </div>
        {hasActiveFilter && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Limpar Filtros
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 gap-2.5 text-xs">
        <div>
          <label className="block text-slate-600 font-medium mb-1">Base Data</label>
          <select
            value={filters.data_base}
            onChange={(e) => update('data_base', e.target.value as 'eciga' | 'nf')}
            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800 focus:outline-none focus:border-teal-600"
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
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-slate-800 tabular-nums focus:outline-none focus:border-teal-600"
          />
        </div>

        <div>
          <label className="block text-slate-600 font-medium mb-1">Período Fim</label>
          <input
            type="date"
            value={filters.data_fim}
            onChange={(e) => update('data_fim', e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-slate-800 tabular-nums focus:outline-none focus:border-teal-600"
          />
        </div>

        <div>
          <label className="block text-slate-600 font-medium mb-1">Placa</label>
          <select
            value={filters.placa}
            onChange={(e) => update('placa', e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-slate-800 focus:outline-none focus:border-teal-600"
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
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-slate-800 focus:outline-none focus:border-teal-600"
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
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-slate-800 tabular-nums focus:outline-none focus:border-teal-600"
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
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-slate-800 focus:outline-none focus:border-teal-600"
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
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-slate-800 focus:outline-none focus:border-teal-600"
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
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-slate-800 focus:outline-none focus:border-teal-600"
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
    </section>
  );
}
