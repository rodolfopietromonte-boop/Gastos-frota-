import { useState, type FormEvent } from 'react';
import { Building2, Edit3, FolderPlus, Trash2 } from 'lucide-react';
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
  const [editId, setEditId] = useState<number | null>(null);
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState('Misto');
  const [contato, setContato] = useState('');

  const [setorNome, setSetorNome] = useState('');
  const [setorDotacao, setSetorDotacao] = useState('');
  const [setorDesc, setSetorDesc] = useState('');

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
      await onSaved();
    } catch (err) {
      onToast((err as Error).message, 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-5 space-y-6">
        {/* Cadastro de Fornecedor */}
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-teal-700" />
              {editId ? 'Editar Fornecedor' : 'Cadastrar Fornecedor'}
            </h3>
            {editId && (
              <button type="button" onClick={resetForn} className="text-xs text-rose-700 hover:underline cursor-pointer">
                Cancelar
              </button>
            )}
          </div>

          <form onSubmit={handleSaveForn} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-slate-600 mb-1">Nome / Razão Social *</label>
              <input
                type="text"
                required
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: Oficina Mecânica, Autopeças, Seguradora..."
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-slate-600 mb-1">Categoria Padrão</label>
                <select
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 bg-white"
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
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-teal-700 hover:bg-teal-800 text-white font-semibold cursor-pointer"
              >
                {editId ? 'Atualizar Fornecedor' : 'Salvar Fornecedor'}
              </button>
            </div>
          </form>
        </div>

        {/* Cadastro de Lotação e Dotação Orçamentária */}
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2 pb-3 mb-3 border-b border-slate-200">
            <FolderPlus className="w-4 h-4 text-[#0f2544]" />
            Adicionar Setor de Lotação / Dotação Orçamentária
          </h3>

          <form onSubmit={handleSaveSetor} className="space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block font-medium text-slate-600 mb-1">Setor / Unidade *</label>
                <input
                  type="text"
                  required
                  value={setorNome}
                  onChange={(e) => setSetorNome(e.target.value)}
                  placeholder="Ex: Policlínica Central"
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Proj./Ativ. *</label>
                <input
                  type="text"
                  required
                  value={setorDotacao}
                  onChange={(e) => setSetorDotacao(e.target.value)}
                  placeholder="Ex: 2314"
                  className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono-num"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-600 mb-1">Descrição da Dotação</label>
              <input
                type="text"
                value={setorDesc}
                onChange={(e) => setSetorDesc(e.target.value)}
                placeholder="Descrição orçamentária opcional"
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-[#0f2544] hover:bg-[#16325b] text-white font-semibold cursor-pointer"
              >
                Adicionar Setor
              </button>
            </div>
          </form>

          <div className="mt-4 pt-3 border-t border-slate-100 max-h-52 overflow-y-auto divide-y divide-slate-100 text-xs">
            {meta.setores_dotacoes.map((s) => (
              <div key={s.id} className="py-1.5 flex items-center justify-between">
                <span className="text-slate-800">{s.lotacao}</span>
                <span className="font-mono-num font-semibold text-[#0f2544]">{s.projeto_atividade}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tabela de Fornecedores */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 bg-[#0f2544] text-white flex items-center justify-between">
          <h3 className="text-sm font-semibold">
            Fornecedores Credenciados ({fornecedores.length})
          </h3>
        </div>
        <div className="overflow-x-auto max-h-[640px]">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="p-2.5 text-left font-semibold">Razão Social</th>
                <th className="p-2.5 text-left font-semibold">Categoria</th>
                <th className="p-2.5 text-left font-semibold">CNPJ / Contato</th>
                <th className="p-2.5 text-right font-semibold">Faturamento</th>
                <th className="p-2.5 text-center font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {fornecedores.map((f) => (
                <tr key={f.id} className="hover:bg-slate-50">
                  <td className="p-2.5 font-medium text-slate-900">{f.nome}</td>
                  <td className="p-2.5 text-slate-600">{f.categoria_padrao}</td>
                  <td className="p-2.5 text-slate-500 font-mono-num">{f.cnpj_contato || '—'}</td>
                  <td className="p-2.5 text-right font-mono-num font-semibold text-slate-900">
                    {formatBRL(f.total_faturado)}
                  </td>
                  <td className="p-2.5">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditId(f.id);
                          setNome(f.nome);
                          setCategoria(f.categoria_padrao);
                          setContato(f.cnpj_contato || '');
                        }}
                        title="Editar fornecedor"
                        className="p-1.5 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteForn(f)}
                        title="Excluir fornecedor"
                        className="p-1.5 rounded hover:bg-rose-50 text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
