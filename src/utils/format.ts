import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { DashboardResponse, Lancamento } from '../types/index.ts';

export function formatBRL(val: number | string | undefined | null): string {
  return Number(val || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

export function formatDateBR(iso: string | undefined | null): string {
  if (!iso || String(iso).trim() === '') return '—';
  const clean = String(iso).slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatTimeBR(iso: string | undefined | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function exportFilteredExcel(dashboard: DashboardResponse, lancamentos: Lancamento[]): void {
  const wb = XLSX.utils.book_new();

  // Aba 1: Espelho Dashboard (Placa | Serviço | Peças | Total)
  const resumoMap = new Map<string, { servico: number; pecas: number; total: number }>();
  for (const l of lancamentos) {
    const key = l.placa;
    const prev = resumoMap.get(key) || { servico: 0, pecas: 0, total: 0 };
    const val = Number(l.valor || 0);
    if (l.tipo_despesa === 'Peça') prev.pecas += val;
    else prev.servico += val;
    prev.total += val;
    resumoMap.set(key, prev);
  }

  let sumServ = 0;
  let sumPec = 0;
  let sumTot = 0;
  const dashRows = [...resumoMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'))
    .map(([placa, vals]) => {
      sumServ += vals.servico;
      sumPec += vals.pecas;
      sumTot += vals.total;
      return {
        'Veículo': placa,
        'Serviço': formatBRL(vals.servico),
        'Peças': formatBRL(vals.pecas),
        'Total': formatBRL(vals.total),
      };
    });

  dashRows.push({
    'Veículo': 'Total geral',
    'Serviço': formatBRL(sumServ),
    'Peças': formatBRL(sumPec),
    'Total': formatBRL(sumTot),
  });

  const wsDash = XLSX.utils.json_to_sheet(dashRows);
  wsDash['!cols'] = [{ wch: 28 }, { wch: 16 }, { wch: 16 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsDash, 'Dashboard');

  // Aba 2: Dotações Orçamentárias
  const dotRows = dashboard.por_dotacao.map((d) => ({
    'Projeto/Atividade': d.projeto_atividade,
    'Setores Vinculados': d.descricao,
    'Peças (Elem. 30)': d.total_pecas,
    'Serviços (Elem. 39)': d.total_servicos,
    'Total Geral (R$)': d.total_geral,
    'Participação (%)': `${d.percentual.toFixed(2)}%`,
  }));
  const wsDot = XLSX.utils.json_to_sheet(dotRows);
  XLSX.utils.book_append_sheet(wb, wsDot, 'Centro_de_Custo');

  // Aba 3: Lançamentos Detalhados
  const lancRows = lancamentos.map((l) => ({
    'ID': l.id,
    'Fornecedor': l.fornecedor_nome,
    'Tipo de Despesa': l.tipo_despesa,
    'Nº Orçamento': l.numero_orcamento,
    'Data E-Ciga': formatDateBR(l.data_eciga),
    'Identificador E-Ciga 1': l.identificador_eciga_1,
    'Placa': l.placa,
    'Lotação': l.lotacao,
    'Projeto/Atividade': l.projeto_atividade,
    'Valor (R$)': l.valor,
    'Nº Empenho': l.numero_empenho,
    'Situação Empenho': l.situacao_empenho,
    'Nº Nota Fiscal': l.numero_nf,
    'Identificador E-Ciga 2': l.identificador_eciga_2,
    'Data Envio NF': formatDateBR(l.data_envio_nf),
    'Status Pagamento': l.status_pagamento,
    'Data Pagamento': formatDateBR(l.data_pagamento),
    'Observações': l.observacoes,
  }));
  const wsLanc = XLSX.utils.json_to_sheet(lancRows);
  XLSX.utils.book_append_sheet(wb, wsLanc, 'Lancamentos');

  const today = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `SMS_Frota_Relatorio_${today}.xlsx`);
}

export function exportFilteredPDF(dashboard: DashboardResponse, lancamentos: Lancamento[]): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  doc.setFillColor(15, 37, 68);
  doc.rect(0, 0, 297, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.text('Secretaria Municipal de Saúde — Prestação de Contas de Frota e Despesas', 14, 10);
  doc.setFontSize(9);
  doc.text(
    `Emitido em ${new Date().toLocaleString('pt-BR')}  ·  Registros no filtro: ${lancamentos.length}  ·  Elementos 30 (Peças) e 39 (Serviços)`,
    14,
    17,
  );

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9.5);
  const k = dashboard.kpis;
  doc.text(
    `Total Geral: ${formatBRL(k.total_geral)}   |   Peças (30): ${formatBRL(k.total_pecas)}   |   Serviços (39): ${formatBRL(k.total_servicos)}   |   Uso Geral/Sem Vínculo: ${formatBRL(k.total_uso_geral)}   |   Pendente Pgto: ${formatBRL(k.total_pendente_pagamento)}`,
    14,
    30,
  );

  // Tabela Centro de Custo
  autoTable(doc, {
    startY: 35,
    head: [['Dotação (Proj/Ativ)', 'Setores Vinculados', 'Peças (30)', 'Serviços (39)', 'Total Geral', '% Orç.']],
    body: dashboard.por_dotacao.map((d) => [
      d.projeto_atividade,
      d.descricao,
      formatBRL(d.total_pecas),
      formatBRL(d.total_servicos),
      formatBRL(d.total_geral),
      `${d.percentual.toFixed(1)}%`,
    ]),
    theme: 'grid',
    headStyles: { fillColor: [15, 37, 68], fontSize: 8 },
    styles: { fontSize: 7.5, cellPadding: 1.8 },
  });

  const afterDotY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 90;

  autoTable(doc, {
    startY: afterDotY + 6,
    head: [['ID', 'Placa', 'Lotação', 'Dotação', 'Fornecedor', 'Tipo', 'Valor', 'Empenho / Situação', 'NF / Envio', 'Pagamento']],
    body: lancamentos.slice(0, 120).map((l) => [
      `#${l.id}`,
      l.placa,
      l.lotacao,
      l.projeto_atividade || '—',
      l.fornecedor_nome,
      l.tipo_despesa,
      formatBRL(l.valor),
      `${l.numero_empenho || '—'} (${l.situacao_empenho})`,
      `${l.numero_nf || 'Sem NF'} (${formatDateBR(l.data_envio_nf)})`,
      l.status_pagamento === 'Pago' ? `Pago ${formatDateBR(l.data_pagamento)}` : 'Pendente',
    ]),
    theme: 'striped',
    headStyles: { fillColor: [13, 148, 136], fontSize: 7.5 },
    styles: { fontSize: 7, cellPadding: 1.5 },
  });

  const today = new Date().toISOString().slice(0, 10);
  doc.save(`SMS_Frota_Prestacao_Contas_${today}.pdf`);
}
