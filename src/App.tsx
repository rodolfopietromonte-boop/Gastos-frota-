import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Ambulance,
  Building2,
  Car,
  Download,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  Menu,
  RefreshCw,
  Table2,
  Upload,
  X,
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
  const [sidebarOpen, setSidebarOpen] = useState(false);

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

  const navItems: Array<{ key: TabKey; label: string; icon: typeof LayoutDashboard }> = [
    { key: 'dashboard', label: 'Dashboard Executivo', icon: LayoutDashboard },
    { key: 'lancamentos', label: 'Lançamentos & E-Ciga', icon: Table2 },
    { key: 'frota', label: 'Gestão da Frota', icon: Car },
    { key: 'fornecedores', label: 'Fornecedores & Dotações', icon: Building2 },
  ];

  const tabTitles: Record<TabKey, string> = {
    dashboard: 'Painel Gerencial e Execução Orçamentária',
    lancamentos: 'Lançamentos de Despesas, Empenhos e Notas Fiscais',
    frota: 'Cadastro da Frota, Lotações e Histórico por Placa',
    fornecedores: 'Fornecedores Credenciados e Dotações Orçamentárias',
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Toast Notifications */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-3 rounded-md shadow-md text-xs font-medium max-w-sm text-white border ${
              t.type === 'error'
                ? 'bg-rose-700 border-rose-800'
                : t.type === 'warn'
                  ? 'bg-amber-700 border-amber-800'
                  : 'bg-[#0f2544] border-teal-600'
            }`}
          >
            {t.msg}
          </div>
        ))}
      </div>

      {/* Mobile Overlay */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-slate-900/50 z-30 lg:hidden"
        />
      )}

      {/* Sidebar Institucional */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-64 bg-[#0f2544] text-white flex flex-col justify-between transition-transform duration-200 shrink-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          <div className="px-5 py-5 border-b border-slate-700/70 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-md bg-teal-600 flex items-center justify-center shrink-0">
                <Ambulance className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="font-display font-bold text-sm leading-tight whitespace-nowrap">
                  SMS Frota &amp; Despesas
                </div>
                <div className="text-[11px] text-slate-300">Secretaria de Saúde</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden text-slate-300 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.key);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.key === 'lancamentos' && dashboard && dashboard.kpis.qtd_alertas > 0 && (
                    <span className="font-mono-num text-[11px] font-bold text-amber-300">
                      {dashboard.kpis.qtd_alertas}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Painel de Sincronização com Planilha */}
        <div className="p-4 border-t border-slate-700/70 space-y-2.5 text-xs">
          <div className="text-slate-300 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-white">
              <RefreshCw className="w-3.5 h-3.5 text-teal-400" />
              <span>{sseConnected ? 'Planilha Conectada' : 'Reconectando...'}</span>
            </div>
            <div className="text-[11px] text-slate-400 font-mono-num">
              Último sync · {formatTimeBR(syncTimestamp)}
            </div>
            {linkedFileName && (
              <div className="text-[11px] text-teal-300 truncate" title={linkedFileName}>
                Local: {linkedFileName}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleLinkLocalExcel}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-teal-700 hover:bg-teal-600 text-white font-semibold cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Vincular Planilha Local</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-white/10 hover:bg-white/15 text-slate-100 font-medium cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Importar .xlsx / .csv</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileUpload}
            className="hidden"
          />

          <a
            href="/api/excel/download"
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-slate-600 hover:bg-white/10 text-slate-200 font-medium whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Baixar Excel Master</span>
          </a>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb/Title — Actions */}
        <header className="bg-white border-b border-slate-200 px-4 lg:px-6 py-3.5 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-slate-200 text-slate-700"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-xs text-slate-500 truncate">
                Secretaria Municipal de Saúde · Exercício 2026
              </div>
              <h1 className="text-base font-bold text-slate-900 truncate">
                {tabTitles[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!dashboard) return;
                exportFilteredExcel(dashboard, lancamentos);
                addToast('Relatório Excel exportado com os filtros atuais.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-teal-700" />
              <span className="hidden sm:inline">Exportar Excel</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!dashboard) return;
                exportFilteredPDF(dashboard, lancamentos);
                addToast('Relatório PDF de prestação de contas gerado.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#0f2544] hover:bg-[#16325b] text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Exportar PDF</span>
            </button>
          </div>
        </header>

        <main className="p-4 lg:p-6 space-y-6 max-w-[1440px] w-full mx-auto">
          {(activeTab === 'dashboard' || activeTab === 'lancamentos') && (
            <GlobalFiltersBar
              filters={filters}
              meta={meta}
              veiculos={veiculos}
              fornecedores={fornecedores}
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
              buscaRapida={buscaRapida}
              somenteAlertas={somenteAlertas}
              onBuscaChange={setBuscaRapida}
              onSomenteAlertasChange={setSomenteAlertas}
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
    </div>
  );
}
