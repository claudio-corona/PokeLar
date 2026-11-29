import type { ComMessageEntry } from '../types/pokelar';
import { silphPanel } from './silphTheme';

export function ComMessageList({ messages }: { messages: ComMessageEntry[] }) {
  return <div className="space-y-2" aria-label="Messaggi COM">
    {messages.length === 0 && <p className={`${silphPanel} p-3 text-sm text-slate-400`}>Nessun messaggio.</p>}
    {messages.map((message) => {
      const recipient = Number(message.recipient_is_base) ? 'Campo Base' : message.recipient_name ??
        (message.recipient_trainer_id ? 'PG' : message.channel);
      return <article key={message.id} className={`${silphPanel} space-y-1 p-3`}>
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-xs">
          <span className="min-w-0 break-words text-slate-300"><strong className="text-cyan-300">{message.sender_name}</strong> → {recipient}</span>
          <time className="text-slate-400" dateTime={message.created_at.replace(' ', 'T')}>{message.created_at.slice(0, 16)}</time>
        </header>
        <p className="whitespace-pre-wrap break-words text-sm text-slate-100">{message.message}</p>
      </article>;
    })}
  </div>;
}
