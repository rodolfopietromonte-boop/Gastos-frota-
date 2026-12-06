import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Ambulance,
  Building2,
  Car,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  Plus,
  RefreshCw,
  Table2,
  Upload,
} from 'lucide-react';
import { DashboardView } from './components/DashboardView.tsx';
import { FornecedoresView } from './components/FornecedoresView.tsx';
import { FrotaView } from './components/FrotaView.tsx';
import { GlobalFiltersBar } from './components/GlobalFiltersBar.tsx';
import { LancamentosView } from './components/LancamentosView.tsx';
import { api } from './services/api.ts';
import {
  INITIAL_FILTERS,
  type DashboardResponse,
  type Fornecedor,
  type GlobalFilters,
  type Lancamento,
  type MetaData,
  type TabKey,
  type Veiculo,
} from './types/index.ts';
import { exportFilteredExcel, exportFilteredPDF, formatTimeBR } from './utils/format.ts';

interface ToastItem {
  id: number;
  msg: string;
  type: 'success' | 'error' | 'warn';
}

interface LocalFilePickerWindow extends Window {
  showOpenFilePicker?: (opts?: unknown) => Promise<FileSystemFileHandle[]>;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [excelMenuOpen, setExcelMenuOpen] = useState(false);
  const [openNewSignal, setOpenNewSignal] = useState(0);
  const excelMenuRef = useRef<HTMLDivElement | null>(null);

  const [meta, setMeta] = useState<MetaData>({
    setores_dotacoes: [],
    situacoes_empenho: ['ESTIMATIVO', 'EMPENHADO E FINALIZADO', 'REALIZADO', 'EXER. 2025'],
    categorias_fornecedor: ['Peças', 'Serviços', 'Seguros', 'Taxas/Documentação', 'Misto'],
    status_veiculo: ['Ativo', 'Em Manutenção', 'Baixado/Inativo'],
    placas_especiais: ['USO GERAL', 'SEM PLACAS', 'MOTOR', 'SEM IDENTIFICAÇÃO DE VEÍCULO'],
    ultimo_sync: new Date().toISOString(),
  });
  const [veiculos, setVeiculos] = useState<Veiculo[]>([]);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [lancamentos, setLancamentos] = useState<Lancamento[]>([]);
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState<GlobalFilters>(INITIAL_FILTERS);
  const [buscaRapida, setBuscaRapida] = useState('');
  const [somenteAlertas, setSomenteAlertas] = useState(false);

  const [syncTimestamp, setSyncTimestamp] = useState<string>(new Date().toISOString());
  const [sseConnected, setSseConnected] = useState(false);
  const [linkedFileName, setLinkedFileName] = useState<string | null>(null);
  const localFileHandleRef = useRef<FileSystemFileHandle | null>(null);
  const isWritingLocalRef = useRef(false);
  const lastLocalModifiedRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (excelMenuRef.current && !excelMenuRef.current.contains(e.target as Node)) {
        setExcelMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const addToast = useCallback((msg: string, type: 'success' | 'error' | 'warn' = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, msg, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [metaData, veicData, fornData, dashData, lancData] = await Promise.all([
        api.getMeta(),
        api.getVeiculos(),
        api.getFornecedores(),
        api.getDashboard(filters),
        api.getLancamentos(filters, buscaRapida, somenteAlertas),
      ]);
      setMeta(metaData);
      setVeiculos(veicData);
      setFornecedores(fornData);
      setDashboard(dashData);
      setLancamentos(lancData);
      setSyncTimestamp(dashData.ultimo_sync || new Date().toISOString());
    } catch (err) {
      addToast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, buscaRapida, somenteAlertas, addToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const writeServerExcelToLocalHandle = useCallback(async () => {
    const handle = localFileHandleRef.current;
    if (!handle || isWritingLocalRef.current) return;
    try {
      isWritingLocalRef.current = true;
      const resp = await fetch('/api/excel/download');
      const blob = await resp.blob();
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      const file = await handle.getFile();
      lastLocalModifiedRef.current = file.lastModified;
    } catch {
      // Silencia erro de permissão se aba não estiver ativa
    } finally {
      setTimeout(() => {
        isWritingLocalRef.current = false;
      }, 900);
    }
  }, []);

  // SSE: escuta alterações em tempo real da planilha no servidor
  useEffect(() => {
    const es = new EventSource('/api/stream');
    es.onopen = () => setSseConnected(true);
    es.onmessage = async (event) => {
      try {
        const msg = JSON.parse(event.data) as { type: string; reason?: string; timestamp?: string };
        if (msg.timestamp) setSyncTimestamp(msg.timestamp);
        if (msg.type === 'sync') {
          await loadAll();
          if (msg.reason === 'disk_watcher') {
            addToast('Planilha Gastos_2026_com_Dashboard.xlsx modificada externamente e sincronizada em tempo real.');
          }
          if (localFileHandleRef.current) {
            await writeServerExcelToLocalHandle();
          }
        }
      } catch {
        // Ignora parse inválido
      }
    };
    es.onerror = () => setSseConnected(false);
    return () => es.close();
  }, [loadAll, addToast, writeServerExcelToLocalHandle]);

  // Polling para arquivo local vinculado via File System Access API
  useEffect(() => {
    const timer = setInterval(async () => {
      const handle = localFileHandleRef.current;
      if (!handle || isWritingLocalRef.current) return;
      try {
        const file = await handle.getFile();
        if (file.lastModified > lastLocalModifiedRef.current) {
          lastLocalModifiedRef.current = file.lastModified;
          const reader = new FileReader();
          reader.onload = async (e) => {
            const base64 = String(e.target?.result || '');
            if (!base64) return;
            await api.syncExcelBase64(base64, file.name);
            addToast(`Alteração detectada em "${file.name}" e sincronizada.`);
          };
          reader.readAsDataURL(file);
        }
      } catch {
        // Arquivo ocupado pelo Excel no momento
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [addToast]);

  const handleLinkLocalExcel = async () => {
    setExcelMenuOpen(false);
    const picker = (window as LocalFilePickerWindow).showOpenFilePicker;
    if (!picker) {
      addToast('Seu navegador não suporta vínculo direto ao disco. Utilize "Importar .xlsx/.csv".', 'warn');
      return;
    }
    try {
      const [handle] = await picker({
        types: [
          {
            description: 'Planilha Excel ou CSV',
            accept: {
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
              'text/csv': ['.csv'],
            },
          },
        ],
      });
      localFileHandleRef.current = handle;
      const file = await handle.getFile();
      lastLocalModifiedRef.current = file.lastModified;
      setLinkedFileName(file.name);

      const reader = new FileReader();
      reader.onload = async (e) => {
        const base64 = String(e.target?.result || '');
        const res = await api.syncExcelBase64(base64, file.name);
        addToast(`Vínculo em tempo real ativo com "${file.name}" (${res.processados ?? res.inseridos ?? 0} linhas).`);
        await loadAll();
      };
      reader.readAsDataURL(file);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        addToast((err as Error).message, 'error');
      }
    }
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const base64 = String(ev.target?.result || '');
        const res = await api.syncExcelBase64(base64, file.name);
        addToast(
          res.mode === 'resumo_planilha'
            ? `Planilha "${file.name}" sincronizada (${res.processados} linhas, ${res.ajustados} ajustes).`
            : `${res.inseridos} lançamentos importados de "${file.name}".`,
        );
        await loadAll();
      } catch (err) {
        addToast((err as Error).message, 'error');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGlobalNewLancamento = () => {
    setActiveTab('lancamentos');
    setOpenNewSignal((n) => n + 1);
  };

  const navItems: Array<{ key: TabKey; label: string; icon: typeof LayoutDashboard }> = [
    { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { key: 'lancamentos', label: 'Lançamentos', icon: Table2 },
    { key: 'frota', label: 'Frota', icon: Car },
    { key: 'fornecedores', label: 'Fornecedores', icon: Building2 },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 overflow-x-hidden">
      {/* Toast Notifications */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-3 rounded-lg shadow-lg text-xs font-medium max-w-sm text-white border ${
              t.type === 'error'
                ? 'bg-rose-700 border-rose-800'
                : t.type === 'warn'
                  ? 'bg-amber-700 border-amber-800'
                  : 'bg-teal-700 border-teal-800'
            }`}
          >
            {t.msg}
          </div>
        ))}
      </div>

      {/* Input oculto de importação Excel */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleFileUpload}
        className="hidden"
      />

      {/* Topbar Institucional (Tema Claro + Logo & Verde Padrão) */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1600px] mx-auto px-4 lg:px-6 py-2.5 flex items-center justify-between gap-3">
          {/* Logo Institucional */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-lg bg-teal-600 flex items-center justify-center shadow-xs shrink-0">
              <Ambulance className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-display font-bold text-sm text-slate-900 leading-tight whitespace-nowrap">
                SMS Frota &amp; Despesas
              </div>
              <div className="text-[11px] text-slate-500 whitespace-nowrap">
                Secretaria de Saúde · 2026
              </div>
            </div>
          </div>

          {/* Navegação Principal (Desktop) */}
          <nav className="hidden lg:flex items-center gap-1 bg-slate-100/80 p-1 rounded-xl border border-slate-200/80">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-teal-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                  {item.key === 'lancamentos' && dashboard && dashboard.kpis.qtd_alertas > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full font-mono-num text-[11px] font-bold ${
                        active ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {dashboard.kpis.qtd_alertas}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Ações Direita: Sync / Excel / PDF / Novo Lançamento */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Menu Excel & Relatórios */}
            <div className="relative" ref={excelMenuRef}>
              <button
                type="button"
                onClick={() => setExcelMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer whitespace-nowrap"
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    sseConnected ? 'bg-teal-500' : 'bg-amber-500'
                  }`}
                />
                <FileSpreadsheet className="w-4 h-4 text-teal-600 shrink-0" />
                <span className="hidden sm:inline">Planilha</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {excelMenuOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl bg-white border border-slate-200 shadow-xl p-2 z-40 text-xs space-y-1">
                  <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 mb-1.5">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                      <RefreshCw className="w-3.5 h-3.5 text-teal-600" />
                      <span>{sseConnected ? 'Planilha Conectada' : 'Reconectando...'}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                      Último sync · {formatTimeBR(syncTimestamp)}
                    </div>
                    {linkedFileName && (
                      <div className="text-[11px] text-teal-700 truncate mt-0.5" title={linkedFileName}>
                        Local: {linkedFileName}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleLinkLocalExcel}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-teal-50 text-slate-800 font-medium cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-teal-600" />
                    <span>Vincular Planilha Local</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setExcelMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-slate-50 text-slate-800 font-medium cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-slate-500" />
                    <span>Importar .xlsx / .csv</span>
                  </button>

                  <a
                    href="/api/excel/download"
                    onClick={() => setExcelMenuOpen(false)}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-slate-50 text-slate-800 font-medium"
                  >
                    <Download className="w-4 h-4 text-slate-500" />
                    <span>Baixar Excel Master</span>
                  </a>

                  <div className="border-t border-slate-100 my-1" />

                  <button
                    type="button"
                    onClick={() => {
                      setExcelMenuOpen(false);
                      if (!dashboard) return;
                      exportFilteredExcel(dashboard, lancamentos);
                      addToast('Relatório Excel exportado com os filtros atuais.');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-slate-50 text-slate-800 font-medium cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-teal-700" />
                    <span>Exportar Excel (Filtrado)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setExcelMenuOpen(false);
                      if (!dashboard) return;
                      exportFilteredPDF(dashboard, lancamentos);
                      addToast('Relatório PDF de prestação de contas gerado.');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-slate-50 text-slate-800 font-medium cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-teal-700" />
                    <span>Exportar PDF Prestação de Contas</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleGlobalNewLancamento}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-xs font-semibold text-white shadow-xs whitespace-nowrap cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Novo Lançamento</span>
            </button>
          </div>
        </div>

        {/* Barra de Abas para Telas Menores */}
        <div className="lg:hidden border-t border-slate-100 px-4 py-2 overflow-x-auto">
          <nav className="flex items-center gap-1.5 whitespace-nowrap">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    active
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                  {item.key === 'lancamentos' && dashboard && dashboard.kpis.qtd_alertas > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full font-mono-num text-[11px] font-bold ${
                        active ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {dashboard.kpis.qtd_alertas}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Conteúdo Principal Full-Width */}
      <main className="flex-1 px-4 lg:px-6 py-5 space-y-5 max-w-[1600px] w-full mx-auto">
        {(activeTab === 'dashboard' || activeTab === 'lancamentos') && (
          <GlobalFiltersBar
            filters={filters}
            meta={meta}
            veiculos={veiculos}
            fornecedores={fornecedores}
            showQuickSearch={activeTab === 'lancamentos'}
            buscaRapida={buscaRapida}
            somenteAlertas={somenteAlertas}
            qtdAlertas={dashboard?.kpis.qtd_alertas ?? 0}
            onBuscaChange={setBuscaRapida}
            onSomenteAlertasChange={setSomenteAlertas}
            onChange={setFilters}
            onReset={() => {
              setFilters(INITIAL_FILTERS);
              setBuscaRapida('');
              setSomenteAlertas(false);
            }}
          />
        )}

        {activeTab === 'dashboard' && (
          <DashboardView
            dashboard={dashboard}
            loading={loading}
            onSelectAlertaFilter={() => {
              setSomenteAlertas(true);
              setActiveTab('lancamentos');
            }}
            onSelectPlacaFilter={(placa) => {
              setFilters((prev) => ({ ...prev, placa }));
              setActiveTab('lancamentos');
            }}
          />
        )}

        {activeTab === 'lancamentos' && (
          <LancamentosView
            lancamentos={lancamentos}
            meta={meta}
            veiculos={veiculos}
            fornecedores={fornecedores}
            openNewSignal={openNewSignal}
            onSaved={loadAll}
            onToast={addToast}
          />
        )}

        {activeTab === 'frota' && (
          <FrotaView
            veiculos={veiculos}
            meta={meta}
            onSaved={loadAll}
            onToast={addToast}
          />
        )}

        {activeTab === 'fornecedores' && (
          <FornecedoresView
            fornecedores={fornecedores}
            meta={meta}
            onSaved={loadAll}
            onToast={addToast}
          />
        )}
      </main>
    </div>
  );
}
