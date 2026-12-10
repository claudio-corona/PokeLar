import {DeviceHeaderButton} from '../DeviceHeader';
import type {BoundCampaignClient} from '../../services/campaignSession';
import {PlayerLocationWorkspace} from '../locations/react/PlayerLocationWorkspace';
import { useState } from 'react';
import {
  ArrowLeft,
  KeyRound,
  CheckCircle2,
  Copy,
  File,
  FileText,
  FolderArchive,
  Image as ImageIcon,
  RefreshCw,
  Lock,
  Unlock,
  Dices,
  Monitor,
  ShieldCheck
} from 'lucide-react';
import { pokelarAudio } from '../../utils/audio';
import type { TrainerStatus, PokelarConfig } from '../../types/pokelar';
import {
  acquireRocketDocuments, logDiceRollToCloudDb, scanRocketTerminal
} from '../../services/cloudDbClient';
import { saveModuleRoll } from '../../utils/moduleRollStore';

interface RocketTouchScreenProps {
  campaignClient?:BoundCampaignClient;
  onBack: () => void;
  onOpenArchive?: () => void;
  trainerStatus?: TrainerStatus | null;
  pokelarConfig?: PokelarConfig;
}

interface DoorBypassResult {
  doorName: string;
  isIshmaelBypass: boolean;
  diceCount: number;
  results: number[];
  successes: number;
  unlocked: boolean;
  headline: string;
  detail: string;
  timestamp: string;
}

function isProfessorIshmaelDoor(rawDoorName: string): boolean {
  const norm = rawDoorName
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return norm.includes('ishmael') || norm.includes('ismael');
}

function computeDefaultBypassDice(
  trainerStatus?: TrainerStatus | null,
  pokelarConfig?: PokelarConfig
): number {
  const modBonus = Math.max(0, (pokelarConfig?.blackModuleLevel || 1) - 1);
  if (!trainerStatus) return Math.min(10, 4 + modBonus);
  const dex = trainerStatus.stats?.dexterity || 2;
  const clever = trainerStatus.socialStats?.clever || 2;
  const stealth = trainerStatus.skills?.stealth || 0;
  const pool = Math.max(dex, clever) + stealth + 1 + modBonus;
  return Math.max(2, Math.min(12, pool));
}

export function RocketTouchScreen({
  campaignClient,onBack,
  onOpenArchive,
  trainerStatus,
  pokelarConfig
}: RocketTouchScreenProps) {
  const [activeMode, setActiveMode] = useState<'pc' | 'doors'>('pc');

  const [scan, setScan] = useState<Awaited<ReturnType<typeof scanRocketTerminal>>>();
  const [message, setMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const loadTerminal = async () => {
    setIsLoading(true);
    setMessage('');
    setScan(undefined);
    try {
      setScan(await scanRocketTerminal());
    } catch (error) { setMessage(String(error)); }
    finally { setIsLoading(false); }
  };
  const copyFiles = async (ids: number[]) => {
    if (!scan?.folder || !ids.length || isLoading) return;
    setIsLoading(true);
    setMessage('');
    try {
      const result = await acquireRocketDocuments(scan.folder, ids);
      setScan({ ...scan, documents: scan.documents.map((doc) => result.documentIds.includes(doc.id) ? { ...doc, available: true } : doc) });
      setMessage(ids.length === 1 ? 'Documento acquisito. Lo trovi in ARCHIVE.' : `${ids.length} documenti acquisiti. Li trovi in ARCHIVE.`);
    } catch (error) { setMessage(String(error)); }
    finally { setIsLoading(false); }
  };
  const unclaimed = scan?.documents.filter((doc) => !doc.available) ?? [];

  // --- TAB 2: DOOR OVERRIDE STATE ---
  const [doorNameInput, setDoorNameInput] = useState<string>('');
  const [diceCount, setDiceCount] = useState<number>(() =>
    computeDefaultBypassDice(trainerStatus, pokelarConfig)
  );
  const [isUnlockingDoor, setIsUnlockingDoor] = useState<boolean>(false);
  const [doorResult, setDoorResult] = useState<DoorBypassResult | null>(null);

  // --- DOOR OVERRIDE LOGIC ---
  const effectiveDoorLabel = doorNameInput.trim() || 'Porta ad Accesso Riservato';
  const isIshmaelTarget = isProfessorIshmaelDoor(doorNameInput);

  const handleExecuteDoorOverride = async () => {
    if (isUnlockingDoor) return;

    const targetLabel = doorNameInput.trim() || 'Porta Riservata';
    const ishmaelMatch = isProfessorIshmaelDoor(targetLabel);
    const now = new Date();
    const timeShort = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

    // SPECIAL RULE: Porta del Professor Ishmael -> Immediate access WITHOUT rolling dice
    if (ishmaelMatch) {
      pokelarAudio.playSuccessChirp(true);
      const bypassOutcome: DoorBypassResult = {
        doorName: targetLabel,
        isIshmaelBypass: true,
        diceCount: 0,
        results: [],
        successes: 0,
        unlocked: true,
        headline: 'ACCESSO DIRETTO GARANTITO · NESSUN TIRO DADI',
        detail:
          'Firma crittografica del Professor Ishmael riconosciuta dal Modulo Nero. I blocchi magnetici si disattivano istantaneamente senza richiedere alcun tiro di dadi.',
        timestamp: timeShort
      };
      setDoorResult(bypassOutcome);

      {
        void logDiceRollToCloudDb({
          moduleId: 'ROCKET',
          actionName: `Modulo Rocket · ${targetLabel}`,
          diceCount: 0,
          results: [],
          successes: 1,
          outcome: 'Accesso Diretto Porta Prof. Ishmael (Senza Tiro Dadi)'
        }).catch(() => {});
      }
      return;
    }

    // Standard restricted door -> Roll D6
    setIsUnlockingDoor(true);
    pokelarAudio.playDiceRoll();

    setTimeout(async () => {
      const results: number[] = [];
      let successes = 0;
      for (let i = 0; i < diceCount; i++) {
        const val = Math.floor(Math.random() * 6) + 1;
        results.push(val);
        if (val >= 4) successes++;
      }

      saveModuleRoll('ROCKET', diceCount, results, successes, timeShort);

      let unlocked = false;
      let headline = '';
      let detail = '';

      if (successes === 0) {
        unlocked = false;
        headline = 'ACCESSO NEGATO · SERRATURA BLOCCATA';
        detail =
          'Il lettore elettronico respinge la frequenza di forzatura. La porta resta chiusa; possibile anomalia registrata sul nodo locale.';
      } else if (successes === 1) {
        unlocked = true;
        headline = 'APERTURA FORZATA PARZIALE (CON TRACCIA)';
        detail =
          'Sblocco temporaneo dei pistoni riuscito: puoi oltrepassare la porta ora, ma il passaggio lascia un evento diagnostico nel registro sicurezza.';
      } else if (successes === 2) {
        unlocked = true;
        headline = 'PORTA SBLOCCATA · BYPASS SILENZIOSO';
        detail =
          'Codici d’accesso emulati correttamente dal Modulo Rocket. La porta si apre senza far scattare allarmi.';
      } else {
        unlocked = true;
        headline = 'OVERRIDE FANTASMA TOTALE';
        detail =
          'Accesso immediato ottenuto, sensori perimetrali messi in loop e log di transito oscurati completamente.';
      }

      setDoorResult({
        doorName: targetLabel,
        isIshmaelBypass: false,
        diceCount,
        results,
        successes,
        unlocked,
        headline,
        detail,
        timestamp: timeShort
      });
      setIsUnlockingDoor(false);

      if (unlocked) {
        pokelarAudio.playSuccessChirp(successes >= 3);
      } else {
        pokelarAudio.playFailBeep();
      }

    }, 550);
  };

  const DOOR_PRESETS = [
    'Porta del Professor Ishmael',
    'Laboratorio Riservato',
    'Archivio Blindato',
    'Porta Sicurezza'
  ];

  return (
    <div className="space-y-3">
      {/* Top Clandestine Header */}
      <div className="flex items-center justify-between border-b border-red-900/50 pb-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-red-950/90 border border-red-500/60 flex items-center justify-center shrink-0 shadow-[0_0_12px_rgba(239,68,68,0.25)]">
            <span className="font-display font-black text-sm text-red-500 leading-none select-none">
              R
            </span>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-100 uppercase tracking-wider">
                Modulo Rocket
              </span>
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-red-950 text-red-300 border border-red-500/40 font-semibold">
                UNITÀ NERA
              </span>
            </div>
            <div className="text-[10px] text-slate-400 font-mono truncate">
              Infiltrazione Terminali PC & Override Varchi
            </div>
          </div>
        </div>

        <DeviceHeaderButton kind="back"
          onClick={() => {
            pokelarAudio.playClick();
            onBack();
          }}
          className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 text-[11px] flex items-center gap-1 font-mono transition-colors cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Indietro</span>
        </DeviceHeaderButton>
      </div>

      {/* Operational Mode Selector */}
      <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-900/95 border border-slate-800">
        <button
          onClick={() => {
            pokelarAudio.playClick();
            setActiveMode('pc');
          }}
          className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            activeMode === 'pc'
              ? 'bg-red-950/90 text-red-200 border border-red-500/50 shadow-[0_0_12px_rgba(239,68,68,0.2)]'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <Monitor className="w-4 h-4 text-red-400 shrink-0" />
          <span>Terminale PC</span>
        </button>

        <button
          onClick={() => {
            pokelarAudio.playClick();
            setActiveMode('doors');
          }}
          className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
            activeMode === 'doors'
              ? 'bg-red-950/90 text-red-200 border border-red-500/50 shadow-[0_0_12px_rgba(239,68,68,0.2)]'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
          }`}
        >
          <KeyRound className="w-4 h-4 text-red-400 shrink-0" />
          <span>Override Porte</span>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* Terminale PC */}
      {activeMode === 'pc' && <section className="space-y-2">
        <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/95 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-mono text-[10px] uppercase text-slate-400">Collegamento terminale PC</div>
              <div className="break-words text-xs font-semibold text-slate-100">
                {scan?.folder ? <span className="font-mono text-red-300">{scan.folder}</span> : 'Nessun computer connesso'}
              </div>
            </div>
            <button type="button" disabled={isLoading} onClick={() => { pokelarAudio.playClick(); void loadTerminal(); }}
              className="flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-red-500/30 bg-slate-950 px-2.5 py-1 font-mono text-[10px] text-red-300 transition-colors hover:bg-slate-800 disabled:opacity-50">
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} /> Scansiona PC
            </button>
          </div>
          {scan?.folder && <div className="flex items-center gap-1.5 border-t border-slate-800/90 pt-2 font-mono text-[10px] font-semibold text-emerald-400">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" /> TERMINALE PC CONNESSO
          </div>}
        </div>
        {message && <p role="status" className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">{message}</p>}
        {!scan?.folder && <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/70 p-5 text-center">
          <Monitor className="mx-auto h-8 w-8 text-slate-500" />
          <p className="text-xs font-semibold text-slate-200">{scan ? 'Il Master deve selezionare un PC.' : 'Scansiona il terminale per leggere la sua memoria.'}</p>
        </div>}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          {scan?.folder && <span className="font-mono text-[11px] text-slate-300">Memoria <strong className="text-red-300">{scan.folder}</strong> · <strong>{scan.documents.length}</strong> file rilevati</span>}
          <div className="ml-auto flex flex-wrap justify-end gap-1.5">
            {onOpenArchive && <button type="button" onClick={onOpenArchive}
              className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 font-mono text-[10px] text-slate-300 hover:text-slate-100">
              <FolderArchive className="h-3.5 w-3.5 text-amber-400" /> Apri ARCHIVE
            </button>}
            {unclaimed.length > 1 && <button type="button" disabled={isLoading} onClick={() => void copyFiles(unclaimed.map((doc) => doc.id))}
              className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-950/90 px-2.5 py-1 font-mono text-[10px] font-semibold text-red-200 hover:bg-red-900 disabled:opacity-50">
              <Copy className="h-3 w-3 text-red-400" /> Acquisisci tutti ({unclaimed.length})
            </button>}
          </div>
        </div>
        {scan?.folder && !scan.documents.length && <p className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 text-center font-mono text-xs text-slate-400">Il terminale è vuoto.</p>}
        {scan?.documents.map((doc) => <article key={doc.id} className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/95 p-3 transition-colors hover:border-red-500/40">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex min-w-0 items-start gap-2.5">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-950">
                {doc.category === 'pdf' ? <FileText className="h-4 w-4 text-rose-400" /> : doc.category === 'image'
                  ? <ImageIcon className="h-4 w-4 text-cyan-400" /> : <File className="h-4 w-4 text-slate-300" />}
              </div>
              <div className="min-w-0">
                <h3 className="break-words text-xs font-semibold text-slate-100">{doc.title}</h3>
                <p className="mt-0.5 font-mono text-[10px] uppercase text-slate-400">{doc.category}</p>
              </div>
            </div>
            {doc.available && <span className="flex shrink-0 items-center gap-1 rounded border border-emerald-500/40 bg-emerald-950 px-1.5 py-0.5 font-mono text-[9px] text-emerald-300">
              <CheckCircle2 className="h-2.5 w-2.5" /> IN ARCHIVE
            </span>}
          </div>
          {!doc.available && <div className="flex justify-end border-t border-slate-800/70 pt-1.5">
            <button type="button" disabled={isLoading} onClick={() => void copyFiles([doc.id])}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-950/90 px-2.5 py-1 font-mono text-[11px] font-semibold text-red-200 hover:bg-red-900 disabled:opacity-50">
              <Copy className="h-3.5 w-3.5 text-red-400" /> Acquisisci
            </button>
          </div>}
        </article>)}
      </section>}

      {/* ===================================================================== */}
      {/* TAB 2: OVERRIDE PORTE & ACCESSO ISHMAEL SENZA DADI                    */}
      {/* ===================================================================== */}
      {activeMode === 'doors' && (
        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-slate-900/95 border border-slate-800 space-y-3">
            <div className="space-y-1">
              <label className="block text-[11px] font-mono text-slate-300 uppercase">
                Identificativo Porta / Varco Bloccato
              </label>
              <input
                type="text"
                value={doorNameInput}
                onChange={(e) => setDoorNameInput(e.target.value)}
                placeholder="Es. Laboratorio Settore 3, Porta del Professor Ishmael..."
                className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 focus:border-red-500 focus:outline-none text-xs text-slate-100 placeholder:text-slate-500 font-mono"
              />
            </div>

            {/* Quick Door Presets */}
            <div className="space-y-1">
              <div className="text-[10px] font-mono text-slate-400">Selezione rapida varco:</div>
              <div className="flex flex-wrap gap-1.5">
                {DOOR_PRESETS.map((preset) => {
                  const selected = doorNameInput.trim().toLowerCase() === preset.toLowerCase();
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        pokelarAudio.playClick();
                        setDoorNameInput(preset);
                      }}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[10px] font-mono border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-red-950 text-red-200 border-red-500/60 font-semibold'
                          : 'bg-slate-950 hover:bg-slate-800 text-slate-300 border-slate-800'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Conditional Panel: Professor Ishmael Direct Override vs D6 Roll */}
            {isIshmaelTarget ? (
              <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/50 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Credenziale Professor Ishmael Riconosciuta</span>
                </div>
                <p className="text-[11px] text-emerald-100/90 leading-relaxed">
                  Il Modulo Nero contiene il protocollo diretto per la porta del{' '}
                  <span className="font-semibold">Professor Ishmael</span>: puoi sbloccare l'accesso immediatamente{' '}
                  <span className="underline font-semibold">senza tirare dadi</span>.
                </p>
              </div>
            ) : (
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold text-slate-200">
                    Pool Dadi Forzatura (D6)
                  </div>
                  <div className="text-[10px] font-mono text-slate-400">
                    Regola: 4, 5, 6 = Successo
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      pokelarAudio.playClick();
                      setDiceCount((c) => Math.max(1, c - 1));
                    }}
                    className="w-9 h-9 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 font-mono font-bold text-sm cursor-pointer"
                  >
                    −
                  </button>
                  <span className="min-w-[44px] text-center font-mono font-bold text-sm text-red-300 tabular-nums">
                    {diceCount}d6
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      pokelarAudio.playClick();
                      setDiceCount((c) => Math.min(15, c + 1));
                    }}
                    className="w-9 h-9 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 font-mono font-bold text-sm cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            {/* Primary Unlock Action Button */}
            <button
              type="button"
              onClick={handleExecuteDoorOverride}
              disabled={isUnlockingDoor}
              className={`min-h-[46px] w-full px-4 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60 ${
                isIshmaelTarget
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-slate-950 shadow-[0_0_20px_rgba(16,185,129,0.3)]'
                  : 'bg-red-600 hover:bg-red-500 text-white shadow-[0_0_20px_rgba(239,68,68,0.25)]'
              }`}
            >
              {isIshmaelTarget ? (
                <>
                  <Unlock className="w-4 h-4" />
                  <span>Accedi alla Porta di Ishmael (Senza Tirare Dadi)</span>
                </>
              ) : (
                <>
                  <Dices className="w-4 h-4" />
                  <span>
                    {isUnlockingDoor
                      ? 'Decodifica Serratura in corso...'
                      : `Forza ${effectiveDoorLabel} (${diceCount}d6)`}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Door Bypass Outcome Card */}
          {doorResult && (
            <div
              className={`p-3.5 rounded-xl border space-y-2.5 ${
                doorResult.unlocked
                  ? 'bg-emerald-950/50 border-emerald-500/50'
                  : 'bg-rose-950/60 border-rose-500/50'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  {doorResult.unlocked ? (
                    <Unlock className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Lock className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                  <div>
                    <div
                      className={`text-xs font-bold ${
                        doorResult.unlocked ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {doorResult.headline}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">
                      Varco: {doorResult.doorName} · Ore {doorResult.timestamp}
                    </div>
                  </div>
                </div>

                <span
                  className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border shrink-0 ${
                    doorResult.isIshmaelBypass
                      ? 'bg-emerald-900/90 text-emerald-200 border-emerald-400/50'
                      : doorResult.unlocked
                      ? 'bg-emerald-950 text-emerald-300 border-emerald-500/40'
                      : 'bg-rose-950 text-rose-300 border-rose-500/40'
                  }`}
                >
                  {doorResult.isIshmaelBypass
                    ? '0 DADI · CHIAVE DIRETTA'
                    : `${doorResult.successes} ${
                        doorResult.successes === 1 ? 'SUCCESSO' : 'SUCCESSI'
                      }`}
                </span>
              </div>

              {!doorResult.isIshmaelBypass && doorResult.results.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {doorResult.results.map((val, idx) => (
                    <span
                      key={idx}
                      className={`w-7 h-7 rounded-md font-mono font-bold text-xs flex items-center justify-center border tabular-nums ${
                        val >= 4
                          ? 'bg-emerald-900/80 text-emerald-200 border-emerald-400/60'
                          : 'bg-slate-900 text-slate-400 border-slate-700'
                      }`}
                    >
                      {val}
                    </span>
                  ))}
                </div>
              )}

              <p className="text-[11px] text-slate-200 leading-relaxed">{doorResult.detail}</p>
            </div>
          )}
        </div>
      )}

      {campaignClient&&<PlayerLocationWorkspace client={campaignClient} module="NERO"/>}
    </div>
  );
}
