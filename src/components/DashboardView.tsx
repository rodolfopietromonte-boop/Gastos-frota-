import { useEffect, useRef, useState } from 'react';
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { AlertTriangle, ArrowUpDown, Search } from 'lucide-react';
import type { DashboardResponse } from '../types/index.ts';
import { formatBRL } from '../utils/format.ts';

Chart.register(
  BarController,
  BarElement,
  DoughnutController,
  ArcElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
);

interface DashboardViewProps {
  dashboard: DashboardResponse | null;
  loading: boolean;
  onSelectAlertaFilter: () => void;
  onSelectPlacaFilter: (placa: string) => void;
}

type SortKey = 'total_desc' | 'total_asc' | 'placa_asc' | 'pecas_desc' | 'servicos_desc';

export function DashboardView({
  dashboard,
  loading,
  onSelectAlertaFilter,
  onSelectPlacaFilter,
}: DashboardViewProps) {
  const [searchRanking, setSearchRanking] = useState('');
  const [sortRanking, setSortRanking] = useState<SortKey>('total_desc');

  const evolucaoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lotacaoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fornecedorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartInstances = useRef<{ evolucao?: Chart; lotacao?: Chart; fornecedor?: Chart }>({});

  useEffect(() => {
    if (!dashboard) return;

    const brlTooltip = (ctx: {
      dataset: { label?: string };
      parsed: { y?: number | null; x?: number | null };
      raw?: unknown;
    }) => {
      const val = typeof ctx.raw === 'number' ? ctx.raw : (ctx.parsed?.y ?? ctx.parsed?.x ?? 0);
      return `${ctx.dataset.label || ''}: ${formatBRL(Number(val))}`;
    };

    if (evolucaoCanvasRef.current) {
      chartInstances.current.evolucao?.destroy();
      chartInstances.current.evolucao = new Chart(evolucaoCanvasRef.current, {
        type: 'bar',
        data: {
          labels: dashboard.evolucao_mensal.map((m) => {
            const [y, mm] = m.mes_ano.split('-');
            return mm && y ? `${mm}/${y}` : m.mes_ano;
          }),
          datasets: [
            {
              label: 'Peças (Elem. 30)',
              data: dashboard.evolucao_mensal.map((m) => m.total_pecas),
              backgroundColor: '#0d9488',
              borderRadius: 4,
            },
            {
              label: 'Serviços (Elem. 39)',
              data: dashboard.evolucao_mensal.map((m) => m.total_servicos),
              backgroundColor: '#334155',
              borderRadius: 4,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } },
            tooltip: { callbacks: { label: brlTooltip } },
          },
          scales: {
            x: { stacked: true, grid: { display: false } },
            y: { stacked: true, ticks: { callback: (v) => `R$ ${Number(v).toLocaleString('pt-BR')}` } },
          },
        },
      });
    }

    if (lotacaoCanvasRef.current) {
      chartInstances.current.lotacao?.destroy();
      const topLot = dashboard.por_lotacao.slice(0, 8);
      chartInstances.current.lotacao = new Chart(lotacaoCanvasRef.current, {
        type: 'bar',
        data: {
          labels: topLot.map((l) => l.lotacao),
          datasets: [
            {
              label: 'Total Executado',
              data: topLot.map((l) => l.total_geral),
              backgroundColor: '#0d9488',
              borderRadius: 4,
            },
          ],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: brlTooltip } },
          },
          scales: {
            x: { ticks: { callback: (v) => `R$ ${Number(v).toLocaleString('pt-BR')}` } },
            y: { grid: { display: false } },
          },
        },
      });
    }

    if (fornecedorCanvasRef.current) {
      chartInstances.current.fornecedor?.destroy();
      const topForn = dashboard.por_fornecedor.slice(0, 6);
      chartInstances.current.fornecedor = new Chart(fornecedorCanvasRef.current, {
        type: 'doughnut',
        data: {
          labels: topForn.map((f) => f.fornecedor_nome),
          datasets: [
            {
              label: 'Faturamento',
              data: topForn.map((f) => f.total_geral),
              backgroundColor: ['#0d9488', '#14b8a6', '#334155', '#0f766e', '#d97706', '#64748b'],
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 10 } } },
            tooltip: {
              callbacks: {
                label: (ctx) => `${ctx.label}: ${formatBRL(Number(ctx.raw))}`,
              },
            },
          },
        },
      });
    }

    return () => {
      chartInstances.current.evolucao?.destroy();
      chartInstances.current.lotacao?.destroy();
      chartInstances.current.fornecedor?.destroy();
    };
  }, [dashboard]);

  if (loading && !dashboard) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (!dashboard) return null;

  const { kpis } = dashboard;
  const pctPecas = kpis.total_geral > 0 ? ((kpis.total_pecas / kpis.total_geral) * 100).toFixed(1) : '0.0';
  const pctServ = kpis.total_geral > 0 ? ((kpis.total_servicos / kpis.total_geral) * 100).toFixed(1) : '0.0';

  const filteredRanking = [...dashboard.ranking_veiculos]
    .filter((v) => {
      if (!searchRanking.trim()) return true;
      const t = searchRanking.trim().toLowerCase();
      return (
        v.placa.toLowerCase().includes(t) ||
        v.modelo.toLowerCase().includes(t) ||
        v.lotacao.toLowerCase().includes(t)
      );
    })
    .sort((a, b) => {
      if (sortRanking === 'total_asc') return a.total_geral - b.total_geral;
      if (sortRanking === 'placa_asc') return a.placa.localeCompare(b.placa, 'pt-BR');
      if (sortRanking === 'pecas_desc') return b.total_pecas - a.total_pecas;
      if (sortRanking === 'servicos_desc') return b.total_servicos - a.total_servicos;
      return b.total_geral - a.total_geral;
    });

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-white border border-slate-200 border-t-2 border-t-teal-600 rounded-xl p-4 shadow-xs min-w-0">
          <p className="text-xs font-medium text-slate-500 truncate">Total Geral Executado</p>
          <p className="text-lg xl:text-xl font-bold text-slate-900 font-mono-num tracking-tight mt-1 whitespace-nowrap">
            {formatBRL(kpis.total_geral)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {kpis.qtd_lancamentos} lançamentos contabilizados
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs min-w-0">
          <p className="text-xs font-medium text-slate-500 truncate">Peças — Elemento 30</p>
          <p className="text-lg xl:text-xl font-bold text-teal-700 font-mono-num tracking-tight mt-1 whitespace-nowrap">
            {formatBRL(kpis.total_pecas)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">{pctPecas}% do orçamento filtrado</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs min-w-0">
          <p className="text-xs font-medium text-slate-500 truncate">Serviços — Elemento 39</p>
          <p className="text-lg xl:text-xl font-bold text-slate-800 font-mono-num tracking-tight mt-1 whitespace-nowrap">
            {formatBRL(kpis.total_servicos)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">{pctServ}% do orçamento filtrado</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs min-w-0">
          <p className="text-xs font-medium text-slate-500 truncate">Frota Vinculada vs Uso Geral</p>
          <p className="text-lg xl:text-xl font-bold text-slate-900 font-mono-num tracking-tight mt-1 whitespace-nowrap">
            {formatBRL(kpis.total_vinculado_frota)}
          </p>
          <p className="text-xs text-slate-600 mt-1 tabular-nums truncate">
            Sem vínculo:{' '}
            <span className="font-semibold text-amber-700 font-mono-num">
              {formatBRL(kpis.total_uso_geral)}
            </span>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs min-w-0">
          <p className="text-xs font-medium text-slate-500 truncate">Pendente de Pagamento</p>
          <p className="text-lg xl:text-xl font-bold text-amber-700 font-mono-num tracking-tight mt-1 whitespace-nowrap">
            {formatBRL(kpis.total_pendente_pagamento)}
          </p>
          <button
            type="button"
            onClick={onSelectAlertaFilter}
            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-rose-700 hover:underline cursor-pointer tabular-nums"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            {kpis.qtd_alertas} lançamentos com alerta
          </button>
        </div>
      </div>

      {/* Gráficos Interativos */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">
            Evolução Mensal (Peças 30 vs Serviços 39)
          </h3>
          <div className="h-64">
            <canvas ref={evolucaoCanvasRef} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Gastos por Setor / Lotação</h3>
          <div className="h-64">
            <canvas ref={lotacaoCanvasRef} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Concentração por Fornecedor</h3>
          <div className="h-64">
            <canvas ref={fornecedorCanvasRef} />
          </div>
        </div>
      </div>

      {/* Centro de Custo por Dotação + Ranking de Veículos */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Centro de Custo por Dotação (Proj./Ativ.)
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 text-xs font-medium shrink-0">
              Elem. 30 / 39
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50/50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="text-left px-2.5 py-2 font-semibold">Dotação</th>
                  <th className="text-right px-2 py-2 font-semibold whitespace-nowrap">Peças (30)</th>
                  <th className="text-right px-2 py-2 font-semibold whitespace-nowrap">Serviços (39)</th>
                  <th className="text-right px-2 py-2 font-semibold">Total</th>
                  <th className="text-right px-2.5 py-2 font-semibold">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dashboard.por_dotacao.map((row) => (
                  <tr key={row.projeto_atividade} className="hover:bg-slate-50">
                    <td className="px-2.5 py-2">
                      <div className="font-semibold text-teal-800 font-mono-num">
                        {row.projeto_atividade}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[140px]" title={row.descricao}>
                        {row.descricao}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right font-mono-num text-teal-700 whitespace-nowrap">
                      {formatBRL(row.total_pecas)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono-num text-slate-700 whitespace-nowrap">
                      {formatBRL(row.total_servicos)}
                    </td>
                    <td className="px-2 py-2 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                      {formatBRL(row.total_geral)}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono-num text-slate-600 whitespace-nowrap">
                      {row.percentual.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-3.5 bg-amber-50/70 border-t border-amber-200 text-xs">
            <div className="font-semibold text-amber-900 mb-1">
              Despesas Sem Vínculo Individual (Uso Geral / Motor / Sem Placas)
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-amber-800 font-mono-num">
              <span>Serviços: {formatBRL(dashboard.resumo_sem_vinculo.total_servicos)}</span>
              <span>Peças: {formatBRL(dashboard.resumo_sem_vinculo.total_pecas)}</span>
              <span className="font-semibold">
                Total: {formatBRL(dashboard.resumo_sem_vinculo.total_geral)}
              </span>
            </div>
          </div>
        </div>

        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Ranking de Custos por Veículo ({filteredRanking.length})
            </h3>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchRanking}
                  onChange={(e) => setSearchRanking(e.target.value)}
                  placeholder="Filtrar placa, modelo ou setor..."
                  className="pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-xs w-52 focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                />
              </div>
              <div className="relative flex items-center">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                <select
                  value={sortRanking}
                  onChange={(e) => setSortRanking(e.target.value as SortKey)}
                  className="pl-7 pr-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-xs focus:outline-none focus:border-teal-600"
                >
                  <option value="total_desc">Maior Total</option>
                  <option value="total_asc">Menor Total</option>
                  <option value="placa_asc">Placa (A–Z)</option>
                  <option value="pecas_desc">Maior Peças (30)</option>
                  <option value="servicos_desc">Maior Serviços (39)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[500px]">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="text-left p-2.5 font-semibold">Placa</th>
                  <th className="text-left p-2.5 font-semibold">Modelo</th>
                  <th className="text-left p-2.5 font-semibold">Lotação</th>
                  <th className="text-right p-2.5 font-semibold">Serviços (39)</th>
                  <th className="text-right p-2.5 font-semibold">Peças (30)</th>
                  <th className="text-right p-2.5 pr-4 font-semibold">Total Veículo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRanking.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-500">
                      Nenhum veículo encontrado para os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  filteredRanking.map((v) => (
                    <tr
                      key={v.placa}
                      onClick={() => onSelectPlacaFilter(v.placa)}
                      className="hover:bg-teal-50/40 cursor-pointer transition-colors"
                      title="Clique para filtrar lançamentos desta placa"
                    >
                      <td className="p-2.5 font-semibold text-teal-800 font-mono-num whitespace-nowrap">
                        {v.placa}
                      </td>
                      <td className="p-2.5 text-slate-800">{v.modelo}</td>
                      <td className="p-2.5 text-slate-600">{v.lotacao}</td>
                      <td className="p-2.5 text-right font-mono-num text-slate-700">
                        {formatBRL(v.total_servicos)}
                      </td>
                      <td className="p-2.5 text-right font-mono-num text-teal-700">
                        {formatBRL(v.total_pecas)}
                      </td>
                      <td className="p-2.5 pr-4 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                        {formatBRL(v.total_geral)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
