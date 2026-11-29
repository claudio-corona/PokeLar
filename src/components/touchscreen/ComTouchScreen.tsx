import { useState, useEffect, useCallback } from 'react';
import {
  Radio,
  Send,
  Dices,
  MessageSquare,
  RefreshCw,
  FileSpreadsheet,
  ArrowLeft
} from 'lucide-react';
import { pokelarAudio } from '../../utils/audio';
import { fetchComMessagesFromDb, fetchTrainerPeersFromDb, sendComMessageToDb } from '../../services/cloudDbClient';
import type { ComMessageEntry, PeerTrainerSummary } from '../../types/pokelar';

interface ComTouchScreenProps {
  onLaunchTest: (moduleId: string) => void;
  onLaunchCustomDice?: (actionName: string, diceCount: number, moduleId?: string) => void;
  onBack: () => void;
  trainerId?: number;
}

const RADIO_CHANNELS = [
  { id: 1, name: 'Ch 1: Base Silph', short: 'Base Silph', freq: '142.80 MHz' },
  { id: 2, name: 'Ch 2: Zona di Scavo', short: 'Zona di Scavo', freq: '155.40 MHz' },
  { id: 3, name: 'Ch 3: Emergenza SOS', short: 'Emergenza SOS', freq: '121.50 MHz' },
  { id: 4, name: 'Ch 4: Frequenza Libera', short: 'Frequenza Libera', freq: '144.10 MHz' }
];

const matchesRadioChannel = (
  msgChannel: string,
  ch: (typeof RADIO_CHANNELS)[number]
): boolean => {
  const norm = (msgChannel || '').trim().toLowerCase();
  if (!norm) return false;
  if (norm === String(ch.id)) return true;
  if (norm.includes(ch.short.toLowerCase())) return true;
  if (norm.includes(ch.freq.toLowerCase())) return true;
  const chNumRegex = new RegExp(`(?:^|\\b)(?:ch\\.?\\s*|canale\\s*)${ch.id}(?:\\b|:|$)`, 'i');
  return chNumRegex.test(norm);
};

export function ComTouchScreen({
  onLaunchTest,
  onLaunchCustomDice,
  onBack,
  trainerId
}: ComTouchScreenProps) {
  const [selectedChannelId, setSelectedChannelId] = useState<number>(1);
  const [channelFilter, setChannelFilter] = useState<'all' | number>(1);
  const [customMsg, setCustomMsg] = useState('');
  const [messages, setMessages] = useState<ComMessageEntry[]>([]);
  const [peers, setPeers] = useState<PeerTrainerSummary[]>([]);
  const [direct, setDirect] = useState(false);
  const [recipient, setRecipient] = useState('base');
  const [direction, setDirection] = useState<'Tutti' | 'Ricevuti' | 'Inviati'>('Tutti');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [synced, setSynced] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedChannel = RADIO_CHANNELS.find((c) => c.id === selectedChannelId) || RADIO_CHANNELS[0];

  const refresh = useCallback(async () => {
    if (!trainerId) return;
    setLoading(true);
    setError('');
    const [feed, roster] = await Promise.allSettled([fetchComMessagesFromDb(), fetchTrainerPeersFromDb()]);
    if (feed.status === 'fulfilled') setMessages(feed.value);
    else setError(String(feed.reason));
    setSynced(feed.status === 'fulfilled');
    if (roster.status === 'fulfilled') {
      const recipients = roster.value.filter((trainer) => trainer.trainerType === 'PG' && trainer.id !== trainerId);
      setPeers(recipients);
      setRecipient((value) => recipients.some((trainer) => String(trainer.id) === value) ? value : 'base');
    } else if (feed.status === 'fulfilled') setError('Elenco destinatari non disponibile.');
    setLoading(false);
  }, [trainerId]);

  useEffect(() => { void refresh(); }, [refresh]);

  const handleSelectChannel = (channelId: number) => {
    pokelarAudio.playClick();
    setSelectedChannelId(channelId);
    setChannelFilter(channelId);
    setDirect(false);
    setNotice('');
  };

  const handleSendMessage = async () => {
    const message = customMsg.trim();
    if (!message || !trainerId || sending) return;
    setSending(true);
    setError('');
    setNotice('');
    try {
      await sendComMessageToDb(direct
        ? recipient === 'base' ? { message, recipientIsBase: true } : { message, recipientTrainerId: Number(recipient) }
        : { message, radioChannel: selectedChannel.name });
      pokelarAudio.playSuccessChirp();
      if (direct) setDirection('Inviati');
      else setChannelFilter(selectedChannel.id);
      setCustomMsg('');
      setNotice('Messaggio inviato.');
      await refresh();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setSending(false);
    }
  };

  const radioMessages = messages.filter((message) => message.recipient_trainer_id == null && !Number(message.recipient_is_base));
  const filteredMessages = direct
    ? messages.filter((message) => message.recipient_trainer_id != null || Number(message.recipient_is_base)).filter((message) =>
      direction === 'Tutti' || (direction === 'Inviati') === (Number(message.sender_trainer_id) === trainerId))
    : radioMessages.filter((message) => channelFilter === 'all' || matchesRadioChannel(message.channel, selectedChannel));

  const feedButton = 'px-2 py-0.5 rounded border transition-all shrink-0 cursor-pointer';
  const activeFeedButton = 'bg-blue-600 text-white border-blue-500 font-bold';
  const idleFeedButton = 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200';

  return (
    <div className="space-y-3">
      {/* Top Header Bar */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-full bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400">
            <Radio className="w-3.5 h-3.5" />
          </div>
          <div>
            <span className="text-xs font-bold text-slate-100 uppercase tracking-wider">Modulo COM</span>
            <span className="text-[10px] text-blue-400 font-mono ml-2">Comunicazioni Sul Campo Silph</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {trainerId && (
            <button
              onClick={() => {
                pokelarAudio.playClick();
                void refresh();
              }}
              title="Aggiorna messaggi COM"
              className="p-1 rounded bg-slate-900 text-cyan-400 hover:text-cyan-300 border border-slate-800 hover:border-cyan-500/40 text-[10px] flex items-center gap-1 font-mono transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Aggiorna</span>
            </button>
          )}

          <button
            onClick={() => {
              pokelarAudio.playClick();
              onBack();
            }}
            className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 text-[10px] flex items-center gap-1 font-mono transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3 h-3" />
            <span>Indietro</span>
          </button>
        </div>
      </div>

      {/* Sync Status Banner */}
      {trainerId ? (
        <div className="p-1.5 px-2 bg-emerald-950/40 rounded-lg border border-emerald-500/30 flex items-center justify-between text-[10px] font-mono text-emerald-300">
          <span className="flex items-center gap-1.5 truncate">
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            {loading ? 'Sincronizzazione' : synced ? 'Sincronizzato con Silph/MariaDB' : 'Silph/MariaDB · In attesa'} <strong>COM</strong>
          </span>
          <span className="text-[9px] text-slate-400 shrink-0">
            {messages.length} msg totali
          </span>
        </div>
      ) : (
        <div className="p-1.5 px-2 bg-slate-900 rounded-lg border border-slate-800 flex items-center justify-between text-[10px] text-slate-400">
          <span>Canali radio Silph</span>
          <span className="text-cyan-400 text-[9px] font-mono">Accedi con un PG collegato</span>
        </div>
      )}

      {/* Channel Selector Strip (4 Canali: cliccando filtra automaticamente le conversazioni) */}
      <div className="p-2 bg-slate-900 rounded-xl border border-slate-800 space-y-1.5">
        <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
          <span>SELEZIONA CANALE RADIO:</span>
          <span className="text-emerald-400 flex items-center gap-1 font-bold">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
            {selectedChannel.freq}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
          {RADIO_CHANNELS.map((ch) => {
            const count = radioMessages.filter((m) => matchesRadioChannel(m.channel, ch)).length;
            const isSelected = !direct && selectedChannelId === ch.id && channelFilter === ch.id;
            const isTransmitOnly = !direct && selectedChannelId === ch.id && channelFilter === 'all';

            return (
              <button
                key={ch.id}
                aria-pressed={isSelected || isTransmitOnly}
                onClick={() => handleSelectChannel(ch.id)}
                className={`p-2 rounded-lg text-left border transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-blue-950/90 text-blue-100 border-blue-500/70 font-bold shadow-sm'
                    : isTransmitOnly
                    ? 'bg-slate-950 text-blue-200 border-blue-500/40'
                    : 'bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate font-semibold">{ch.name}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded text-[9px] shrink-0 ${
                      isSelected
                        ? 'bg-blue-500/30 text-blue-200 border border-blue-400/30'
                        : 'bg-slate-900 text-slate-400 border border-slate-800'
                    }`}
                  >
                    {count}
                  </span>
                </div>
                <div className="text-[9px] text-slate-500 mt-0.5">{ch.freq}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Conversation Feed Header */}
      <div className="flex items-center justify-between text-[10px] font-mono px-0.5">
        <span className="text-slate-300 flex items-center gap-1.5 truncate">
          <MessageSquare className="w-3 h-3 text-cyan-400 shrink-0" />
          <span className="truncate">
            {direct ? `Messaggi diretti (${filteredMessages.length})` : channelFilter === 'all'
              ? `Tutte le frequenze (${filteredMessages.length})`
              : `${selectedChannel.name} (${filteredMessages.length})`}
          </span>
        </span>
        <div className="flex flex-wrap justify-end gap-1">
          <button type="button" aria-pressed={direct} className={`${feedButton} ${direct ? activeFeedButton : idleFeedButton}`} onClick={() => {
            pokelarAudio.playClick();
            setDirect(!direct);
            setNotice('');
          }}>Diretti</button>
          {!direct && <button
            type="button"
            aria-pressed={channelFilter === 'all'}
            onClick={() => {
              pokelarAudio.playClick();
              setChannelFilter((prev) => (prev === 'all' ? selectedChannelId : 'all'));
            }}
            className={`${feedButton} ${channelFilter === 'all' ? activeFeedButton : idleFeedButton}`}
          >
            {channelFilter === 'all' ? 'Mostra solo canale attivo' : 'Tutti i canali'}
          </button>}
        </div>
      </div>

      {direct && <div className="flex flex-wrap gap-1 font-mono text-[10px]">
        {(['Tutti', 'Ricevuti', 'Inviati'] as const).map((tab) => <button key={tab} type="button" aria-pressed={direction === tab}
          className={`${feedButton} ${direction === tab ? activeFeedButton : idleFeedButton}`} onClick={() => setDirection(tab)}>{tab}</button>)}
      </div>}

      {/* Messages Feed */}
      <div className="space-y-1.5 max-h-[190px] overflow-y-auto pr-1">
        {filteredMessages.length > 0 ? (
          filteredMessages.map((m) => (
            <div
              key={m.id}
              className="p-2.5 bg-slate-900/90 rounded-lg border border-slate-800 text-xs space-y-1"
            >
              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span className="text-cyan-400 font-semibold">{m.sender_name}{direct && ` → ${Number(m.recipient_is_base) ? 'Campo Base' : m.recipient_name ?? 'PG'}`}</span>
                <span className="flex items-center gap-1">
                  <span className="text-blue-300 bg-blue-950 px-1 rounded border border-blue-500/20">{m.channel}</span>
                  <span>·</span>
                  <span>{m.created_at.slice(11,16).replace(/^0/, '')}</span>
                </span>
              </div>
              <p className="text-slate-200 text-xs leading-relaxed">
                "{m.message}"
              </p>
            </div>
          ))
        ) : (
          <div className="p-3 bg-slate-950 rounded-lg border border-slate-800 text-center text-[11px] text-slate-500">
            {direct ? 'Nessun messaggio diretto.' : channelFilter === 'all' ? 'Nessuna comunicazione ricevuta.' : `Nessuna comunicazione ricevuta su ${selectedChannel.name}.`}
          </div>
        )}
      </div>

      {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
      {notice && <p role="status" className="text-xs text-emerald-300">{notice}</p>}
      {/* Send Message Input & Dice Action */}
      <div className="space-y-1.5">
        {direct && <label className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-400">Destinatario
          <select className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-xs text-slate-100" value={recipient}
            disabled={sending || !trainerId} onChange={(event) => setRecipient(event.target.value)}>
            <option value="base">Campo Base</option>
            {peers.map((trainer) => <option key={trainer.id} value={trainer.id}>{trainer.name}</option>)}
          </select>
        </label>}
        <div className="flex gap-1.5">
          <input
            type="text"
            aria-label={direct ? "Messaggio diretto" : "Messaggio radio"}
            maxLength={4000}
            disabled={sending || !trainerId}
            value={customMsg}
            onChange={(e) => setCustomMsg(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
            placeholder={direct ? 'Scrivi un messaggio diretto…' : `Messaggio per ${selectedChannel.name}...`}
            className="min-w-0 flex-1 px-3 py-1.5 text-xs bg-slate-950 rounded-lg border border-slate-800 text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
          />
          <button
            onClick={handleSendMessage}
            disabled={sending || !trainerId || !customMsg.trim()}
            className={`px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-bold text-xs rounded-lg flex items-center justify-center gap-1 transition-all disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>Invia</span>
          </button>
        </div>

        <button
          onClick={() => {
            if (onLaunchCustomDice) {
              onLaunchCustomDice(`Trasmissione Radio ${selectedChannel.name}`, 4, 'COM');
            } else {
              onLaunchTest('COM');
            }
          }}
          className="w-full py-1.5 bg-slate-900 hover:bg-slate-850 text-cyan-400 font-bold text-xs rounded-xl border border-cyan-500/30 flex items-center justify-center gap-1.5"
        >
          <Dices className="w-3.5 h-3.5" />
          <span>Lancia Prova Collegamento Radio (D6)</span>
        </button>
      </div>
    </div>
  );
}
