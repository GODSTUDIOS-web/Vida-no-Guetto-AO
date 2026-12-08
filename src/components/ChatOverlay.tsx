import { useState, type FormEvent } from 'react';
import { Send, X } from 'lucide-react';
import type { ChatChannel, ChatMessage } from '../shared/types';

interface ChatOverlayProps {
  messages: ChatMessage[];
  onSend: (channel: ChatChannel, text: string, recipientName?: string) => Promise<void>;
  onClose: () => void;
}

export function ChatOverlay({ messages, onSend, onClose }: ChatOverlayProps) {
  const [channel, setChannel] = useState<ChatChannel>('global');
  const [recipient, setRecipient] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setError(null);
    try {
      await onSend(channel, text.trim(), channel === 'private' ? recipient.trim() : undefined);
      setText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar.');
    }
  };

  return (
    <div
      data-testid="chat-overlay"
      className="fixed left-3 top-28 sm:top-auto sm:left-4 sm:bottom-40 z-30 w-[310px] sm:w-[340px] max-w-[85vw] rounded border border-[#2c3b30] bg-[#0f1511]/95 shadow-[0_12px_30px_rgba(0,0,0,0.8)] pointer-events-auto"
    >
      <div className="flex items-center justify-between border-b border-[#253228] px-3 py-2">
        <div className="flex items-center gap-1.5">
          {(['global', 'proximity', 'private'] as ChatChannel[]).map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => setChannel(ch)}
              className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-bold uppercase ${
                channel === ch ? 'bg-emerald-700 text-white' : 'bg-[#1a241d] text-slate-300 hover:text-white'
              }`}
            >
              {ch === 'global' ? 'Global' : ch === 'proximity' ? 'Próximo' : 'Privado'}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label="Fechar chat"
          onClick={onClose}
          className="cursor-pointer text-slate-400 hover:text-white p-0.5"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="h-44 overflow-y-auto px-3 py-2 space-y-1.5 text-xs">
        {messages.length === 0 ? (
          <div className="text-slate-400 italic">Nenhuma mensagem recente.</div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="leading-snug">
              <span
                className={`mr-1.5 text-[10px] font-bold uppercase ${
                  m.channel === 'private'
                    ? 'text-fuchsia-400'
                    : m.channel === 'proximity'
                      ? 'text-sky-400'
                      : 'text-emerald-400'
                }`}
              >
                [{m.channel === 'private' ? 'PV' : m.channel === 'proximity' ? '30m' : 'GL'}]
              </span>
              <span className="font-bold text-amber-300">{m.senderName}: </span>
              <span className="text-slate-100">{m.text}</span>
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleSubmit} className="border-t border-[#253228] p-2 space-y-1.5">
        {channel === 'private' && (
          <input
            type="text"
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            placeholder="Nome do destinatário"
            aria-label="Nome do destinatário"
            className="w-full rounded border border-slate-700 bg-[#151d18] px-2.5 py-1 text-xs text-white focus:border-emerald-500 focus:outline-none"
          />
        )}
        <div className="flex gap-1.5">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Digite sua mensagem..."
            aria-label="Mensagem do chat"
            className="flex-1 rounded border border-slate-700 bg-[#151d18] px-2.5 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            aria-label="Enviar mensagem"
            className="cursor-pointer rounded bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-white"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
        {error && <div className="text-[11px] text-rose-400">{error}</div>}
      </form>
    </div>
  );
}
