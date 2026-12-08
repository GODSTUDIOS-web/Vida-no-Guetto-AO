import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { AdminLog, CharacterProfile, ServerSettings } from '../shared/types';

interface AdminPanelProps {
  token: string;
  onClose: () => void;
  onRefreshEconomy: () => Promise<void>;
}

export function AdminPanel({ token, onClose, onRefreshEconomy }: AdminPanelProps) {
  const [characters, setCharacters] = useState<CharacterProfile[]>([]);
  const [logs, setLogs] = useState<AdminLog[]>([]);
  const [settings, setSettings] = useState<ServerSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadOverview = async () => {
    try {
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Acesso negado.');
      setCharacters(data.characters);
      setLogs(data.logs);
      setSettings(data.serverSettings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar painel.');
    }
  };

  useEffect(() => {
    loadOverview();
  }, [token]);

  const sendAdminAction = async (payload: Record<string, unknown>, msg: string) => {
    setError(null);
    setNotice(null);
    const res = await fetch('/api/admin/action', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Erro ao executar comando.');
      return;
    }
    setCharacters(data.characters);
    setLogs(data.logs);
    setSettings(data.serverSettings);
    setNotice(msg);
    await onRefreshEconomy();
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 pointer-events-auto">
      <div className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded border border-amber-700/60 bg-[#0f1511] text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div>
            <h2 className="text-base font-extrabold uppercase tracking-wide text-amber-400">Painel Administrativo — Vida no Guetto</h2>
            <p className="text-xs text-slate-400">Moderação, economia, configurações do servidor e logs de auditoria</p>
          </div>
          <button type="button" aria-label="Fechar painel administrativo" onClick={onClose} className="cursor-pointer text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {error && <div className="rounded bg-rose-950/80 border border-rose-700 px-3 py-2 text-rose-200">{error}</div>}
          {notice && <div className="rounded bg-emerald-950/80 border border-emerald-700 px-3 py-2 text-emerald-200">{notice}</div>}

          <div>
            <div className="font-bold uppercase text-slate-300 mb-2">Jogadores Cadastrados ({characters.length})</div>
            <div className="space-y-2">
              {characters.map((c) => (
                <div key={c.id} className="rounded border border-slate-800 bg-[#141c16] p-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-white text-sm">
                      {c.name} <span className="text-xs text-amber-300">[{c.role}]</span>
                    </div>
                    <div className="text-slate-400 tabular-nums">
                      Carteira: ${c.cash} · Banco: ${c.bankBalance} · Advertências: {c.warnings} {c.bannedUntil ? '· BANIDO' : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => sendAdminAction({ action: 'grant_money', targetId: c.id, amount: 1000 }, `+$1000 concedido para ${c.name}`)}
                      className="cursor-pointer rounded bg-emerald-700 hover:bg-emerald-600 px-2.5 py-1 font-bold text-white"
                    >
                      +$1000 Banco
                    </button>
                    <button
                      type="button"
                      onClick={() => sendAdminAction({ action: 'warn', targetId: c.id, reason: 'Advertência administrativa' }, `${c.name} advertido.`)}
                      className="cursor-pointer rounded bg-amber-700 hover:bg-amber-600 px-2.5 py-1 font-bold text-white"
                    >
                      Advertir
                    </button>
                    {c.bannedUntil ? (
                      <button
                        type="button"
                        onClick={() => sendAdminAction({ action: 'unban', targetId: c.id }, `${c.name} desbanido.`)}
                        className="cursor-pointer rounded bg-sky-700 hover:bg-sky-600 px-2.5 py-1 font-bold text-white"
                      >
                        Desbanir
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => sendAdminAction({ action: 'ban', targetId: c.id, reason: 'Violação RP' }, `${c.name} banido por 24h.`)}
                        className="cursor-pointer rounded bg-rose-700 hover:bg-rose-600 px-2.5 py-1 font-bold text-white"
                      >
                        Banir 24h
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {settings && (
            <div className="border-t border-slate-800 pt-4">
              <div className="font-bold uppercase text-slate-300 mb-2">Configurações do Servidor</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label htmlFor="adm-name" className="block text-slate-400 mb-1">Nome do Servidor</label>
                  <input
                    id="adm-name"
                    type="text"
                    value={settings.serverName}
                    onChange={(e) => setSettings({ ...settings, serverName: e.target.value })}
                    className="w-full rounded border border-slate-700 bg-[#17211a] px-2.5 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label htmlFor="adm-mult" className="block text-slate-400 mb-1">Multiplicador Salarial</label>
                  <input
                    id="adm-mult"
                    type="number"
                    step="0.1"
                    min="0.5"
                    max="5"
                    value={settings.economyMultiplier}
                    onChange={(e) => setSettings({ ...settings, economyMultiplier: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-[#17211a] px-2.5 py-1.5 text-white tabular-nums"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => sendAdminAction({ action: 'update_settings', settings }, 'Configurações globais salvas!')}
                  className="cursor-pointer rounded bg-amber-600 hover:bg-amber-500 py-2 font-bold uppercase text-white"
                >
                  Salvar Servidor
                </button>
              </div>
            </div>
          )}

          <div className="border-t border-slate-800 pt-4">
            <div className="font-bold uppercase text-slate-300 mb-2">Logs Recentes</div>
            <div className="space-y-1 max-h-36 overflow-y-auto">
              {logs.map((l) => (
                <div key={l.id} className="rounded bg-[#141c16] px-3 py-1.5 flex justify-between text-slate-300">
                  <span>
                    <strong className="text-amber-300">{l.actorName}</strong> · {l.action} · {l.target}
                  </span>
                  <span className="text-slate-500 tabular-nums">{new Date(l.createdAt).toLocaleTimeString('pt-BR')}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
