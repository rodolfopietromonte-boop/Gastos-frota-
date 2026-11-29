export type TabKey = 'dashboard' | 'lancamentos' | 'frota' | 'fornecedores';

export interface SetorDotacao {
  id: number;
  lotacao: string;
  projeto_atividade: string;
  descricao_dotacao: string;
}

export interface MetaData {
  setores_dotacoes: SetorDotacao[];
  situacoes_empenho: string[];
  categorias_fornecedor: string[];
  status_veiculo: string[];
  placas_especiais: string[];
  ultimo_sync: string;
}

export interface Veiculo {
  id: number;
  placa: string;
  modelo: string;
  lotacao: string;
  projeto_atividade: string;
  status: 'Ativo' | 'Em Manutenção' | 'Baixado/Inativo';
  total_pecas?: number;
  total_servicos?: number;
  total_gasto?: number;
  qtd_lancamentos?: number;
}

export interface HistoricoLotacao {
  id: number;
  veiculo_id: number;
  placa: string;
  lotacao_anterior: string;
  lotacao_nova: string;
  dotacao_anterior: string;
  dotacao_nova: string;
  motivo: string;
  data_transferencia: string;
}

export interface Fornecedor {
  id: number;
  nome: string;
  categoria_padrao: string;
  cnpj_contato: string;
  total_faturado?: number;
  qtd_lancamentos?: number;
}

export interface AlertaLancamento {
  tipo: string;
  nivel: 'alto' | 'medio';
  texto: string;
}

export interface Lancamento {
  id: number;
  fornecedor_id: number;
  fornecedor_nome: string;
  tipo_despesa: 'Peça' | 'Serviços';
  numero_orcamento: string;
  data_eciga: string;
  identificador_eciga_1: string;
  placa: string;
  lotacao: string;
  projeto_atividade: string;
  valor: number;
  numero_empenho: string;
  situacao_empenho: string;
  numero_nf: string;
  identificador_eciga_2: string;
  data_envio_nf: string;
  status_pagamento: 'Pendente' | 'Pago';
  data_pagamento: string;
  observacoes: string;
  veiculo_id?: number | null;
  veiculo_modelo?: string | null;
  sem_vinculo?: boolean;
  alertas?: AlertaLancamento[];
}

export interface DashboardResponse {
  ultimo_sync: string;
  kpis: {
    total_geral: number;
    total_pecas: number;
    total_servicos: number;
    total_vinculado_frota: number;
    total_uso_geral: number;
    total_pendente_pagamento: number;
    qtd_lancamentos: number;
    qtd_alertas: number;
  };
  por_dotacao: Array<{
    projeto_atividade: string;
    descricao: string;
    total_pecas: number;
    total_servicos: number;
    total_geral: number;
    percentual: number;
  }>;
  ranking_veiculos: Array<{
    placa: string;
    modelo: string;
    lotacao: string;
    status: string;
    total_pecas: number;
    total_servicos: number;
    total_geral: number;
    qtd_manutencoes: number;
  }>;
  resumo_sem_vinculo: {
    total_pecas: number;
    total_servicos: number;
    total_geral: number;
    qtd_lancamentos: number;
  };
  evolucao_mensal: Array<{
    mes_ano: string;
    total_pecas: number;
    total_servicos: number;
    total_geral: number;
  }>;
  por_lotacao: Array<{
    lotacao: string;
    total_pecas: number;
    total_servicos: number;
    total_geral: number;
  }>;
  por_fornecedor: Array<{
    fornecedor_id: number;
    fornecedor_nome: string;
    total_pecas: number;
    total_servicos: number;
    total_geral: number;
  }>;
  lancamentos: Lancamento[];
}

export interface GlobalFilters {
  data_base: 'eciga' | 'nf';
  data_inicio: string;
  data_fim: string;
  placa: string;
  lotacao: string;
  projeto_atividade: string;
  fornecedor_id: string;
  tipo_despesa: string;
  situacao_empenho: string;
}

export const INITIAL_FILTERS: GlobalFilters = {
  data_base: 'eciga',
  data_inicio: '',
  data_fim: '',
  placa: '',
  lotacao: '',
  projeto_atividade: '',
  fornecedor_id: '',
  tipo_despesa: '',
  situacao_empenho: '',
};
