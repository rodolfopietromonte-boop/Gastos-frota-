import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Response } from 'express';
import initSqlJs, { type Database } from 'sql.js';
import XLSX from 'xlsx';
import {
  FORNECEDORES_PADRAO,
  MODELOS_FROTA,
  PLANILHA_2026_ROWS,
  SETORES_DOTACOES_PADRAO,
} from './seedData.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const DB_PATH = path.join(DATA_DIR, 'frota_sms.sqlite');
export const EXCEL_PATH = path.join(DATA_DIR, 'Gastos_2026_com_Dashboard.xlsx');

let dbInstance: Database | null = null;
let isWritingExcel = false;
let lastSyncTimestamp = new Date().toISOString();
const sseClients = new Set<Response>();

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function normalizarPlaca(placa: unknown): string {
  let p = String(placa || '').trim().toUpperCase();
  p = p.replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ');
  return p;
}

export function parseMoedaBRL(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.round(val * 100) / 100;
  }
  let str = String(val || '0').replace(/R\$\s?/gi, '').trim();
  if (!str) return 0;
  if (str.includes(',') && str.includes('.')) {
    str = str.replace(/\./g, '').replace(',', '.');
  } else if (str.includes(',')) {
    str = str.replace(',', '.');
  }
  const num = Number.parseFloat(str);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : 0;
}

export function formatBRL(num: number): string {
  return Number(num || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
  if (!dbInstance) throw new Error('Banco de dados não inicializado.');
  const stmt = dbInstance.prepare(sql);
  try {
    stmt.bind(params);
    const rows: T[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as T);
    }
    return rows;
  } finally {
    stmt.free();
  }
}

export function queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T | null {
  const rows = queryAll<T>(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

export function runQuery(sql: string, params: unknown[] = [], autoSave = true): number | null {
  if (!dbInstance) throw new Error('Banco de dados não inicializado.');
  dbInstance.run(sql, params);
  const res = queryOne<{ id: number }>('SELECT last_insert_rowid() AS id');
  if (autoSave) saveDatabase();
  return res ? Number(res.id) : null;
}

export function getLastSyncTimestamp(): string {
  return lastSyncTimestamp;
}

export function broadcastUpdate(reason = 'sync'): void {
  lastSyncTimestamp = new Date().toISOString();
  const payload = JSON.stringify({
    type: 'sync',
    reason,
    timestamp: lastSyncTimestamp,
  });
  for (const res of sseClients) {
    try {
      res.write(`data: ${payload}\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
}

export function registerSseClient(res: Response): void {
  sseClients.add(res);
  res.write(`data: ${JSON.stringify({ type: 'connected', timestamp: lastSyncTimestamp })}\n\n`);
  res.on('close', () => {
    sseClients.delete(res);
  });
}

export function exportDatabaseToExcel(): void {
  if (!dbInstance) return;
  ensureDataDir();
  isWritingExcel = true;
  try {
    const resumoRows = queryAll<{
      Veiculo: string;
      Servico: number;
      Pecas: number;
      Total: number;
    }>(`
      SELECT
        l.placa AS Veiculo,
        ROUND(SUM(CASE WHEN l.tipo_despesa = 'Serviços' THEN l.valor ELSE 0 END), 2) AS Servico,
        ROUND(SUM(CASE WHEN l.tipo_despesa = 'Peça' THEN l.valor ELSE 0 END), 2) AS Pecas,
        ROUND(SUM(l.valor), 2) AS Total
      FROM lancamentos_gastos l
      GROUP BY UPPER(l.placa)
      ORDER BY l.placa COLLATE NOCASE ASC
    `);

    let totalServ = 0;
    let totalPec = 0;
    let totalGer = 0;

    const sheetDashboardData = resumoRows.map((r) => {
      totalServ += Number(r.Servico || 0);
      totalPec += Number(r.Pecas || 0);
      totalGer += Number(r.Total || 0);
      return {
        'Veículo': r.Veiculo,
        'Serviço': formatBRL(r.Servico),
        'Peças': formatBRL(r.Pecas),
        'Total': formatBRL(r.Total),
      };
    });

    sheetDashboardData.push({
      'Veículo': 'Total geral',
      'Serviço': formatBRL(totalServ),
      'Peças': formatBRL(totalPec),
      'Total': formatBRL(totalGer),
    });

    const lancamentosRows = queryAll(`
      SELECT
        l.id AS "ID",
        f.nome AS "Fornecedor",
        l.tipo_despesa AS "Tipo de Despesa",
        l.numero_orcamento AS "Nº Orçamento",
        l.data_eciga AS "Data E-Ciga",
        l.identificador_eciga_1 AS "Identificador E-Ciga 1",
        l.placa AS "Placa",
        l.lotacao AS "Lotação",
        l.projeto_atividade AS "Projeto/Atividade",
        l.valor AS "Valor (R$)",
        l.numero_empenho AS "Nº Empenho",
        l.situacao_empenho AS "Situação Empenho",
        l.numero_nf AS "Nº Nota Fiscal",
        l.identificador_eciga_2 AS "Identificador E-Ciga 2",
        l.data_envio_nf AS "Data Envio NF",
        l.status_pagamento AS "Status Pagamento",
        l.data_pagamento AS "Data Pagamento",
        l.observacoes AS "Observações"
      FROM lancamentos_gastos l
      INNER JOIN fornecedores f ON f.id = l.fornecedor_id
      ORDER BY l.id DESC
    `);

    const wb = XLSX.utils.book_new();
    const wsDash = XLSX.utils.json_to_sheet(sheetDashboardData);
    wsDash['!cols'] = [{ wch: 28 }, { wch: 16 }, { wch: 16 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, wsDash, 'Dashboard');

    const wsLanc = XLSX.utils.json_to_sheet(lancamentosRows);
    wsLanc['!cols'] = [
      { wch: 8 }, { wch: 36 }, { wch: 14 }, { wch: 15 }, { wch: 13 },
      { wch: 22 }, { wch: 22 }, { wch: 22 }, { wch: 15 }, { wch: 14 },
      { wch: 15 }, { wch: 22 }, { wch: 15 }, { wch: 22 }, { wch: 14 },
      { wch: 14 }, { wch: 14 }, { wch: 40 },
    ];
    XLSX.utils.book_append_sheet(wb, wsLanc, 'Lancamentos');

    XLSX.writeFile(wb, EXCEL_PATH);
  } catch (err) {
    console.error('[EXCEL EXPORT ERROR]', err);
  } finally {
    setTimeout(() => {
      isWritingExcel = false;
    }, 500);
  }
}

export function saveDatabase(syncExcel = true, reason = 'db_update'): void {
  if (!dbInstance) return;
  ensureDataDir();
  const binaryArray = dbInstance.export();
  fs.writeFileSync(DB_PATH, Buffer.from(binaryArray));
  if (syncExcel) {
    exportDatabaseToExcel();
  }
  broadcastUpdate(reason);
}

function createSchema(): void {
  if (!dbInstance) return;
  dbInstance.run(`PRAGMA foreign_keys = ON;`);

  dbInstance.run(`
    CREATE TABLE IF NOT EXISTS setores_dotacoes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lotacao TEXT NOT NULL UNIQUE,
      projeto_atividade TEXT NOT NULL,
      descricao_dotacao TEXT
    );
  `);

  dbInstance.run(`
    CREATE TABLE IF NOT EXISTS veiculos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      placa TEXT NOT NULL UNIQUE,
      modelo TEXT NOT NULL,
      lotacao TEXT NOT NULL,
      projeto_atividade TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Ativo',
      criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      atualizado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );
  `);

  dbInstance.run(`
    CREATE TABLE IF NOT EXISTS historico_lotacoes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      veiculo_id INTEGER NOT NULL,
      placa TEXT NOT NULL,
      lotacao_anterior TEXT NOT NULL,
      lotacao_nova TEXT NOT NULL,
      dotacao_anterior TEXT NOT NULL,
      dotacao_nova TEXT NOT NULL,
      motivo TEXT,
      data_transferencia TEXT NOT NULL,
      criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (veiculo_id) REFERENCES veiculos(id) ON DELETE CASCADE
    );
  `);

  dbInstance.run(`
    CREATE TABLE IF NOT EXISTS fornecedores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL UNIQUE,
      categoria_padrao TEXT NOT NULL DEFAULT 'Misto',
      cnpj_contato TEXT DEFAULT '',
      criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );
  `);

  dbInstance.run(`
    CREATE TABLE IF NOT EXISTS lancamentos_gastos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fornecedor_id INTEGER NOT NULL,
      tipo_despesa TEXT NOT NULL CHECK (tipo_despesa IN ('Peça', 'Serviços')),
      numero_orcamento TEXT DEFAULT 'NÃO TEM',
      data_eciga TEXT DEFAULT '',
      identificador_eciga_1 TEXT DEFAULT '',
      placa TEXT NOT NULL,
      lotacao TEXT NOT NULL,
      projeto_atividade TEXT DEFAULT '',
      valor REAL NOT NULL DEFAULT 0,
      numero_empenho TEXT DEFAULT '',
      situacao_empenho TEXT NOT NULL DEFAULT 'ESTIMATIVO',
      numero_nf TEXT DEFAULT '',
      identificador_eciga_2 TEXT DEFAULT '',
      data_envio_nf TEXT DEFAULT '',
      status_pagamento TEXT NOT NULL DEFAULT 'Pendente',
      data_pagamento TEXT DEFAULT '',
      observacoes TEXT DEFAULT '',
      criado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      atualizado_em TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (fornecedor_id) REFERENCES fornecedores(id) ON DELETE RESTRICT
    );
  `);

  dbInstance.run(`CREATE INDEX IF NOT EXISTS idx_lancamentos_placa ON lancamentos_gastos(placa);`);
  dbInstance.run(`CREATE INDEX IF NOT EXISTS idx_lancamentos_eciga ON lancamentos_gastos(data_eciga);`);
  dbInstance.run(`CREATE INDEX IF NOT EXISTS idx_lancamentos_nf ON lancamentos_gastos(data_envio_nf);`);
  dbInstance.run(`CREATE INDEX IF NOT EXISTS idx_lancamentos_dotacao ON lancamentos_gastos(projeto_atividade);`);
}

function seedInitialData(): void {
  const countSetores = queryOne<{ total: number }>('SELECT COUNT(*) AS total FROM setores_dotacoes');
  if (!countSetores || countSetores.total === 0) {
    for (const s of SETORES_DOTACOES_PADRAO) {
      runQuery(
        'INSERT INTO setores_dotacoes (lotacao, projeto_atividade, descricao_dotacao) VALUES (?, ?, ?)',
        [s.lotacao, s.projeto_atividade, s.descricao_dotacao],
        false,
      );
    }
  }

  const countForn = queryOne<{ total: number }>('SELECT COUNT(*) AS total FROM fornecedores');
  if (!countForn || countForn.total === 0) {
    for (const f of FORNECEDORES_PADRAO) {
      runQuery('INSERT INTO fornecedores (nome, categoria_padrao, cnpj_contato) VALUES (?, ?, ?)', f, false);
    }
  }

  const countLanc = queryOne<{ total: number }>('SELECT COUNT(*) AS total FROM lancamentos_gastos');
  if (countLanc && countLanc.total > 0) {
    if (!fs.existsSync(EXCEL_PATH)) exportDatabaseToExcel();
    return;
  }

  const fornecedores = queryAll<{ id: number; nome: string; categoria_padrao: string }>(
    'SELECT id, nome, categoria_padrao FROM fornecedores ORDER BY id ASC',
  );
  const fornServ = fornecedores.find((f) => f.categoria_padrao === 'Serviços')?.id || fornecedores[0].id;
  const fornPeca = fornecedores.find((f) => f.categoria_padrao === 'Peças')?.id || fornecedores[0].id;
  const fornBorr = fornecedores.find((f) => f.nome.includes('Borracharia'))?.id || fornServ;
  const fornDetran = fornecedores.find((f) => f.nome.includes('DETRAN'))?.id || fornServ;
  const fornDiesel = fornecedores.find((f) => f.nome.includes('Diesel'))?.id || fornServ;

  const setores = queryAll<{ lotacao: string; projeto_atividade: string }>(
    'SELECT lotacao, projeto_atividade FROM setores_dotacoes ORDER BY id ASC',
  );

  PLANILHA_2026_ROWS.forEach((item, idx) => {
    const placaNorm = normalizarPlaca(item.placa);
    const setor = setores[idx % setores.length];
    const modelo = MODELOS_FROTA[idx % MODELOS_FROTA.length];

    if (!item.semVinculo) {
      const status = idx % 19 === 0 ? 'Em Manutenção' : 'Ativo';
      runQuery(
        'INSERT OR IGNORE INTO veiculos (placa, modelo, lotacao, projeto_atividade, status) VALUES (?, ?, ?, ?, ?)',
        [placaNorm, modelo, setor.lotacao, setor.projeto_atividade, status],
        false,
      );
    }

    const mesNum = String((idx % 11) + 1).padStart(2, '0');
    const diaNum = String((idx % 25) + 1).padStart(2, '0');
    const dataEciga = `2026-${mesNum}-${diaNum}`;
    const dataNf = `2026-${mesNum}-${String(Math.min(28, Number(diaNum) + 3)).padStart(2, '0')}`;
    const dataPag = `2026-${mesNum}-${String(Math.min(28, Number(diaNum) + 5)).padStart(2, '0')}`;

    const isTaxaDetran = item.servico > 0 && item.servico < 400 && item.pecas === 0 && !item.semVinculo;
    const isPendente = idx % 14 === 0;
    const isEstimativoSemNf = idx % 17 === 0;

    if (item.servico > 0) {
      const fornId = isTaxaDetran ? fornDetran : idx % 3 === 0 ? fornDiesel : idx % 4 === 0 ? fornBorr : fornServ;
      const situacao = isEstimativoSemNf ? 'ESTIMATIVO' : idx % 2 === 0 ? 'REALIZADO' : 'EMPENHADO E FINALIZADO';
      const nf = isEstimativoSemNf ? '' : isTaxaDetran ? `DUA-${10200 + idx}` : `NF-${40100 + idx}`;
      const statusPag = isEstimativoSemNf || isPendente ? 'Pendente' : 'Pago';
      const obs = isEstimativoSemNf
        ? 'Pendente para assinar autorização de serviço na Diretoria'
        : isPendente
          ? `Nota arquivada sem motivo - verificar CI ${110 + idx}/2026`
          : isTaxaDetran
            ? 'Licenciamento / Taxa DETRAN 2026'
            : 'Execução vinculada à planilha Gastos 2026';

      runQuery(
        `INSERT INTO lancamentos_gastos (
          fornecedor_id, tipo_despesa, numero_orcamento, data_eciga, identificador_eciga_1,
          placa, lotacao, projeto_atividade, valor, numero_empenho, situacao_empenho,
          numero_nf, identificador_eciga_2, data_envio_nf, status_pagamento, data_pagamento, observacoes
        ) VALUES (?, 'Serviços', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          fornId,
          isTaxaDetran ? 'NÃO TEM' : `ORC-2026/${String(idx + 1).padStart(3, '0')}`,
          dataEciga,
          `eciga-os-26-${String(idx + 1).padStart(4, '0')}s`,
          placaNorm,
          setor.lotacao,
          setor.projeto_atividade,
          item.servico,
          `${1000 + idx}/2026`,
          situacao,
          nf,
          nf ? `eciga-nf-26-${String(idx + 1).padStart(4, '0')}s` : '',
          nf ? dataNf : '',
          statusPag,
          statusPag === 'Pago' ? dataPag : '',
          obs,
        ],
        false,
      );
    }

    if (item.pecas > 0) {
      const situacao = idx % 15 === 0 ? 'ESTIMATIVO' : idx % 2 === 0 ? 'EMPENHADO E FINALIZADO' : 'REALIZADO';
      const nf = situacao === 'ESTIMATIVO' ? '' : `NF-${80200 + idx}`;
      const statusPag = situacao === 'ESTIMATIVO' ? 'Pendente' : 'Pago';
      const obs = situacao === 'ESTIMATIVO'
        ? 'Aguardando emissão de NF de peças pelo fornecedor'
        : 'Fornecimento de peças vinculada à planilha Gastos 2026';

      runQuery(
        `INSERT INTO lancamentos_gastos (
          fornecedor_id, tipo_despesa, numero_orcamento, data_eciga, identificador_eciga_1,
          placa, lotacao, projeto_atividade, valor, numero_empenho, situacao_empenho,
          numero_nf, identificador_eciga_2, data_envio_nf, status_pagamento, data_pagamento, observacoes
        ) VALUES (?, 'Peça', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          fornPeca,
          `ORC-2026/${String(idx + 1).padStart(3, '0')}P`,
          dataEciga,
          `eciga-os-26-${String(idx + 1).padStart(4, '0')}p`,
          placaNorm,
          setor.lotacao,
          setor.projeto_atividade,
          item.pecas,
          `${2000 + idx}/2026`,
          situacao,
          nf,
          nf ? `eciga-nf-26-${String(idx + 1).padStart(4, '0')}p` : '',
          nf ? dataNf : '',
          statusPag,
          statusPag === 'Pago' ? dataPag : '',
          obs,
        ],
        false,
      );
    }
  });

  saveDatabase(true, 'initial_seed');
}

export function syncFromExcelBuffer(
  buffer: Buffer,
  sourceLabel = 'excel_sync',
): { mode: string; processados?: number; ajustados?: number; inseridos?: number } {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const sheetNames = wb.SheetNames || [];
  if (sheetNames.length === 0) throw new Error('Planilha sem abas válidas.');

  const targetSheetName = sheetNames.includes('Dashboard') ? 'Dashboard' : sheetNames[0];
  const firstSheet = wb.Sheets[targetSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });

  const firstKeys = rows.length > 0 ? Object.keys(rows[0]).map((k) => k.toLowerCase()) : [];
  const isResumoDashboard =
    firstKeys.some((k) => k.includes('veículo') || k.includes('veiculo')) &&
    firstKeys.some((k) => k.includes('serviço') || k.includes('servico')) &&
    firstKeys.some((k) => k.includes('peças') || k.includes('pecas'));

  const fornecedores = queryAll<{ id: number; categoria_padrao: string }>(
    'SELECT id, categoria_padrao FROM fornecedores ORDER BY id ASC',
  );
  const fornServ = fornecedores.find((f) => f.categoria_padrao === 'Serviços')?.id || fornecedores[0].id;
  const fornPeca = fornecedores.find((f) => f.categoria_padrao === 'Peças')?.id || fornecedores[0].id;
  const setores = queryAll<{ lotacao: string; projeto_atividade: string }>(
    'SELECT lotacao, projeto_atividade FROM setores_dotacoes',
  );

  if (isResumoDashboard) {
    let processados = 0;
    let ajustados = 0;

    for (const r of rows) {
      const placaRaw = r['Veículo'] ?? r['Veiculo'] ?? r['veículo'] ?? r['veiculo'] ?? r['Placa'] ?? '';
      const placa = normalizarPlaca(placaRaw);
      if (!placa || placa === 'TOTAL GERAL') continue;

      const targetServ = parseMoedaBRL(r['Serviço'] ?? r['Servico'] ?? r['serviço'] ?? r['servico'] ?? 0);
      const targetPec = parseMoedaBRL(r['Peças'] ?? r['Pecas'] ?? r['peças'] ?? r['pecas'] ?? 0);

      const atual = queryOne<{ serv: number; pec: number }>(
        `SELECT
          ROUND(COALESCE(SUM(CASE WHEN tipo_despesa = 'Serviços' THEN valor ELSE 0 END), 0), 2) AS serv,
          ROUND(COALESCE(SUM(CASE WHEN tipo_despesa = 'Peça' THEN valor ELSE 0 END), 0), 2) AS pec
         FROM lancamentos_gastos WHERE UPPER(placa) = UPPER(?)`,
        [placa],
      );

      const veic = queryOne<{ lotacao: string; projeto_atividade: string }>(
        'SELECT lotacao, projeto_atividade FROM veiculos WHERE UPPER(placa) = UPPER(?)',
        [placa],
      );
      const lotacao = veic ? veic.lotacao : setores[0].lotacao;
      const dotacao = veic ? veic.projeto_atividade : setores[0].projeto_atividade;

      const diffServ = Math.round((targetServ - (atual?.serv || 0)) * 100) / 100;
      const diffPec = Math.round((targetPec - (atual?.pec || 0)) * 100) / 100;
      const today = new Date().toISOString().slice(0, 10);

      if (Math.abs(diffServ) >= 0.01) {
        runQuery(
          `INSERT INTO lancamentos_gastos (
            fornecedor_id, tipo_despesa, numero_orcamento, data_eciga, placa, lotacao,
            projeto_atividade, valor, situacao_empenho, status_pagamento, data_pagamento, observacoes
          ) VALUES (?, 'Serviços', 'SYNC-PLANILHA', ?, ?, ?, ?, ?, 'REALIZADO', 'Pago', ?, 'Sincronizado automaticamente da planilha')`,
          [fornServ, today, placa, lotacao, dotacao, diffServ, today],
          false,
        );
        ajustados++;
      }

      if (Math.abs(diffPec) >= 0.01) {
        runQuery(
          `INSERT INTO lancamentos_gastos (
            fornecedor_id, tipo_despesa, numero_orcamento, data_eciga, placa, lotacao,
            projeto_atividade, valor, situacao_empenho, status_pagamento, data_pagamento, observacoes
          ) VALUES (?, 'Peça', 'SYNC-PLANILHA', ?, ?, ?, ?, ?, 'REALIZADO', 'Pago', ?, 'Sincronizado automaticamente da planilha')`,
          [fornPeca, today, placa, lotacao, dotacao, diffPec, today],
          false,
        );
        ajustados++;
      }

      processados++;
    }

    saveDatabase(sourceLabel !== 'disk_watcher', sourceLabel);
    return { mode: 'resumo_planilha', processados, ajustados };
  }

  let inseridos = 0;
  for (const r of rows) {
    const placa = normalizarPlaca(r['Placa'] ?? r['placa'] ?? r['Veículo'] ?? 'USO GERAL');
    const tipoRaw = String(r['Tipo de Despesa'] ?? r['Tipo'] ?? 'Serviços').toLowerCase();
    const tipo_despesa = tipoRaw.includes('peç') || tipoRaw.includes('pec') ? 'Peça' : 'Serviços';
    const valor = parseMoedaBRL(r['Valor (R$)'] ?? r['Valor'] ?? 0);
    if (!valor) continue;

    const fornNome = String(r['Fornecedor'] ?? '').trim();
    let forn = fornNome
      ? queryOne<{ id: number }>('SELECT id FROM fornecedores WHERE LOWER(nome) = LOWER(?)', [fornNome])
      : null;
    if (!forn && fornNome) {
      const fId = runQuery(
        'INSERT INTO fornecedores (nome, categoria_padrao) VALUES (?, ?)',
        [fornNome, tipo_despesa === 'Peça' ? 'Peças' : 'Serviços'],
        false,
      );
      if (fId) forn = { id: fId };
    }
    const fornecedor_id = forn ? forn.id : tipo_despesa === 'Peça' ? fornPeca : fornServ;

    const veic = queryOne<{ lotacao: string; projeto_atividade: string }>(
      'SELECT lotacao, projeto_atividade FROM veiculos WHERE UPPER(placa) = UPPER(?)',
      [placa],
    );
    const lotacao = String(r['Lotação'] ?? veic?.lotacao ?? setores[0].lotacao).trim();
    const dotacao = String(r['Projeto/Atividade'] ?? veic?.projeto_atividade ?? setores[0].projeto_atividade).trim();

    runQuery(
      `INSERT INTO lancamentos_gastos (
        fornecedor_id, tipo_despesa, numero_orcamento, data_eciga, identificador_eciga_1,
        placa, lotacao, projeto_atividade, valor, numero_empenho, situacao_empenho,
        numero_nf, identificador_eciga_2, data_envio_nf, status_pagamento, data_pagamento, observacoes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        fornecedor_id,
        tipo_despesa,
        String(r['Nº Orçamento'] ?? 'NÃO TEM').trim(),
        String(r['Data E-Ciga'] ?? new Date().toISOString().slice(0, 10)).slice(0, 10),
        String(r['Identificador E-Ciga 1'] ?? '').trim(),
        placa,
        lotacao,
        dotacao,
        valor,
        String(r['Nº Empenho'] ?? '').trim(),
        String(r['Situação Empenho'] ?? 'ESTIMATIVO').trim(),
        String(r['Nº Nota Fiscal'] ?? '').trim(),
        String(r['Identificador E-Ciga 2'] ?? '').trim(),
        String(r['Data Envio NF'] ?? '').slice(0, 10),
        String(r['Status Pagamento'] ?? 'Pendente').trim() === 'Pago' ? 'Pago' : 'Pendente',
        String(r['Data Pagamento'] ?? '').slice(0, 10),
        String(r['Observações'] ?? 'Importado via planilha').trim(),
      ],
      false,
    );
    inseridos++;
  }

  saveDatabase(true, sourceLabel);
  return { mode: 'lancamentos_detalhados', inseridos };
}

let watchDebounce: ReturnType<typeof setTimeout> | null = null;
export function startExcelWatcher(): void {
  ensureDataDir();
  if (!fs.existsSync(EXCEL_PATH)) return;

  try {
    fs.watch(EXCEL_PATH, (eventType) => {
      if (isWritingExcel) return;
      if (eventType !== 'change' && eventType !== 'rename') return;

      if (watchDebounce) clearTimeout(watchDebounce);
      watchDebounce = setTimeout(() => {
        if (isWritingExcel || !fs.existsSync(EXCEL_PATH)) return;
        try {
          const buffer = fs.readFileSync(EXCEL_PATH);
          const result = syncFromExcelBuffer(buffer, 'disk_watcher');
          console.log('[EXCEL WATCHER] Planilha sincronizada:', result);
        } catch (err) {
          console.warn('[EXCEL WATCHER] Aguardando liberação do arquivo:', (err as Error).message);
        }
      }, 800);
    });
  } catch (err) {
    console.warn('[EXCEL WATCHER] Watcher indisponível:', (err as Error).message);
  }
}

export async function initDatabase(): Promise<Database> {
  ensureDataDir();
  const SQL = await initSqlJs({
    locateFile: (file: string) => path.join(ROOT_DIR, 'node_modules/sql.js/dist', file),
  });
  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    dbInstance = new SQL.Database(fileBuffer);
  } else {
    dbInstance = new SQL.Database();
  }
  createSchema();
  seedInitialData();
  return dbInstance;
}
