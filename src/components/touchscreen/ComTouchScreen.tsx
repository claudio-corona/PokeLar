import { useState, useEffect } from 'react';
import { 
  Radio, 
  Send, 
  Dices, 
  Wifi, 
  CheckCircle2, 
  Volume2, 
  VolumeX, 
  MessageSquare,
  RefreshCw,
  FileSpreadsheet,
  ArrowLeft
} from 'lucide-react';
import { pokelarAudio } from '../../utils/audio';
import { 
  ComMessage, 
  DEFAULT_COM_MESSAGES, 
  fetchComMessagesFromSheet, 
  sendComMessageToSheet 
} from '../../services/googleDrivePokemon';

interface ComTouchScreenProps {
  onLaunchTest: (moduleId: string) => void;
  onLaunchCustomDice?: (actionName: string, diceCount: number, moduleId?: string) => void;
  onBack: () => void;
  accessToken?: string | null;
  spreadsheetId?: string | null;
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
  accessToken,
  spreadsheetId
}: ComTouchScreenProps) {
  const [selectedChannelId, setSelectedChannelId] = useState<number>(1);
  const [channelFilter, setChannelFilter] = useState<'all' | number>(1);
  const [customMsg, setCustomMsg] = useState('');
  const [messages, setMessages] = useState<ComMessage[]>(DEFAULT_COM_MESSAGES);
  const [isLoadingSheet, setIsLoadingSheet] = useState(false);
  const [isSendingSheet, setIsSendingSheet] = useState(false);

  const selectedChannel = RADIO_CHANNELS.find((c) => c.id === selectedChannelId) || RADIO_CHANNELS[0];

  // Fetch from Google Sheet if connected
  const loadMessagesFromSheet = async () => {
    if (!accessToken || !spreadsheetId) return;
    setIsLoadingSheet(true);
    try {
      const sheetMsgs = await fetchComMessagesFromSheet(accessToken, spreadsheetId);
      if (sheetMsgs && sheetMsgs.length > 0) {
        setMessages(sheetMsgs);
      }
    } catch (e) {
      console.warn('Could not load COM messages from Google Sheet:', e);
    } finally {
      setIsLoadingSheet(false);
    }
  };

  useEffect(() => {
    loadMessagesFromSheet();
  }, [accessToken, spreadsheetId]);

  const handleSelectChannel = (channelId: number) => {
    pokelarAudio.playClick();
    setSelectedChannelId(channelId);
    setChannelFilter(channelId);
  };

  const handleSendMessage = async () => {
    if (!customMsg.trim()) return;
    pokelarAudio.playSuccessChirp();

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const newMsg: ComMessage = {
      channel: selectedChannel.name,
      sender: 'PokéLar (Tu)',
      message: customMsg.trim(),
      time: timeStr
    };

    // Optimistically update UI and focus conversation on transmitted channel
    setMessages((prev) => [...prev, newMsg]);
    setChannelFilter(selectedChannel.id);
    setCustomMsg('');

    // If Google Sheet is connected, sync to sheet
    if (accessToken && spreadsheetId) {
      setIsSendingSheet(true);
      try {
        await sendComMessageToSheet(accessToken, spreadsheetId, newMsg);
      } catch (err) {
        console.warn('Failed to sync COM message to sheet:', err);
      } finally {
        setIsSendingSheet(false);
      }
    }
  };

  const filteredMessages = messages.filter((m) => {
    if (channelFilter === 'all') return true;
    const target = RADIO_CHANNELS.find((c) => c.id === channelFilter);
    return target ? matchesRadioChannel(m.channel, target) : false;
  });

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
          {accessToken && spreadsheetId && (
            <button
              onClick={() => {
                pokelarAudio.playClick();
                loadMessagesFromSheet();
              }}
              title="Aggiorna messaggi dal foglio Google COM"
              className="p-1 rounded bg-slate-900 text-cyan-400 hover:text-cyan-300 border border-slate-800 hover:border-cyan-500/40 text-[10px] flex items-center gap-1 font-mono transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${isLoadingSheet ? 'animate-spin' : ''}`} />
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
      {accessToken && spreadsheetId ? (
        <div className="p-1.5 px-2 bg-emerald-950/40 rounded-lg border border-emerald-500/30 flex items-center justify-between text-[10px] font-mono text-emerald-300">
          <span className="flex items-center gap-1.5 truncate">
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            Sincronizzato con Foglio Google: <strong>COM</strong>
          </span>
          <span className="text-[9px] text-slate-400 shrink-0">
            {messages.length} msg totali
          </span>
        </div>
      ) : (
        <div className="p-1.5 px-2 bg-slate-900 rounded-lg border border-slate-800 flex items-center justify-between text-[10px] text-slate-400">
          <span>Memoria locale PokéLar (Canali Silph)</span>
          <span className="text-cyan-400 text-[9px] font-mono">Collega Drive per salvare su foglio COM</span>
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
            const count = messages.filter((m) => matchesRadioChannel(m.channel, ch)).length;
            const isSelected = selectedChannelId === ch.id && channelFilter === ch.id;
            const isTransmitOnly = selectedChannelId === ch.id && channelFilter === 'all';

            return (
              <button
                key={ch.id}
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
            {channelFilter === 'all'
              ? `Tutte le frequenze (${filteredMessages.length})`
              : `${selectedChannel.name} (${filteredMessages.length})`}
          </span>
        </span>
        <button
          onClick={() => {
            pokelarAudio.playClick();
            setChannelFilter((prev) => (prev === 'all' ? selectedChannelId : 'all'));
          }}
          className={`px-2 py-0.5 rounded border transition-all shrink-0 cursor-pointer ${
            channelFilter === 'all'
              ? 'bg-blue-600 text-white border-blue-500 font-bold'
              : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
          }`}
        >
          {channelFilter === 'all' ? 'Mostra solo canale attivo' : 'Tutti i canali'}
        </button>
      </div>

      {/* Messages Feed */}
      <div className="space-y-1.5 max-h-[190px] overflow-y-auto pr-1">
        {filteredMessages.length > 0 ? (
          filteredMessages.map((m, idx) => (
            <div
              key={idx}
              className="p-2.5 bg-slate-900/90 rounded-lg border border-slate-800 text-xs space-y-1"
            >
              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span className="text-cyan-400 font-semibold">{m.sender}</span>
                <span className="flex items-center gap-1">
                  <span className="text-blue-300 bg-blue-950 px-1 rounded border border-blue-500/20">{m.channel}</span>
                  <span>·</span>
                  <span>{m.time}</span>
                </span>
              </div>
              <p className="text-slate-200 text-xs leading-relaxed">
                "{m.message}"
              </p>
            </div>
          ))
        ) : (
          <div className="p-3 bg-slate-950 rounded-lg border border-slate-800 text-center text-[11px] text-slate-500">
            Nessuna comunicazione ricevuta su {selectedChannel.name}.
          </div>
        )}
      </div>

      {/* Send Message Input & Dice Action */}
      <div className="space-y-1.5">
        <div className="flex gap-1.5">
          <input
            type="text"
            value={customMsg}
            onChange={(e) => setCustomMsg(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
            placeholder={`Messaggio per ${selectedChannel.name}...`}
            className="flex-1 px-3 py-1.5 text-xs bg-slate-950 rounded-lg border border-slate-800 text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
          />
          <button
            onClick={handleSendMessage}
            disabled={isSendingSheet || !customMsg.trim()}
            className={`px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-bold text-xs rounded-lg flex items-center justify-center gap-1 transition-all ${
              !customMsg.trim() ? 'opacity-50 cursor-not-allowed' : ''
            }`}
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
