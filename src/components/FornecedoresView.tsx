import { useEffect, useState, type FormEvent } from 'react';
import { Building2, Edit3, FolderPlus, Plus, Save, Trash2, X } from 'lucide-react';
import { api } from '../services/api.ts';
import type { Fornecedor, MetaData } from '../types/index.ts';
import { formatBRL } from '../utils/format.ts';

interface FornecedoresViewProps {
  fornecedores: Fornecedor[];
  meta: MetaData;
  onSaved: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error' | 'warn') => void;
}

export function FornecedoresView({
  fornecedores,
  meta,
  onSaved,
  onToast,
}: FornecedoresViewProps) {
  const [drawerMode, setDrawerMode] = useState<'fornecedor' | 'setor' | null>(null);

  const [editId, setEditId] = useState<number | null>(null);
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState('Misto');
  const [contato, setContato] = useState('');

  const [setorNome, setSetorNome] = useState('');
  const [setorDotacao, setSetorDotacao] = useState('');
  const [setorDesc, setSetorDesc] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerMode(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const resetForn = () => {
    setEditId(null);
    setNome('');
    setCategoria('Misto');
    setContato('');
  };

  const handleSaveForn = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (editId) {
        await api.updateFornecedor(editId, { nome, categoria_padrao: categoria, cnpj_contato: contato });
        onToast('Fornecedor atualizado.');
      } else {
        await api.createFornecedor({ nome, categoria_padrao: categoria, cnpj_contato: contato });
        onToast('Fornecedor cadastrado.');
      }
      resetForn();
      setDrawerMode(null);
      await onSaved();
    } catch (err) {
      onToast((err as Error).message, 'error');
    }
  };

  const handleDeleteForn = async (f: Fornecedor) => {
    try {
      await api.deleteFornecedor(f.id);
      onToast(`Fornecedor "${f.nome}" removido.`);
      await onSaved();
    } catch (err) {
      onToast((err as Error).message, 'error');
    }
  };

  const handleSaveSetor = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.createSetor({
        lotacao: setorNome,
        projeto_atividade: setorDotacao,
        descricao_dotacao: setorDesc,
      });
      onToast(`Setor "${setorNome}" vinculado à dotação ${setorDotacao}.`);
      setSetorNome('');
      setSetorDotacao('');
      setSetorDesc('');
      setDrawerMode(null);
      await onSaved();
    } catch (err) {
      onToast((err as Error).message, 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Tabela de Fornecedores */}
      <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-4 h-4 text-teal-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Fornecedores Credenciados
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-xs font-mono-num font-semibold">
              {fornecedores.length}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              resetForn();
              setDrawerMode('fornecedor');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Novo Fornecedor</span>
          </button>
        </div>

        <div className="overflow-x-auto max-h-[calc(100vh-220px)]">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="p-3 text-left font-semibold">Razão Social</th>
                <th className="p-3 text-left font-semibold">Categoria</th>
                <th className="p-3 text-left font-semibold">CNPJ / Contato</th>
                <th className="p-3 text-right font-semibold">Faturamento</th>
                <th className="p-3 text-center font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {fornecedores.map((f) => (
                <tr key={f.id} className="hover:bg-slate-50/80">
                  <td className="p-3 font-medium text-slate-900">{f.nome}</td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-medium">
                      {f.categoria_padrao}
                    </span>
                  </td>
                  <td className="p-3 text-slate-500 font-mono-num">{f.cnpj_contato || '—'}</td>
                  <td className="p-3 text-right font-mono-num font-semibold text-slate-900">
                    {formatBRL(f.total_faturado)}
                  </td>
                  <td className="p-3">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditId(f.id);
                          setNome(f.nome);
                          setCategoria(f.categoria_padrao);
                          setContato(f.cnpj_contato || '');
                          setDrawerMode('fornecedor');
                        }}
                        title="Editar fornecedor"
                        className="p-1.5 rounded-md hover:bg-slate-100 text-slate-700 cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteForn(f)}
                        title="Excluir fornecedor"
                        className="p-1.5 rounded-md hover:bg-rose-50 text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Tabela de Lotações e Dotações */}
      <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FolderPlus className="w-4 h-4 text-teal-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Setores &amp; Dotações ({meta.setores_dotacoes.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setDrawerMode('setor')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Adicionar</span>
          </button>
        </div>

        <div className="divide-y divide-slate-100 max-h-[calc(100vh-220px)] overflow-y-auto text-xs">
          {meta.setores_dotacoes.map((s) => (
            <div key={s.id} className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/80">
              <div className="min-w-0">
                <div className="font-medium text-slate-900 truncate">{s.lotacao}</div>
                {s.descricao_dotacao && (
                  <div className="text-[11px] text-slate-500 truncate">{s.descricao_dotacao}</div>
                )}
              </div>
              <span className="px-2 py-0.5 rounded-md bg-teal-50 border border-teal-200 font-mono-num font-semibold text-teal-800 shrink-0">
                {s.projeto_atividade}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Gaveta Lateral: Fornecedor ou Setor */}
      {drawerMode && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            onClick={() => setDrawerMode(null)}
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
          />
          <aside className="relative z-10 w-full max-w-md bg-white border-l border-slate-200 shadow-2xl flex flex-col h-full">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                {drawerMode === 'fornecedor' ? (
                  <>
                    <Building2 className="w-4 h-4 text-teal-600" />
                    {editId ? 'Editar Fornecedor' : 'Cadastrar Fornecedor'}
                  </>
                ) : (
                  <>
                    <FolderPlus className="w-4 h-4 text-teal-600" />
                    Adicionar Setor / Dotação
                  </>
                )}
              </h3>
              <button
                type="button"
                onClick={() => setDrawerMode(null)}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {drawerMode === 'fornecedor' ? (
              <form onSubmit={handleSaveForn} className="flex-1 flex flex-col justify-between p-5 text-xs">
                <div className="space-y-4">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Nome / Razão Social *</label>
                    <input
                      type="text"
                      required
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                      placeholder="Ex: Oficina Mecânica, Autopeças, Seguradora..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Categoria Padrão</label>
                    <select
                      value={categoria}
                      onChange={(e) => setCategoria(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 bg-white focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                    >
                      {meta.categorias_fornecedor.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-600 mb-1">CNPJ / Contato</label>
                    <input
                      type="text"
                      value={contato}
                      onChange={(e) => setContato(e.target.value)}
                      placeholder="Opcional"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDrawerMode(null)}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-medium cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {editId ? 'Atualizar Fornecedor' : 'Salvar Fornecedor'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleSaveSetor} className="flex-1 flex flex-col justify-between p-5 text-xs">
                <div className="space-y-4">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Setor / Unidade *</label>
                    <input
                      type="text"
                      required
                      value={setorNome}
                      onChange={(e) => setSetorNome(e.target.value)}
                      placeholder="Ex: Policlínica Central"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Projeto / Atividade *</label>
                    <input
                      type="text"
                      required
                      value={setorDotacao}
                      onChange={(e) => setSetorDotacao(e.target.value)}
                      placeholder="Ex: 2314"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-num focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Descrição da Dotação</label>
                    <input
                      type="text"
                      value={setorDesc}
                      onChange={(e) => setSetorDesc(e.target.value)}
                      placeholder="Descrição orçamentária opcional"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDrawerMode(null)}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-medium cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Adicionar Setor
                  </button>
                </div>
              </form>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
