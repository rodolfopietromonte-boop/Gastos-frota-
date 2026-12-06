import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRightLeft, Car, Edit3, History, Plus, Save, Search, Trash2, X } from 'lucide-react';
import { api } from '../services/api.ts';
import type { HistoricoLotacao, Lancamento, MetaData, Veiculo } from '../types/index.ts';
import { formatBRL, formatDateBR } from '../utils/format.ts';

interface FrotaViewProps {
  veiculos: Veiculo[];
  meta: MetaData;
  onSaved: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error' | 'warn') => void;
}

export function FrotaView({ veiculos, meta, onSaved, onToast }: FrotaViewProps) {
  const firstSetor = meta.setores_dotacoes[0];
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [placa, setPlaca] = useState('');
  const [modelo, setModelo] = useState('');
  const [lotacao, setLotacao] = useState(firstSetor?.lotacao || 'Coordenação Geral');
  const [dotacao, setDotacao] = useState(firstSetor?.projeto_atividade || '2302');
  const [status, setStatus] = useState<'Ativo' | 'Em Manutenção' | 'Baixado/Inativo'>('Ativo');
  const [busca, setBusca] = useState('');
  const [saving, setSaving] = useState(false);

  // Modal de Histórico e Transferência de Setor
  const [modalOpen, setModalOpen] = useState(false);
  const [modalVeiculo, setModalVeiculo] = useState<Veiculo | null>(null);
  const [transferencias, setTransferencias] = useState<HistoricoLotacao[]>([]);
  const [manutencoes, setManutencoes] = useState<Lancamento[]>([]);
  const [transfLotacao, setTransfLotacao] = useState(firstSetor?.lotacao || 'Coordenação Geral');
  const [transfDotacao, setTransfDotacao] = useState(firstSetor?.projeto_atividade || '2302');
  const [transfMotivo, setTransfMotivo] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const resetForm = () => {
    setEditId(null);
    setPlaca('');
    setModelo('');
    setLotacao(firstSetor?.lotacao || 'Coordenação Geral');
    setDotacao(firstSetor?.projeto_atividade || '2302');
    setStatus('Ativo');
  };

  const openNewDrawer = () => {
    resetForm();
    setDrawerOpen(true);
  };

  const handleLotacaoChange = (val: string) => {
    setLotacao(val);
    const s = meta.setores_dotacoes.find((x) => x.lotacao === val);
    if (s) setDotacao(s.projeto_atividade);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editId) {
        await api.updateVeiculo(editId, { placa, modelo, lotacao, projeto_atividade: dotacao, status });
        onToast(`Veículo ${placa.toUpperCase()} atualizado.`);
      } else {
        await api.createVeiculo({ placa, modelo, lotacao, projeto_atividade: dotacao, status });
        onToast(`Veículo ${placa.toUpperCase()} cadastrado na frota.`);
      }
      resetForm();
      setDrawerOpen(false);
      await onSaved();
    } catch (err) {
      onToast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (v: Veiculo) => {
    setEditId(v.id);
    setPlaca(v.placa);
    setModelo(v.modelo);
    setLotacao(v.lotacao);
    setDotacao(v.projeto_atividade);
    setStatus(v.status);
    setDrawerOpen(true);
  };

  const handleDelete = async (v: Veiculo) => {
    try {
      await api.deleteVeiculo(v.id);
      onToast(`Veículo ${v.placa} removido do cadastro.`);
      await onSaved();
    } catch (err) {
      onToast((err as Error).message, 'error');
    }
  };

  const openHistoricoModal = async (v: Veiculo) => {
    try {
      const data = await api.getVeiculoHistorico(v.id);
      setModalVeiculo(data.veiculo);
      setTransferencias(data.transferencias);
      setManutencoes(data.manutencoes);
      setTransfLotacao(v.lotacao);
      setTransfDotacao(v.projeto_atividade);
      setTransfMotivo('');
      setModalOpen(true);
    } catch (err) {
      onToast((err as Error).message, 'error');
    }
  };

  const handleTransferir = async (e: FormEvent) => {
    e.preventDefault();
    if (!modalVeiculo) return;
    try {
      await api.transferirVeiculo(modalVeiculo.id, {
        nova_lotacao: transfLotacao,
        novo_projeto_atividade: transfDotacao,
        motivo: transfMotivo || 'Remanejamento operacional',
      });
      onToast(`Veículo ${modalVeiculo.placa} transferido para ${transfLotacao}.`);
      const updated = await api.getVeiculoHistorico(modalVeiculo.id);
      setModalVeiculo(updated.veiculo);
      setTransferencias(updated.transferencias);
      await onSaved();
    } catch (err) {
      onToast((err as Error).message, 'error');
    }
  };

  const filtered = veiculos.filter((v) => {
    if (!busca.trim()) return true;
    const t = busca.trim().toLowerCase();
    return (
      v.placa.toLowerCase().includes(t) ||
      v.modelo.toLowerCase().includes(t) ||
      v.lotacao.toLowerCase().includes(t) ||
      v.projeto_atividade.toLowerCase().includes(t)
    );
  });

  return (
    <div className="space-y-4">
      {/* Lista da Frota em Tela Cheia */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Car className="w-4 h-4 text-teal-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Cadastro da Frota
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-xs font-mono-num font-semibold">
              {filtered.length} veículos
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar placa, modelo, setor ou dotação..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-xs focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
              />
            </div>

            <button
              type="button"
              onClick={openNewDrawer}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Cadastrar Veículo</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[calc(100vh-220px)]">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="p-3 text-left font-semibold">Placa</th>
                <th className="p-3 text-left font-semibold">Modelo / Descrição</th>
                <th className="p-3 text-left font-semibold">Lotação · Dotação</th>
                <th className="p-3 text-left font-semibold">Status</th>
                <th className="p-3 text-right font-semibold">Total Gasto</th>
                <th className="p-3 text-center font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-500">
                    Nenhum veículo encontrado.
                  </td>
                </tr>
              ) : (
                filtered.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/80">
                    <td className="p-3 font-mono-num font-bold text-teal-800 whitespace-nowrap">
                      {v.placa}
                    </td>
                    <td className="p-3 text-slate-800">{v.modelo}</td>
                    <td className="p-3">
                      <span className="text-slate-800">{v.lotacao}</span>
                      <span className="text-slate-400"> · </span>
                      <span className="font-mono-num text-slate-600">{v.projeto_atividade}</span>
                    </td>
                    <td className="p-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          v.status === 'Ativo'
                            ? 'bg-emerald-50 text-emerald-700'
                            : v.status === 'Em Manutenção'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {v.status}
                      </span>
                    </td>
                    <td className="p-3 text-right font-mono-num font-semibold text-slate-900">
                      {formatBRL(v.total_gasto)}
                    </td>
                    <td className="p-3">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => openHistoricoModal(v)}
                          title="Histórico de manutenções e transferência de setor"
                          className="p-1.5 rounded-md hover:bg-teal-50 text-teal-700 cursor-pointer"
                        >
                          <History className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEdit(v)}
                          title="Editar veículo"
                          className="p-1.5 rounded-md hover:bg-slate-100 text-slate-700 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(v)}
                          title="Excluir veículo"
                          className="p-1.5 rounded-md hover:bg-rose-50 text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Gaveta Lateral de Cadastro/Edição de Veículo */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
          />
          <aside className="relative z-10 w-full max-w-md bg-white border-l border-slate-200 shadow-2xl flex flex-col h-full">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Car className="w-4 h-4 text-teal-600" />
                  {editId ? `Editando Veículo ${placa}` : 'Cadastrar Veículo na Frota'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure placa, lotação e dotação orçamentária padrão.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 flex flex-col justify-between p-5 text-xs">
              <div className="space-y-4">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    Placa * (Antiga AAA-0000, Mercosul ou Especial)
                  </label>
                  <input
                    type="text"
                    required
                    value={placa}
                    onChange={(e) => setPlaca(e.target.value.toUpperCase())}
                    placeholder="Ex: QHA-4512 ou RLA8B21"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-num font-bold uppercase focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-600 mb-1">Modelo / Descrição *</label>
                  <input
                    type="text"
                    required
                    value={modelo}
                    onChange={(e) => setModelo(e.target.value)}
                    placeholder="Ex: Ducato 2.3 Ambulância, Master 2.3, Onix..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Lotação (Setor) *</label>
                    <select
                      required
                      value={lotacao}
                      onChange={(e) => handleLotacaoChange(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-2 bg-white focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                    >
                      {meta.setores_dotacoes.map((s) => (
                        <option key={s.id} value={s.lotacao}>
                          {s.lotacao}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Projeto / Atividade *</label>
                    <input
                      type="text"
                      required
                      value={dotacao}
                      onChange={(e) => setDotacao(e.target.value)}
                      placeholder="Ex: 2331"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-num font-semibold focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-slate-600 mb-1">Status Operacional</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'Ativo' | 'Em Manutenção' | 'Baixado/Inativo')}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 bg-white focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                  >
                    <option value="Ativo">Ativo</option>
                    <option value="Em Manutenção">Em Manutenção</option>
                    <option value="Baixado/Inativo">Baixado/Inativo</option>
                  </select>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Salvando...' : editId ? 'Atualizar Veículo' : 'Cadastrar Veículo'}
                </button>
              </div>
            </form>
          </aside>
        </div>
      )}

      {/* Modal Histórico & Transferência */}
      {modalOpen && modalVeiculo && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center z-50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-semibold text-sm text-slate-900">
                Prontuário do Veículo{' '}
                <span className="font-mono-num text-teal-700">{modalVeiculo.placa}</span> ·{' '}
                {modalVeiculo.modelo} ({modalVeiculo.lotacao})
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-6 text-xs">
              {/* Transferência de Setor */}
              <form
                onSubmit={handleTransferir}
                className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
              >
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Nova Lotação</label>
                  <select
                    value={transfLotacao}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTransfLotacao(val);
                      const s = meta.setores_dotacoes.find((x) => x.lotacao === val);
                      if (s) setTransfDotacao(s.projeto_atividade);
                    }}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
                  >
                    {meta.setores_dotacoes.map((s) => (
                      <option key={s.id} value={s.lotacao}>
                        {s.lotacao}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Nova Dotação</label>
                  <input
                    type="text"
                    required
                    value={transfDotacao}
                    onChange={(e) => setTransfDotacao(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono-num bg-white"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Motivo / Nº CI</label>
                  <input
                    type="text"
                    value={transfMotivo}
                    onChange={(e) => setTransfMotivo(e.target.value)}
                    placeholder="Ex: CI 088/2026 - Remanejamento"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
                  />
                </div>

                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  Transferir Setor
                </button>
              </form>

              {/* Histórico de Transferências */}
              <div>
                <h4 className="font-semibold text-slate-900 mb-2">
                  Histórico de Transferências de Setor ({transferencias.length})
                </h4>
                {transferencias.length === 0 ? (
                  <p className="text-slate-500">Nenhuma transferência registrada para este veículo.</p>
                ) : (
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {transferencias.map((t) => (
                      <div key={t.id} className="p-2.5 flex flex-wrap justify-between gap-2">
                        <span>
                          <span className="font-mono-num text-slate-500">{formatDateBR(t.data_transferencia)}</span>
                          <span className="text-slate-400"> · </span>
                          <strong>{t.lotacao_anterior}</strong> ({t.dotacao_anterior}) →{' '}
                          <strong className="text-teal-700">{t.lotacao_nova}</strong> ({t.dotacao_nova})
                        </span>
                        <span className="text-slate-600">{t.motivo}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Histórico de Manutenções */}
              <div>
                <h4 className="font-semibold text-slate-900 mb-2">
                  Histórico Individual de Manutenções e Despesas ({manutencoes.length})
                </h4>
                <div className="border border-slate-200 rounded-lg overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="p-2 text-left">Data E-Ciga</th>
                        <th className="p-2 text-left">Fornecedor</th>
                        <th className="p-2 text-left">Tipo</th>
                        <th className="p-2 text-left">Empenho / NF</th>
                        <th className="p-2 text-right">Valor</th>
                        <th className="p-2 text-left">Observações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {manutencoes.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-4 text-center text-slate-500">
                            Nenhuma despesa lançada para esta placa.
                          </td>
                        </tr>
                      ) : (
                        manutencoes.map((m) => (
                          <tr key={m.id}>
                            <td className="p-2 font-mono-num">{formatDateBR(m.data_eciga)}</td>
                            <td className="p-2">{m.fornecedor_nome}</td>
                            <td className="p-2">{m.tipo_despesa}</td>
                            <td className="p-2 font-mono-num">
                              {m.numero_empenho || '—'} · {m.numero_nf || 'Sem NF'}
                            </td>
                            <td className="p-2 text-right font-mono-num font-semibold">
                              {formatBRL(m.valor)}
                            </td>
                            <td className="p-2 text-slate-600">{m.observacoes || '—'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
