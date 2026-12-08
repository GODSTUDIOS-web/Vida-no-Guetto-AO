import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { CharacterProfile } from '../shared/types';

interface AuthModalProps {
  onClose: () => void;
  onAuthenticated: (token: string, character: CharacterProfile) => void;
}

export function AuthModal({ onClose, onAuthenticated }: AuthModalProps) {
  const [tab, setTab] = useState<'login' | 'register' | 'recover'>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [characterName, setCharacterName] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setLoading(true);
    try {
      if (tab === 'login') {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Falha no login.');
        onAuthenticated(data.token, data.character);
      } else if (tab === 'register') {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, email, password, characterName }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Falha no cadastro.');
        setFeedback(`Conta criada! Código de recuperação: ${data.recoveryCode}`);
        onAuthenticated(data.token, data.character);
      } else {
        const res = await fetch('/api/auth/recover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, recoveryCode, newPassword: password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Falha na recuperação.');
        setFeedback(data.message || 'Senha redefinida.');
        setTab('login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro de conexão.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 pointer-events-auto">
      <div className="w-full max-w-md rounded border border-[#2c3b30] bg-[#0f1511] p-6 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-extrabold tracking-wide text-emerald-400 uppercase">Conta Vida no Guetto</h2>
          <button type="button" aria-label="Fechar" onClick={onClose} className="cursor-pointer text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex gap-2 mb-5">
          <button
            type="button"
            onClick={() => setTab('login')}
            className={`cursor-pointer flex-1 rounded py-2 text-xs font-bold uppercase ${
              tab === 'login' ? 'bg-emerald-700 text-white' : 'bg-[#1a241d] text-slate-300'
            }`}
          >
            Entrar
          </button>
          <button
            type="button"
            onClick={() => setTab('register')}
            className={`cursor-pointer flex-1 rounded py-2 text-xs font-bold uppercase ${
              tab === 'register' ? 'bg-emerald-700 text-white' : 'bg-[#1a241d] text-slate-300'
            }`}
          >
            Criar Conta
          </button>
          <button
            type="button"
            onClick={() => setTab('recover')}
            className={`cursor-pointer flex-1 rounded py-2 text-xs font-bold uppercase ${
              tab === 'recover' ? 'bg-emerald-700 text-white' : 'bg-[#1a241d] text-slate-300'
            }`}
          >
            Recuperar
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="auth-user" className="block text-xs font-bold text-slate-300 mb-1">
              Usuário
            </label>
            <input
              id="auth-user"
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="ex: cidadao_ls"
              className="w-full rounded border border-slate-700 bg-[#17211a] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {tab === 'register' && (
            <>
              <div>
                <label htmlFor="auth-email" className="block text-xs font-bold text-slate-300 mb-1">
                  E-mail
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="voce@exemplo.com"
                  className="w-full rounded border border-slate-700 bg-[#17211a] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="auth-char" className="block text-xs font-bold text-slate-300 mb-1">
                  Nome do Personagem
                </label>
                <input
                  id="auth-char"
                  type="text"
                  required
                  value={characterName}
                  onChange={(e) => setCharacterName(e.target.value)}
                  placeholder="ex: Mano_Grove"
                  className="w-full rounded border border-slate-700 bg-[#17211a] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </>
          )}

          {tab === 'recover' && (
            <div>
              <label htmlFor="auth-rec" className="block text-xs font-bold text-slate-300 mb-1">
                Código de Recuperação
              </label>
              <input
                id="auth-rec"
                type="text"
                required
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value)}
                placeholder="ex: LS-2026"
                className="w-full rounded border border-slate-700 bg-[#17211a] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-pass" className="block text-xs font-bold text-slate-300 mb-1">
              {tab === 'recover' ? 'Nova Senha' : 'Senha'}
            </label>
            <input
              id="auth-pass"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 6 caracteres"
              className="w-full rounded border border-slate-700 bg-[#17211a] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {error && <div className="rounded bg-rose-950/70 border border-rose-700 px-3 py-2 text-xs text-rose-200">{error}</div>}
          {feedback && <div className="rounded bg-emerald-950/70 border border-emerald-700 px-3 py-2 text-xs text-emerald-200">{feedback}</div>}

          <button
            type="submit"
            disabled={loading}
            className="cursor-pointer w-full rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 py-2.5 text-sm font-extrabold uppercase tracking-wide text-white"
          >
            {loading ? 'Processando...' : tab === 'login' ? 'Autenticar' : tab === 'register' ? 'Cadastrar e Entrar' : 'Redefinir Senha'}
          </button>
        </form>

        <div className="mt-4 pt-3 border-t border-slate-800 text-[11px] text-slate-400">
          Conta cidadão pronta para testes: <span className="text-emerald-300 font-semibold">cidadao_ls</span> / senha <span className="text-emerald-300 font-semibold">guetto123</span>
        </div>
      </div>
    </div>
  );
}
