import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import {
  EXCEL_PATH,
  getLastSyncTimestamp,
  normalizarPlaca,
  queryAll,
  queryOne,
  registerSseClient,
  runQuery,
  syncFromExcelBuffer,
} from './database.ts';

const router = express.Router();

const PLACAS_ESPECIAIS = ['USO GERAL', 'SEM PLACAS', 'MOTOR', 'SEM IDENTIFICAÇÃO DE VEÍCULO'];
const SITUACOES_EMPENHO = ['ESTIMATIVO', 'EMPENHADO E FINALIZADO', 'REALIZADO', 'EXER. 2025'];
const CATEGORIAS_FORNECEDOR = ['Peças', 'Serviços', 'Seguros', 'Taxas/Documentação', 'Misto'];
const STATUS_VEICULO = ['Ativo', 'Em Manutenção', 'Baixado/Inativo'];

function validarFormatoPlaca(placa: string): boolean {
  const p = normalizarPlaca(placa);
  if (!p) return false;
  if (PLACAS_ESPECIAIS.includes(p)) return true;
  return /^[A-Z]{3}[-\s]?\d[A-Z0-9]\d{2}$/.test(p);
}

function isDespesaSemVinculo(placa: string, veiculoId: unknown): boolean {
  const p = normalizarPlaca(placa);
  if (!p || PLACAS_ESPECIAIS.includes(p)) return true;
  return !veiculoId;
}

interface AlertaItem {
  tipo: string;
  nivel: 'alto' | 'medio';
  texto: string;
}

interface LancamentoJoinedRow {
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
  criado_em: string;
  atualizado_em: string;
  veiculo_id: number | null;
  veiculo_modelo: string | null;
  veiculo_status: string | null;
}

function analisarAlertas(row: Pick<LancamentoJoinedRow, 'numero_nf' | 'observacoes' | 'situacao_empenho' | 'status_pagamento' | 'data_pagamento'>): AlertaItem[] {
  const alertas: AlertaItem[] = [];
  const nf = String(row.numero_nf || '').trim();
  const obs = String(row.observacoes || '').trim();

  if (row.situacao_empenho === 'ESTIMATIVO' && !nf) {
    alertas.push({ tipo: 'estimativo_sem_nf', nivel: 'alto', texto: 'ESTIMATIVO sem Nota Fiscal vinculada' });
  }
  if (row.status_pagamento !== 'Pago' || !String(row.data_pagamento || '').trim()) {
    alertas.push({ tipo: 'pagamento_pendente', nivel: 'medio', texto: 'Pendente de liquidação/pagamento' });
  }
  if (/pendente|assinar|erro|arquivada|sem motivo|diverg|urgente|bloque|cancel|atras/i.test(obs)) {
    alertas.push({ tipo: 'observacao_critica', nivel: 'alto', texto: 'Observação administrativa crítica' });
  }
  return alertas;
}

function buildWhereLancamentos(query: Request['query']): { whereSql: string; params: unknown[] } {
  const conditions: string[] = [];
  const params: unknown[] = [];

  const dataCampo = query.data_base === 'nf' ? 'l.data_envio_nf' : 'l.data_eciga';

  if (query.data_inicio) {
    conditions.push(`${dataCampo} >= ? AND ${dataCampo} != ''`);
    params.push(String(query.data_inicio));
  }
  if (query.data_fim) {
    conditions.push(`${dataCampo} <= ? AND ${dataCampo} != ''`);
    params.push(String(query.data_fim));
  }
  if (query.placa) {
    conditions.push('UPPER(l.placa) = ?');
    params.push(normalizarPlaca(query.placa));
  }
  if (query.lotacao) {
    conditions.push('l.lotacao = ?');
    params.push(String(query.lotacao));
  }
  if (query.projeto_atividade) {
    conditions.push('l.projeto_atividade = ?');
    params.push(String(query.projeto_atividade));
  }
  if (query.fornecedor_id) {
    conditions.push('l.fornecedor_id = ?');
    params.push(Number(query.fornecedor_id));
  }
  if (query.tipo_despesa) {
    conditions.push('l.tipo_despesa = ?');
    params.push(String(query.tipo_despesa));
  }
  if (query.situacao_empenho) {
    conditions.push('l.situacao_empenho = ?');
    params.push(String(query.situacao_empenho));
  }
  if (query.q) {
    const termo = `%${String(query.q).trim().toLowerCase()}%`;
    conditions.push(`(
      LOWER(l.placa) LIKE ? OR
      LOWER(l.numero_orcamento) LIKE ? OR
      LOWER(l.numero_empenho) LIKE ? OR
      LOWER(l.numero_nf) LIKE ? OR
      LOWER(l.identificador_eciga_1) LIKE ? OR
      LOWER(l.identificador_eciga_2) LIKE ? OR
      LOWER(f.nome) LIKE ? OR
      LOWER(l.observacoes) LIKE ?
    )`);
    params.push(termo, termo, termo, termo, termo, termo, termo, termo);
  }

  return {
    whereSql: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

// ======================= SSE TEMPO REAL =======================
router.get('/stream', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  registerSseClient(res);
});

// ======================= PLANILHA TEMPO REAL =======================
router.get('/excel/status', (_req: Request, res: Response) => {
  const exists = fs.existsSync(EXCEL_PATH);
  const stats = exists ? fs.statSync(EXCEL_PATH) : null;
  res.json({
    arquivo: 'Gastos_2026_com_Dashboard.xlsx',
    existe: exists,
    atualizado_em: stats ? stats.mtime.toISOString() : getLastSyncTimestamp(),
    ultimo_sync: getLastSyncTimestamp(),
  });
});

router.get('/excel/download', (_req: Request, res: Response) => {
  if (!fs.existsSync(EXCEL_PATH)) {
    return res.status(404).json({ error: 'Arquivo Excel ainda não gerado.' });
  }
  res.download(EXCEL_PATH, 'Gastos_2026_com_Dashboard.xlsx');
});

router.post('/excel/sync-base64', (req: Request, res: Response) => {
  try {
    const { base64, filename } = req.body as { base64?: string; filename?: string };
    if (!base64) return res.status(400).json({ error: 'Conteúdo do arquivo não enviado.' });
    const pureBase64 = base64.includes(',') ? base64.split(',')[1] : base64;
    const buffer = Buffer.from(pureBase64, 'base64');
    const result = syncFromExcelBuffer(buffer, `upload_${filename || 'planilha'}`);
    return res.json({ ok: true, ...result, timestamp: getLastSyncTimestamp() });
  } catch (err) {
    return res.status(400).json({ error: 'Falha ao processar planilha: ' + (err as Error).message });
  }
});

// ======================= METADADOS =======================
router.get('/meta', (_req: Request, res: Response) => {
  const setores = queryAll('SELECT * FROM setores_dotacoes ORDER BY lotacao ASC');
  res.json({
    setores_dotacoes: setores,
    situacoes_empenho: SITUACOES_EMPENHO,
    categorias_fornecedor: CATEGORIAS_FORNECEDOR,
    status_veiculo: STATUS_VEICULO,
    placas_especiais: PLACAS_ESPECIAIS,
    ultimo_sync: getLastSyncTimestamp(),
  });
});

router.post('/meta/setores', (req: Request, res: Response) => {
  const { lotacao, projeto_atividade, descricao_dotacao } = req.body as {
    lotacao?: string;
    projeto_atividade?: string;
    descricao_dotacao?: string;
  };
  if (!lotacao || !projeto_atividade) {
    return res.status(400).json({ error: 'Lotação e Projeto/Atividade são obrigatórios.' });
  }
  try {
    const id = runQuery(
      'INSERT INTO setores_dotacoes (lotacao, projeto_atividade, descricao_dotacao) VALUES (?, ?, ?)',
      [lotacao.trim(), String(projeto_atividade).trim(), String(descricao_dotacao || '').trim()],
    );
    return res.status(201).json(queryOne('SELECT * FROM setores_dotacoes WHERE id = ?', [id]));
  } catch {
    return res.status(409).json({ error: 'Lotação já cadastrada.' });
  }
});

// ======================= DASHBOARD =======================
router.get('/dashboard', (req: Request, res: Response) => {
  const { whereSql, params } = buildWhereLancamentos(req.query);

  const rows = queryAll<LancamentoJoinedRow>(
    `SELECT
      l.*,
      f.nome AS fornecedor_nome,
      v.id AS veiculo_id,
      v.modelo AS veiculo_modelo,
      v.status AS veiculo_status
    FROM lancamentos_gastos l
    INNER JOIN fornecedores f ON f.id = l.fornecedor_id
    LEFT JOIN veiculos v ON UPPER(v.placa) = UPPER(l.placa)
    ${whereSql}
    ORDER BY COALESCE(NULLIF(l.data_eciga, ''), l.criado_em) DESC, l.id DESC`,
    params,
  );

  const setoresList = queryAll<{ lotacao: string; projeto_atividade: string }>(
    'SELECT lotacao, projeto_atividade FROM setores_dotacoes',
  );
  const dotacaoDescMap: Record<string, string[]> = {};
  for (const s of setoresList) {
    if (!dotacaoDescMap[s.projeto_atividade]) dotacaoDescMap[s.projeto_atividade] = [];
    dotacaoDescMap[s.projeto_atividade].push(s.lotacao);
  }

  let totalGeral = 0;
  let totalPecas = 0;
  let totalServicos = 0;
  let totalVinculadoFrota = 0;
  let totalUsoGeral = 0;
  let totalPendentePagamento = 0;
  let qtdAlertas = 0;

  const porDotacaoMap: Record<string, { projeto_atividade: string; descricao: string; total_pecas: number; total_servicos: number; total_geral: number }> = {};
  const rankingVeiculosMap: Record<string, { placa: string; modelo: string; lotacao: string; status: string; total_pecas: number; total_servicos: number; total_geral: number; qtd_manutencoes: number }> = {};
  const semVinculoResumo = { total_pecas: 0, total_servicos: 0, total_geral: 0, qtd_lancamentos: 0 };
  const evolucaoMensalMap: Record<string, { mes_ano: string; total_pecas: number; total_servicos: number; total_geral: number }> = {};
  const porLotacaoMap: Record<string, { lotacao: string; total_pecas: number; total_servicos: number; total_geral: number }> = {};
  const porFornecedorMap: Record<string, { fornecedor_id: number; fornecedor_nome: string; total_pecas: number; total_servicos: number; total_geral: number }> = {};

  const lancamentosEnriquecidos = rows.map((row) => {
    const valor = Number(row.valor || 0);
    const isPeca = row.tipo_despesa === 'Peça';
    const semVinculo = isDespesaSemVinculo(row.placa, row.veiculo_id);
    const alertas = analisarAlertas(row);
    if (alertas.length > 0) qtdAlertas++;

    totalGeral += valor;
    if (isPeca) totalPecas += valor;
    else totalServicos += valor;

    if (semVinculo) {
      totalUsoGeral += valor;
      semVinculoResumo.qtd_lancamentos += 1;
      semVinculoResumo.total_geral += valor;
      if (isPeca) semVinculoResumo.total_pecas += valor;
      else semVinculoResumo.total_servicos += valor;
    } else {
      totalVinculadoFrota += valor;
      const placaKey = normalizarPlaca(row.placa);
      if (!rankingVeiculosMap[placaKey]) {
        rankingVeiculosMap[placaKey] = {
          placa: placaKey,
          modelo: row.veiculo_modelo || 'Não informado',
          lotacao: row.lotacao,
          status: row.veiculo_status || 'Ativo',
          total_pecas: 0,
          total_servicos: 0,
          total_geral: 0,
          qtd_manutencoes: 0,
        };
      }
      rankingVeiculosMap[placaKey].qtd_manutencoes += 1;
      rankingVeiculosMap[placaKey].total_geral += valor;
      if (isPeca) rankingVeiculosMap[placaKey].total_pecas += valor;
      else rankingVeiculosMap[placaKey].total_servicos += valor;
    }

    if (row.status_pagamento !== 'Pago') {
      totalPendentePagamento += valor;
    }

    const dotKey = String(row.projeto_atividade || '').trim() || 'SEM DOTAÇÃO';
    if (!porDotacaoMap[dotKey]) {
      porDotacaoMap[dotKey] = {
        projeto_atividade: dotKey,
        descricao: dotacaoDescMap[dotKey] ? dotacaoDescMap[dotKey].join(' / ') : 'Outros',
        total_pecas: 0,
        total_servicos: 0,
        total_geral: 0,
      };
    }
    porDotacaoMap[dotKey].total_geral += valor;
    if (isPeca) porDotacaoMap[dotKey].total_pecas += valor;
    else porDotacaoMap[dotKey].total_servicos += valor;

    const dataRef = (req.query.data_base === 'nf' ? row.data_envio_nf : row.data_eciga) || row.data_eciga || '';
    const mesAno = dataRef && dataRef.length >= 7 ? dataRef.slice(0, 7) : 'Sem Data';
    if (!evolucaoMensalMap[mesAno]) {
      evolucaoMensalMap[mesAno] = { mes_ano: mesAno, total_pecas: 0, total_servicos: 0, total_geral: 0 };
    }
    evolucaoMensalMap[mesAno].total_geral += valor;
    if (isPeca) evolucaoMensalMap[mesAno].total_pecas += valor;
    else evolucaoMensalMap[mesAno].total_servicos += valor;

    const lotKey = row.lotacao || 'Não Informada';
    if (!porLotacaoMap[lotKey]) {
      porLotacaoMap[lotKey] = { lotacao: lotKey, total_pecas: 0, total_servicos: 0, total_geral: 0 };
    }
    porLotacaoMap[lotKey].total_geral += valor;
    if (isPeca) porLotacaoMap[lotKey].total_pecas += valor;
    else porLotacaoMap[lotKey].total_servicos += valor;

    const fornKey = String(row.fornecedor_id);
    if (!porFornecedorMap[fornKey]) {
      porFornecedorMap[fornKey] = {
        fornecedor_id: row.fornecedor_id,
        fornecedor_nome: row.fornecedor_nome,
        total_pecas: 0,
        total_servicos: 0,
        total_geral: 0,
      };
    }
    porFornecedorMap[fornKey].total_geral += valor;
    if (isPeca) porFornecedorMap[fornKey].total_pecas += valor;
    else porFornecedorMap[fornKey].total_servicos += valor;

    return { ...row, sem_vinculo: semVinculo, alertas };
  });

  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

  res.json({
    ultimo_sync: getLastSyncTimestamp(),
    kpis: {
      total_geral: round2(totalGeral),
      total_pecas: round2(totalPecas),
      total_servicos: round2(totalServicos),
      total_vinculado_frota: round2(totalVinculadoFrota),
      total_uso_geral: round2(totalUsoGeral),
      total_pendente_pagamento: round2(totalPendentePagamento),
      qtd_lancamentos: rows.length,
      qtd_alertas: qtdAlertas,
    },
    por_dotacao: Object.values(porDotacaoMap)
      .map((d) => ({
        ...d,
        total_pecas: round2(d.total_pecas),
        total_servicos: round2(d.total_servicos),
        total_geral: round2(d.total_geral),
        percentual: totalGeral > 0 ? round2((d.total_geral / totalGeral) * 100) : 0,
      }))
      .sort((a, b) => b.total_geral - a.total_geral),
    ranking_veiculos: Object.values(rankingVeiculosMap)
      .map((v) => ({
        ...v,
        total_pecas: round2(v.total_pecas),
        total_servicos: round2(v.total_servicos),
        total_geral: round2(v.total_geral),
      }))
      .sort((a, b) => b.total_geral - a.total_geral),
    resumo_sem_vinculo: {
      total_pecas: round2(semVinculoResumo.total_pecas),
      total_servicos: round2(semVinculoResumo.total_servicos),
      total_geral: round2(semVinculoResumo.total_geral),
      qtd_lancamentos: semVinculoResumo.qtd_lancamentos,
    },
    evolucao_mensal: Object.values(evolucaoMensalMap)
      .sort((a, b) => a.mes_ano.localeCompare(b.mes_ano))
      .map((m) => ({
        ...m,
        total_pecas: round2(m.total_pecas),
        total_servicos: round2(m.total_servicos),
        total_geral: round2(m.total_geral),
      })),
    por_lotacao: Object.values(porLotacaoMap)
      .sort((a, b) => b.total_geral - a.total_geral)
      .map((l) => ({
        ...l,
        total_pecas: round2(l.total_pecas),
        total_servicos: round2(l.total_servicos),
        total_geral: round2(l.total_geral),
      })),
    por_fornecedor: Object.values(porFornecedorMap)
      .sort((a, b) => b.total_geral - a.total_geral)
      .map((f) => ({
        ...f,
        total_pecas: round2(f.total_pecas),
        total_servicos: round2(f.total_servicos),
        total_geral: round2(f.total_geral),
      })),
    lancamentos: lancamentosEnriquecidos,
  });
});

// ======================= VEÍCULOS =======================
router.get('/veiculos', (_req: Request, res: Response) => {
  const rows = queryAll(`
    SELECT
      v.*,
      COALESCE(SUM(CASE WHEN l.tipo_despesa = 'Peça' THEN l.valor ELSE 0 END), 0) AS total_pecas,
      COALESCE(SUM(CASE WHEN l.tipo_despesa = 'Serviços' THEN l.valor ELSE 0 END), 0) AS total_servicos,
      COALESCE(SUM(l.valor), 0) AS total_gasto,
      COUNT(l.id) AS qtd_lancamentos
    FROM veiculos v
    LEFT JOIN lancamentos_gastos l ON UPPER(l.placa) = UPPER(v.placa)
    GROUP BY v.id
    ORDER BY v.placa ASC
  `);
  res.json(rows);
});

router.post('/veiculos', (req: Request, res: Response) => {
  const body = req.body as Record<string, unknown>;
  const placa = normalizarPlaca(body.placa);
  const modelo = String(body.modelo || '').trim();
  const lotacao = String(body.lotacao || '').trim();
  const projeto_atividade = String(body.projeto_atividade || '').trim();
  const status = String(body.status || 'Ativo');

  if (!validarFormatoPlaca(placa)) {
    return res.status(400).json({
      error: 'Placa inválida. Use padrão antigo (AAA-0000), Mercosul (AAA0A00) ou USO GERAL / SEM PLACAS / MOTOR.',
    });
  }
  if (!modelo || !lotacao || !projeto_atividade) {
    return res.status(400).json({ error: 'Modelo, Lotação e Projeto/Atividade são obrigatórios.' });
  }

  try {
    const id = runQuery(
      'INSERT INTO veiculos (placa, modelo, lotacao, projeto_atividade, status) VALUES (?, ?, ?, ?, ?)',
      [placa, modelo, lotacao, projeto_atividade, status],
    );
    return res.status(201).json(queryOne('SELECT * FROM veiculos WHERE id = ?', [id]));
  } catch {
    return res.status(409).json({ error: `Já existe veículo cadastrado com a placa ${placa}.` });
  }
});

router.put('/veiculos/:id', (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const existing = queryOne<{
    id: number;
    placa: string;
    modelo: string;
    lotacao: string;
    projeto_atividade: string;
    status: string;
  }>('SELECT * FROM veiculos WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Veículo não encontrado.' });

  const body = req.body as Record<string, unknown>;
  const placa = normalizarPlaca(body.placa || existing.placa);
  const modelo = String(body.modelo || existing.modelo).trim();
  const lotacao = String(body.lotacao || existing.lotacao).trim();
  const projeto_atividade = String(body.projeto_atividade || existing.projeto_atividade).trim();
  const status = String(body.status || existing.status);

  if (!validarFormatoPlaca(placa)) return res.status(400).json({ error: 'Formato de placa inválido.' });

  try {
    runQuery(
      `UPDATE veiculos SET placa = ?, modelo = ?, lotacao = ?, projeto_atividade = ?, status = ?, atualizado_em = datetime('now', 'localtime') WHERE id = ?`,
      [placa, modelo, lotacao, projeto_atividade, status, id],
    );
    return res.json(queryOne('SELECT * FROM veiculos WHERE id = ?', [id]));
  } catch {
    return res.status(409).json({ error: 'Placa já utilizada por outro veículo.' });
  }
});

router.post('/veiculos/:id/transferir', (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const existing = queryOne<{
    id: number;
    placa: string;
    lotacao: string;
    projeto_atividade: string;
  }>('SELECT * FROM veiculos WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Veículo não encontrado.' });

  const body = req.body as Record<string, unknown>;
  const nova_lotacao = String(body.nova_lotacao || '').trim();
  const novo_projeto = String(body.novo_projeto_atividade || '').trim();
  const motivo = String(body.motivo || 'Remanejamento operacional').trim();
  const data_transferencia = String(body.data_transferencia || new Date().toISOString().slice(0, 10));

  if (!nova_lotacao || !novo_projeto) {
    return res.status(400).json({ error: 'Nova lotação e nova dotação são obrigatórias.' });
  }

  runQuery(
    `INSERT INTO historico_lotacoes
      (veiculo_id, placa, lotacao_anterior, lotacao_nova, dotacao_anterior, dotacao_nova, motivo, data_transferencia)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, existing.placa, existing.lotacao, nova_lotacao, existing.projeto_atividade, novo_projeto, motivo, data_transferencia],
    false,
  );

  runQuery(
    `UPDATE veiculos SET lotacao = ?, projeto_atividade = ?, atualizado_em = datetime('now', 'localtime') WHERE id = ?`,
    [nova_lotacao, novo_projeto, id],
  );

  return res.json(queryOne('SELECT * FROM veiculos WHERE id = ?', [id]));
});

router.get('/veiculos/:id/historico', (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const veiculo = queryOne<{ placa: string }>('SELECT * FROM veiculos WHERE id = ?', [id]);
  if (!veiculo) return res.status(404).json({ error: 'Veículo não encontrado.' });

  const transferencias = queryAll(
    'SELECT * FROM historico_lotacoes WHERE veiculo_id = ? ORDER BY data_transferencia DESC, id DESC',
    [id],
  );

  const manutencoes = queryAll(
    `SELECT l.*, f.nome AS fornecedor_nome
     FROM lancamentos_gastos l
     INNER JOIN fornecedores f ON f.id = l.fornecedor_id
     WHERE UPPER(l.placa) = UPPER(?)
     ORDER BY COALESCE(NULLIF(l.data_eciga, ''), l.criado_em) DESC, l.id DESC`,
    [veiculo.placa],
  );

  return res.json({ veiculo, transferencias, manutencoes });
});

router.delete('/veiculos/:id', (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const existing = queryOne('SELECT id FROM veiculos WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Veículo não encontrado.' });
  runQuery('DELETE FROM veiculos WHERE id = ?', [id]);
  return res.json({ ok: true });
});

// ======================= FORNECEDORES =======================
router.get('/fornecedores', (_req: Request, res: Response) => {
  const rows = queryAll(`
    SELECT f.*, COALESCE(SUM(l.valor), 0) AS total_faturado, COUNT(l.id) AS qtd_lancamentos
    FROM fornecedores f
    LEFT JOIN lancamentos_gastos l ON l.fornecedor_id = f.id
    GROUP BY f.id
    ORDER BY f.nome ASC
  `);
  res.json(rows);
});

router.post('/fornecedores', (req: Request, res: Response) => {
  const body = req.body as Record<string, unknown>;
  const nome = String(body.nome || '').trim();
  const categoria_padrao = String(body.categoria_padrao || 'Misto');
  const cnpj_contato = String(body.cnpj_contato || '').trim();
  if (!nome) return res.status(400).json({ error: 'Nome/Razão Social é obrigatório.' });

  try {
    const id = runQuery(
      'INSERT INTO fornecedores (nome, categoria_padrao, cnpj_contato) VALUES (?, ?, ?)',
      [nome, categoria_padrao, cnpj_contato],
    );
    return res.status(201).json(queryOne('SELECT * FROM fornecedores WHERE id = ?', [id]));
  } catch {
    return res.status(409).json({ error: 'Fornecedor já cadastrado.' });
  }
});

router.put('/fornecedores/:id', (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const existing = queryOne<{ nome: string; categoria_padrao: string; cnpj_contato: string }>(
    'SELECT * FROM fornecedores WHERE id = ?',
    [id],
  );
  if (!existing) return res.status(404).json({ error: 'Fornecedor não encontrado.' });

  const body = req.body as Record<string, unknown>;
  const nome = String(body.nome || existing.nome).trim();
  const categoria_padrao = String(body.categoria_padrao || existing.categoria_padrao);
  const cnpj_contato = String(body.cnpj_contato ?? existing.cnpj_contato).trim();

  try {
    runQuery(
      'UPDATE fornecedores SET nome = ?, categoria_padrao = ?, cnpj_contato = ? WHERE id = ?',
      [nome, categoria_padrao, cnpj_contato, id],
    );
    return res.json(queryOne('SELECT * FROM fornecedores WHERE id = ?', [id]));
  } catch {
    return res.status(409).json({ error: 'Nome já utilizado por outro fornecedor.' });
  }
});

router.delete('/fornecedores/:id', (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const vinculado = queryOne<{ total: number }>(
    'SELECT COUNT(*) AS total FROM lancamentos_gastos WHERE fornecedor_id = ?',
    [id],
  );
  if (vinculado && vinculado.total > 0) {
    return res.status(400).json({ error: `Existem ${vinculado.total} lançamentos vinculados a este fornecedor.` });
  }
  runQuery('DELETE FROM fornecedores WHERE id = ?', [id]);
  return res.json({ ok: true });
});

// ======================= LANÇAMENTOS =======================
router.get('/lancamentos', (req: Request, res: Response) => {
  const { whereSql, params } = buildWhereLancamentos(req.query);
  const rows = queryAll<LancamentoJoinedRow>(
    `SELECT l.*, f.nome AS fornecedor_nome, v.id AS veiculo_id, v.modelo AS veiculo_modelo
     FROM lancamentos_gastos l
     INNER JOIN fornecedores f ON f.id = l.fornecedor_id
     LEFT JOIN veiculos v ON UPPER(v.placa) = UPPER(l.placa)
     ${whereSql}
     ORDER BY l.id DESC`,
    params,
  );

  const enriched = rows.map((r) => ({
    ...r,
    sem_vinculo: isDespesaSemVinculo(r.placa, r.veiculo_id),
    alertas: analisarAlertas(r),
  }));

  if (req.query.somente_alertas === '1') {
    return res.json(enriched.filter((r) => r.alertas.length > 0));
  }

  return res.json(enriched);
});

router.post('/lancamentos', (req: Request, res: Response) => {
  const body = req.body as Record<string, unknown>;
  const fornecedor_id = Number(body.fornecedor_id);
  const tipo_despesa = body.tipo_despesa === 'Peça' ? 'Peça' : 'Serviços';
  const placa = normalizarPlaca(body.placa || 'USO GERAL');
  const valor = Number(body.valor);

  if (!fornecedor_id || !queryOne('SELECT id FROM fornecedores WHERE id = ?', [fornecedor_id])) {
    return res.status(400).json({ error: 'Selecione um fornecedor válido.' });
  }
  if (!Number.isFinite(valor) || valor < 0) {
    return res.status(400).json({ error: 'Informe um valor monetário válido.' });
  }

  const veiculo = queryOne<{ lotacao: string; projeto_atividade: string }>(
    'SELECT lotacao, projeto_atividade FROM veiculos WHERE UPPER(placa) = UPPER(?)',
    [placa],
  );
  let lotacao = String(body.lotacao || '').trim();
  let projeto_atividade = String(body.projeto_atividade || '').trim();

  if (veiculo && !lotacao) lotacao = veiculo.lotacao;
  if (veiculo && !projeto_atividade) projeto_atividade = veiculo.projeto_atividade;
  if (!lotacao) lotacao = 'Coordenação Geral';
  if (!projeto_atividade) {
    const setor = queryOne<{ projeto_atividade: string }>(
      'SELECT projeto_atividade FROM setores_dotacoes WHERE lotacao = ?',
      [lotacao],
    );
    projeto_atividade = setor ? setor.projeto_atividade : '';
  }

  const status_pagamento = body.status_pagamento === 'Pago' ? 'Pago' : 'Pendente';
  const data_pagamento =
    status_pagamento === 'Pago' ? String(body.data_pagamento || new Date().toISOString().slice(0, 10)) : '';

  const sit = String(body.situacao_empenho || 'ESTIMATIVO');
  const id = runQuery(
    `INSERT INTO lancamentos_gastos (
      fornecedor_id, tipo_despesa, numero_orcamento, data_eciga, identificador_eciga_1,
      placa, lotacao, projeto_atividade, valor, numero_empenho, situacao_empenho,
      numero_nf, identificador_eciga_2, data_envio_nf, status_pagamento, data_pagamento, observacoes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      fornecedor_id,
      tipo_despesa,
      String(body.numero_orcamento || 'NÃO TEM').trim(),
      String(body.data_eciga || '').trim(),
      String(body.identificador_eciga_1 || '').trim(),
      placa,
      lotacao,
      projeto_atividade,
      Math.round((valor + Number.EPSILON) * 100) / 100,
      String(body.numero_empenho || '').trim(),
      SITUACOES_EMPENHO.includes(sit) ? sit : 'ESTIMATIVO',
      String(body.numero_nf || '').trim(),
      String(body.identificador_eciga_2 || '').trim(),
      String(body.data_envio_nf || '').trim(),
      status_pagamento,
      data_pagamento,
      String(body.observacoes || '').trim(),
    ],
  );

  return res.status(201).json(queryOne('SELECT * FROM lancamentos_gastos WHERE id = ?', [id]));
});

router.put('/lancamentos/:id', (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const existing = queryOne<LancamentoJoinedRow>('SELECT * FROM lancamentos_gastos WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Lançamento não encontrado.' });

  const body = req.body as Record<string, unknown>;
  const fornecedor_id = Number(body.fornecedor_id || existing.fornecedor_id);
  const tipo_despesa = body.tipo_despesa === 'Peça' ? 'Peça' : body.tipo_despesa === 'Serviços' ? 'Serviços' : existing.tipo_despesa;
  const placa = normalizarPlaca(body.placa ?? existing.placa);
  const valor = Number(body.valor ?? existing.valor);

  const lotacao = String(body.lotacao ?? existing.lotacao).trim();
  let projeto_atividade = String(body.projeto_atividade ?? existing.projeto_atividade).trim();

  if (!projeto_atividade && lotacao) {
    const setor = queryOne<{ projeto_atividade: string }>(
      'SELECT projeto_atividade FROM setores_dotacoes WHERE lotacao = ?',
      [lotacao],
    );
    if (setor) projeto_atividade = setor.projeto_atividade;
  }

  const status_pagamento = body.status_pagamento === 'Pago' ? 'Pago' : body.status_pagamento === 'Pendente' ? 'Pendente' : existing.status_pagamento;
  const data_pagamento =
    status_pagamento === 'Pago'
      ? String(body.data_pagamento || existing.data_pagamento || new Date().toISOString().slice(0, 10))
      : '';

  const sit = String(body.situacao_empenho || existing.situacao_empenho);

  runQuery(
    `UPDATE lancamentos_gastos SET
      fornecedor_id = ?, tipo_despesa = ?, numero_orcamento = ?, data_eciga = ?, identificador_eciga_1 = ?,
      placa = ?, lotacao = ?, projeto_atividade = ?, valor = ?, numero_empenho = ?, situacao_empenho = ?,
      numero_nf = ?, identificador_eciga_2 = ?, data_envio_nf = ?, status_pagamento = ?, data_pagamento = ?,
      observacoes = ?, atualizado_em = datetime('now', 'localtime')
    WHERE id = ?`,
    [
      fornecedor_id,
      tipo_despesa,
      String(body.numero_orcamento ?? existing.numero_orcamento).trim(),
      String(body.data_eciga ?? existing.data_eciga).trim(),
      String(body.identificador_eciga_1 ?? existing.identificador_eciga_1).trim(),
      placa,
      lotacao,
      projeto_atividade,
      Math.round((valor + Number.EPSILON) * 100) / 100,
      String(body.numero_empenho ?? existing.numero_empenho).trim(),
      SITUACOES_EMPENHO.includes(sit) ? sit : existing.situacao_empenho,
      String(body.numero_nf ?? existing.numero_nf).trim(),
      String(body.identificador_eciga_2 ?? existing.identificador_eciga_2).trim(),
      String(body.data_envio_nf ?? existing.data_envio_nf).trim(),
      status_pagamento,
      data_pagamento,
      String(body.observacoes ?? existing.observacoes).trim(),
      id,
    ],
  );

  return res.json(queryOne('SELECT * FROM lancamentos_gastos WHERE id = ?', [id]));
});

router.patch('/lancamentos/:id/pagar', (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const existing = queryOne('SELECT id FROM lancamentos_gastos WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Lançamento não encontrado.' });

  const body = req.body as Record<string, unknown>;
  const data_pagamento = String(body.data_pagamento || new Date().toISOString().slice(0, 10));
  runQuery(
    `UPDATE lancamentos_gastos SET status_pagamento = 'Pago', data_pagamento = ?, atualizado_em = datetime('now', 'localtime') WHERE id = ?`,
    [data_pagamento, id],
  );
  return res.json(queryOne('SELECT * FROM lancamentos_gastos WHERE id = ?', [id]));
});

router.delete('/lancamentos/:id', (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const existing = queryOne('SELECT id FROM lancamentos_gastos WHERE id = ?', [id]);
  if (!existing) return res.status(404).json({ error: 'Lançamento não encontrado.' });
  runQuery('DELETE FROM lancamentos_gastos WHERE id = ?', [id]);
  return res.json({ ok: true });
});

export default router;
