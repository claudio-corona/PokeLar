import { useEffect, useState } from 'react';
import type {BoundCampaignClient} from '../services/campaignSession';
import { Radio, RefreshCw, Send } from 'lucide-react';
import { deleteAdminComMessage, fetchComMessagesFromDb, sendAdminComMessage } from '../services/cloudDbClient';
import type { AdminTrainerListRow, ComMessageEntry } from '../types/pokelar';
import { ComMessageList } from './ComMessageList';
import { masterField } from './MasterRecordFields';
import { silphMasterAction, silphPanel } from './silphTheme';

export function MasterComEditor({ trainers,client,readOnly=false }: { trainers: AdminTrainerListRow[];client?:BoundCampaignClient;readOnly?:boolean }) {
  const [sender, setSender] = useState('');
  const [recipients, setRecipients] = useState<number[]>([]);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState<ComMessageEntry[]>([]);
  const [filter, setFilter] = useState<'Tutti' | 'Per Campo Base'>('Tutti');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const busy = sending || loading || deleting;

  async function refresh() {
    setLoading(true);
    try {
      setMessages((client?(await client.scoped<{messages:ComMessageEntry[]}>('/api/admin/com/messages')).messages:await fetchComMessagesFromDb(true)).slice().reverse());
    } catch (error) {
      setError(String(error));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);
  async function remove(entry: ComMessageEntry, recipient: string) {
    if (readOnly || busy || !window.confirm(`Eliminare definitivamente il messaggio da ${entry.sender_name} a ${recipient}?`)) return;
    setDeleting(true);
    setError('');
    setStatus('');
    try {
      if(client)await client.scoped('/api/admin/com/messages/'+entry.id,'DELETE');else await deleteAdminComMessage(entry.id);
      setMessages((current) => current.filter((item) => item.id !== entry.id));
      setStatus('Messaggio eliminato.');
    } catch (error) {
      setError(String(error));
    } finally {
      setDeleting(false);
    }
  }
  const sorted = [...trainers].sort((first, second) => first.name.localeCompare(second.name, 'it'));
  const visibleRecipients = sorted.filter((trainer) => trainer.trainer_type === 'PG' &&
    `${trainer.name} ${trainer.trnr_code}`.toLowerCase().includes(query.trim().toLowerCase()));
  const shown = filter === 'Per Campo Base' ? messages.filter((message) => Number(message.recipient_is_base) === 1) : messages;

  return <div className="grid gap-4 xl:grid-cols-2">
    {!readOnly&&<form className={`${silphPanel} self-start space-y-3 p-4`} onSubmit={async (event) => {
      event.preventDefault();
      if (readOnly || !recipients.length || !message.trim() || busy) return;
      setSending(true);
      setError('');
      setStatus('');
      try {
        const payload={senderTrainerId:sender?Number(sender):null,recipientTrainerIds:recipients.map(Number),message};
        const {ids}=client?await client.scoped<{ids:number[]}>('/api/admin/com/messages','POST',payload):await sendAdminComMessage(payload);
        setMessage('');
        setRecipients([]);
        setFilter('Tutti');
        setStatus(ids.length === 1 ? 'Messaggio inviato.' : `Messaggio inviato a ${ids.length} PG.`);
        await refresh();
      } catch (error) {
        setError(String(error));
      } finally {
        setSending(false);
      }
    }}>
      <h4 className="flex items-center gap-2 font-mono text-sm font-bold text-cyan-200"><Radio size={16} /> Nuovo messaggio</h4>
      <label className="block text-sm">Mittente
        <select className={masterField} value={sender} onChange={(event) => setSender(event.target.value)} disabled={sending}>
          <option value="">Campo Base</option>
          {sorted.map((trainer) => <option key={trainer.id} value={trainer.id}>{trainer.name} · {trainer.trainer_type}</option>)}
        </select>
      </label>
      <fieldset className="space-y-2">
        <legend className="text-sm">Destinatari PG · {recipients.length} selezionati</legend>
        <input type="search" aria-label="Cerca destinatari PG" placeholder="Cerca nome o codice TRNR" className={masterField} value={query}
          onChange={(event) => setQuery(event.target.value)} />
        <div className="grid max-h-44 gap-1 overflow-auto sm:grid-cols-2">
          {visibleRecipients.map((trainer) => <label key={trainer.id} className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-sm">
            <input type="checkbox" checked={recipients.includes(trainer.id)} disabled={sending}
              onChange={(event) => setRecipients((current) => event.target.checked
                ? [...current, trainer.id] : current.filter((id) => id !== trainer.id))} />
            <span>{trainer.name}</span>
          </label>)}
          {!visibleRecipients.length && <p className="text-sm text-slate-400">Nessun PG trovato.</p>}
        </div>
      </fieldset>
      <label className="block text-sm">Messaggio
        <textarea className={masterField} rows={4} maxLength={4000} value={message} onChange={(event) => setMessage(event.target.value)} disabled={sending} />
      </label>
      <button type="submit" className={silphMasterAction} disabled={busy || !message.trim() || !recipients.length}>
        <Send size={15} className="mr-1 inline" /> Invia messaggio
      </button>
    </form>}
    <section className="min-w-0 space-y-2">
      <div className="flex flex-wrap gap-2">
        {(['Tutti', 'Per Campo Base'] as const).map((tab) => <button type="button" className={silphMasterAction} key={tab}
          aria-pressed={tab === filter} onClick={() => setFilter(tab)}>{tab}</button>)}
        <button type="button" className={silphMasterAction} disabled={busy} onClick={() => { setError(''); void refresh(); }}>
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Aggiorna
        </button>
      </div>
      {status && <p role="status" className="text-sm text-emerald-300">{status}</p>}
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      <div className="max-h-[65vh] overflow-auto"><ComMessageList messages={shown} busy={busy} onDelete={readOnly?undefined:remove} /></div>
    </section>
  </div>;
}
