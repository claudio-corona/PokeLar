import { useEffect, useState } from 'react';
import { ArrowLeft, Dices, Radio, RefreshCw, Send } from 'lucide-react';
import { pokelarAudio } from '../../utils/audio';
import { fetchComMessagesFromDb, fetchTrainerPeersFromDb, sendComMessageToDb } from '../../services/cloudDbClient';
import type { ComMessageEntry, PeerTrainerSummary } from '../../types/pokelar';
import { ComMessageList } from '../ComMessageList';
import { masterField } from '../MasterRecordFields';
import { silphPanel, silphAction, silphSecondary } from '../silphTheme';

interface ComTouchScreenProps {
  trainerId?: number;
  onLaunchTest: (moduleId: string) => void;
  onLaunchCustomDice?: (actionName: string, diceCount: number, moduleId?: string) => void;
  onBack: () => void;
}

export function ComTouchScreen({ trainerId, onLaunchTest, onLaunchCustomDice, onBack }: ComTouchScreenProps) {
  const [recipient, setRecipient] = useState('base');
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState<ComMessageEntry[]>([]);
  const [peers, setPeers] = useState<PeerTrainerSummary[]>([]);
  const [filter, setFilter] = useState<'Tutti' | 'Ricevuti' | 'Inviati'>('Tutti');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function refresh() {
    if (!trainerId) return;
    setLoading(true);
    setError('');
    try {
      const [entries, trainers] = await Promise.all([fetchComMessagesFromDb(), fetchTrainerPeersFromDb()]);
      setMessages(entries);
      setPeers(trainers.filter((trainer) => trainer.trainerType === 'PG' && trainer.id !== trainerId));
    } catch (error) {
      setError(String(error));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setMessages([]);
    setPeers([]);
    setRecipient('base');
    void refresh();
  }, [trainerId]);

  const shown = [...messages].reverse().filter((row) =>
    filter === 'Tutti' || (filter === 'Inviati') === (Number(row.sender_trainer_id) === trainerId));

  return <div className="space-y-3">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
      <h2 className="flex items-center gap-2 font-mono text-sm font-bold text-cyan-200"><Radio size={17} /> Modulo COM</h2>
      <div className="flex gap-2">
        <button type="button" className={silphSecondary} disabled={loading || !trainerId} onClick={() => void refresh()}>
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Aggiorna
        </button>
        <button type="button" className={silphSecondary} onClick={onBack}><ArrowLeft size={14} /> Indietro</button>
      </div>
    </header>
    {!trainerId && <p className="text-sm text-slate-400">Accedi con un PG collegato per usare COM.</p>}
    <form className={`${silphPanel} space-y-2 p-3`} onSubmit={async (event) => {
      event.preventDefault();
      if (sending || !trainerId || !message.trim()) return;
      setSending(true);
      setError('');
      setNotice('');
      try {
        await sendComMessageToDb(recipient === 'base'
          ? { message, recipientIsBase: true }
          : { message, recipientTrainerId: Number(recipient) });
        setMessage('');
        setFilter('Inviati');
        setNotice('Messaggio inviato.');
        pokelarAudio.playSuccessChirp();
        await refresh();
      } catch (error) {
        setError(String(error));
      } finally {
        setSending(false);
      }
    }}>
      <label className="block text-sm">Destinatario
        <select className={masterField} value={recipient} onChange={(event) => setRecipient(event.target.value)} disabled={sending || !trainerId}>
          <option value="base">Campo Base</option>
          {peers.map((trainer) => <option key={trainer.id} value={trainer.id}>{trainer.name} · {trainer.trnrCode}</option>)}
        </select>
      </label>
      <label className="block text-sm">Messaggio
        <textarea className={masterField} rows={2} maxLength={4000} value={message} onChange={(event) => setMessage(event.target.value)} disabled={sending || !trainerId} />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className={silphSecondary} onClick={() => {
          if (onLaunchCustomDice) onLaunchCustomDice('Prova collegamento radio', 4, 'COM');
          else onLaunchTest('COM');
        }}><Dices size={15} /> Prova collegamento</button>
        <button type="submit" className={silphAction} disabled={!trainerId || !message.trim() || sending}><Send size={15} className="mr-1 inline" /> Invia</button>
      </div>
    </form>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-300">{notice}</p>}
    <div className="flex flex-wrap gap-2">
      {(['Tutti', 'Ricevuti', 'Inviati'] as const).map((tab) => <button type="button" key={tab} className={silphSecondary}
        aria-pressed={tab === filter} onClick={() => setFilter(tab)}>{tab}</button>)}
    </div>
    <div className="max-h-72 overflow-auto"><ComMessageList messages={shown} /></div>
  </div>;
}
