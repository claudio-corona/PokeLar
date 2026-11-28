import { useState, useEffect } from 'react';
import { 
  Heart, 
  Sparkles, 
  ArrowLeft, 
  RotateCw, 
  User, 
  Zap, 
  Award, 
  FileSpreadsheet,
  BrainCircuit,
  Camera,
  X,
  Copy,
  Check,
  Search,
  Swords,
  Compass,
  Users,
  BookOpen,
  Lock,
  ShieldAlert
} from 'lucide-react';
import { pokelarAudio } from '../../utils/audio';
import { TrainerStatus, updateTrainerHpWillOnSheet, TrainerSkillEntry } from '../../services/googleDrivePokemon';

interface StatusTouchScreenProps {
  onBack: () => void;
  trainerStatus?: TrainerStatus | null;
  accessToken?: string | null;
  spreadsheetId?: string | null;
  spreadsheetTitle?: string;
  onRefresh?: () => Promise<void> | void;
  onLaunchCustomDice?: (actionName: string, diceCount: number, moduleId?: string) => void;
  onOpenDriveSync?: () => void;
}

const PRESET_AVATARS = [
  { name: 'Red', url: 'https://play.pokemonshowdown.com/sprites/trainers/red.png' },
  { name: 'Leaf', url: 'https://play.pokemonshowdown.com/sprites/trainers/leaf.png' },
  { name: 'Ethan', url: 'https://play.pokemonshowdown.com/sprites/trainers/ethan.png' },
  { name: 'Lyra', url: 'https://play.pokemonshowdown.com/sprites/trainers/lyra.png' },
  { name: 'Lucas', url: 'https://play.pokemonshowdown.com/sprites/trainers/lucas.png' },
  { name: 'Dawn', url: 'https://play.pokemonshowdown.com/sprites/trainers/dawn.png' },
  { name: 'Hilbert', url: 'https://play.pokemonshowdown.com/sprites/trainers/hilbert.png' },
  { name: 'Hilda', url: 'https://play.pokemonshowdown.com/sprites/trainers/hilda.png' },
  { name: 'Serena', url: 'https://play.pokemonshowdown.com/sprites/trainers/serena.png' },
  { name: 'Calem', url: 'https://play.pokemonshowdown.com/sprites/trainers/calem.png' },
  { name: 'Scienziato Silph', url: 'https://play.pokemonshowdown.com/sprites/trainers/scientist.png' },
  { name: 'Asso', url: 'https://play.pokemonshowdown.com/sprites/trainers/acetrainer.png' }
];

export function StatusTouchScreen({
  onBack,
  trainerStatus,
  accessToken,
  spreadsheetId,
  spreadsheetTitle,
  onRefresh,
  onLaunchCustomDice,
  onOpenDriveSync
}: StatusTouchScreenProps) {
  // Local state for optimistic editing of HP and WILL
  const [hp, setHp] = useState<number>(trainerStatus?.hpCurrent ?? 0);
  const [hpMax, setHpMax] = useState<number>(trainerStatus?.hpMax ?? 0);
  const [will, setWill] = useState<number>(trainerStatus?.willCurrent ?? 0);
  const [willMax, setWillMax] = useState<number>(trainerStatus?.willMax ?? 0);

  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Avatar management (from sheet or local custom override)
  const [customAvatar, setCustomAvatar] = useState<string>(() => {
    return localStorage.getItem('pokelar_custom_trainer_avatar') || '';
  });
  const [avatarModalOpen, setAvatarModalOpen] = useState<boolean>(false);
  const [inputAvatarUrl, setInputAvatarUrl] = useState<string>('');
  const [showInspectorModal, setShowInspectorModal] = useState<boolean>(false);
  const [copiedReport, setCopiedReport] = useState<boolean>(false);

  // Sync state if props update from outside
  useEffect(() => {
    if (trainerStatus) {
      if (trainerStatus.hpCurrent !== undefined) setHp(trainerStatus.hpCurrent);
      if (trainerStatus.hpMax !== undefined) setHpMax(trainerStatus.hpMax);
      if (trainerStatus.willCurrent !== undefined) setWill(trainerStatus.willCurrent);
      if (trainerStatus.willMax !== undefined) setWillMax(trainerStatus.willMax);
    }
  }, [trainerStatus]);

  // Handler for modifying HP and syncing to Google Sheets
  const handleModifyHp = async (delta: number) => {
    pokelarAudio.playClick();
    const newHp = Math.max(0, Math.min(hpMax, hp + delta));
    setHp(newHp);

    const targetCell = trainerStatus?.hpCell || 'B33';

    if (accessToken && spreadsheetId) {
      setIsSyncing(true);
      setSyncError(null);
      try {
        const res = await updateTrainerHpWillOnSheet(accessToken, spreadsheetId, targetCell, newHp);
        if (res.success) {
          pokelarAudio.playSuccess();
          setSyncFeedback(`Punti Salute (HP) aggiornati: ${newHp}/${hpMax}`);
          setTimeout(() => setSyncFeedback(null), 3000);
        } else {
          setSyncError(res.message);
        }
      } catch (err: any) {
        setSyncError(err.message || 'Errore salvataggio HP');
      } finally {
        setIsSyncing(false);
      }
    }
  };

  // Handler for modifying WILL and syncing to Google Sheets
  const handleModifyWill = async (delta: number) => {
    pokelarAudio.playClick();
    const newWill = Math.max(0, Math.min(willMax, will + delta));
    setWill(newWill);

    const targetCell = trainerStatus?.willCell || 'H33';

    if (accessToken && spreadsheetId) {
      setIsSyncing(true);
      setSyncError(null);
      try {
        const res = await updateTrainerHpWillOnSheet(accessToken, spreadsheetId, targetCell, newWill);
        if (res.success) {
          pokelarAudio.playSuccess();
          setSyncFeedback(`Volontà (WILL) aggiornata: ${newWill}/${willMax}`);
          setTimeout(() => setSyncFeedback(null), 3000);
        } else {
          setSyncError(res.message);
        }
      } catch (err: any) {
        setSyncError(err.message || 'Errore salvataggio WILL');
      } finally {
        setIsSyncing(false);
      }
    }
  };

  const handleSaveAvatar = (url: string) => {
    setCustomAvatar(url);
    localStorage.setItem('pokelar_custom_trainer_avatar', url);
    setAvatarModalOpen(false);
    pokelarAudio.playSuccess();
  };

  const handleResetAvatar = () => {
    setCustomAvatar('');
    localStorage.removeItem('pokelar_custom_trainer_avatar');
    setAvatarModalOpen(false);
    pokelarAudio.playClick();
  };

  const name = trainerStatus?.name || '--';
  const age = trainerStatus?.age !== undefined ? trainerStatus.age : '--';
  const rank = trainerStatus?.rank || '--';
  const nature = trainerStatus?.nature || trainerStatus?.concept || '--';

  const stats = trainerStatus?.stats || {
    strength: 0,
    dexterity: 0,
    vitality: 0,
    special: 0,
    insight: 0,
    accuracy: 0
  };

  const socialStats = trainerStatus?.socialStats || {
    tough: 0,
    cool: 0,
    beauty: 0,
    cute: 0,
    clever: 0
  };

  const rawSkills = trainerStatus?.skills || ({} as any);

  const activeAvatar = trainerStatus?.imageUrl || customAvatar;
  const hpPercent = hpMax > 0 ? Math.round((hp / hpMax) * 100) : 100;
  const willPercent = willMax > 0 ? Math.round((will / willMax) * 100) : 100;

  // 5 Categories Template: FIGHT (4), SURVIVE (4), SOCIAL (4), KNOW (4), EXTRA
  const skillList: TrainerSkillEntry[] = (trainerStatus?.skillList && trainerStatus.skillList.length > 0)
    ? trainerStatus.skillList
    : [
        // 1. FIGHT (4)
        { name: 'Rissa (Brawl)', key: 'brawl', value: rawSkills.brawl ?? 0, category: 'FIGHT', baseAttrName: 'STR', baseAttrVal: stats.strength },
        { name: 'Scontro (Clash)', key: 'clash', value: rawSkills.clash ?? 0, category: 'FIGHT', baseAttrName: 'STR', baseAttrVal: stats.strength },
        { name: 'Schivata (Evasion)', key: 'evasion', value: rawSkills.evasion ?? 0, category: 'FIGHT', baseAttrName: 'DEX', baseAttrVal: stats.dexterity },
        { name: 'Atletica (Athletic)', key: 'athletic', value: rawSkills.athletic ?? 0, category: 'FIGHT', baseAttrName: 'STR/DEX', baseAttrVal: Math.max(stats.strength, stats.dexterity) },
        // 2. SURVIVE (4)
        { name: 'Allerta (Alert)', key: 'alert', value: rawSkills.alert ?? 0, category: 'SURVIVE', baseAttrName: 'INS', baseAttrVal: stats.insight },
        { name: 'Furtività (Stealth)', key: 'stealth', value: rawSkills.stealth ?? 0, category: 'SURVIVE', baseAttrName: 'DEX', baseAttrVal: stats.dexterity },
        { name: 'Natura (Nature)', key: 'nature', value: rawSkills.nature ?? 0, category: 'SURVIVE', baseAttrName: 'INS', baseAttrVal: stats.insight },
        { name: 'Sopravvivenza (Survival)', key: 'survival', value: 0, category: 'SURVIVE', baseAttrName: 'INS', baseAttrVal: stats.insight },
        // 3. SOCIAL (4)
        { name: 'Fascino (Charm)', key: 'charm', value: rawSkills.charm ?? 0, category: 'SOCIAL', baseAttrName: 'CUT', baseAttrVal: socialStats.cute },
        { name: 'Etichetta (Etiquette)', key: 'etiquette', value: rawSkills.etiquette ?? 0, category: 'SOCIAL', baseAttrName: 'INS', baseAttrVal: stats.insight },
        { name: 'Intimidire (Intimidate)', key: 'intimidate', value: rawSkills.intimidate ?? 0, category: 'SOCIAL', baseAttrName: 'STR/TOU', baseAttrVal: Math.max(stats.strength, socialStats.tough) },
        { name: 'Esibirsi (Perform)', key: 'perform', value: rawSkills.perform ?? 0, category: 'SOCIAL', baseAttrName: 'BEA', baseAttrVal: socialStats.beauty },
        // 4. KNOW (4)
        { name: 'Tattica (Tactics)', key: 'tactics', value: 0, category: 'KNOW', baseAttrName: 'INS', baseAttrVal: stats.insight },
        { name: 'Scienza (Science)', key: 'science', value: 0, category: 'KNOW', baseAttrName: 'INS', baseAttrVal: stats.insight },
        { name: 'Medicina (Medicine)', key: 'medicine', value: 0, category: 'KNOW', baseAttrName: 'INS', baseAttrVal: stats.insight },
        { name: 'Conoscenza Pokémon (Lore)', key: 'lore', value: 0, category: 'KNOW', baseAttrName: 'INS', baseAttrVal: stats.insight },
        // 5. EXTRA
        { name: 'Meccanica & Craft', key: 'craft', value: 0, category: 'EXTRA', baseAttrName: 'INS', baseAttrVal: stats.insight }
      ];

  const fightSkills = skillList.filter((s) => s.category === 'FIGHT');
  const surviveSkills = skillList.filter((s) => s.category === 'SURVIVE');
  const socialSkills = skillList.filter((s) => s.category === 'SOCIAL');
  const knowSkills = skillList.filter((s) => s.category === 'KNOW');
  const extraSkills = skillList.filter((s) => s.category === 'EXTRA');

  // Copy clean text report to clipboard for chat or player notes
  const handleCopyDiagnosticReport = () => {
    pokelarAudio.playClick();
    const lines = [
      `=== SCHEDA ALLENATORE POKÉLAR · TRNR ===`,
      `Nome: ${name} (Età: ${age}, Grado: ${rank}, Natura: ${nature})`,
      `Foglio Collegato: ${spreadsheetTitle || 'Locale'}`,
      `Data/Ora: ${new Date().toLocaleString()}`,
      ``,
      `--- PARAMETRI VITALI ---`,
      `HP: ${hp} / ${hpMax}`,
      `WILL: ${will} / ${willMax}`,
      ``,
      `--- ATTRIBUTI BASE ---`,
      `STR (Forza): ${stats.strength}`,
      `DEX (Destrezza): ${stats.dexterity}`,
      `VIT (Vitalità): ${stats.vitality}`,
      `INS (Intuizione): ${stats.insight}`,
      ``,
      `--- ATTRIBUTI SOCIALI ---`,
      `TOU (Tosto): ${socialStats.tough}`,
      `COO (Freddo): ${socialStats.cool}`,
      `BEA (Bellezza): ${socialStats.beauty}`,
      `CUT (Grazia): ${socialStats.cute}`,
      `CLE (Astuzia): ${socialStats.clever}`,
      ``,
      `--- 5 CATEGORIE DI ABILITÀ (${skillList.length} totali) ---`,
      ...skillList.map((s) => `  - [${s.category}] ${s.name}: ${s.value} (Base: ${s.baseAttrName} ${s.baseAttrVal} -> Pool ${s.baseAttrVal + s.value}d6)`),
      `========================================`
    ];

    navigator.clipboard.writeText(lines.join('\n'));
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 3000);
  };

  return (
    <div className="space-y-4 font-sans text-slate-100">
      {/* Top Header with Navigation, Sync & Diagnostic */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-full bg-cyan-600/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
            <User className="w-3.5 h-3.5" />
          </div>
          <div>
            <span className="text-xs font-bold text-slate-100 uppercase tracking-wider font-display">STATUS ALLENATORE</span>
            <span className="text-[10px] text-cyan-400 font-mono ml-2">TRNR</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Riepilogo Button */}
          <button
            onClick={() => {
              pokelarAudio.playClick();
              setShowInspectorModal(true);
            }}
            className="p-1 rounded bg-slate-900 text-cyan-300 hover:text-cyan-200 border border-slate-800 hover:border-cyan-500/40 text-[10px] flex items-center gap-1 font-mono transition-colors cursor-pointer"
            title="Visualizza riepilogo parametri TRNR"
          >
            <Search className="w-3 h-3 text-cyan-400" />
            <span className="hidden sm:inline">Riepilogo</span>
          </button>

          {onRefresh && (
            <button
              onClick={async () => {
                pokelarAudio.playClick();
                setIsSyncing(true);
                try {
                  await onRefresh();
                  pokelarAudio.playSuccess();
                  setSyncFeedback('Scheda TRNR sincronizzata');
                  setTimeout(() => setSyncFeedback(null), 3000);
                } catch (e: any) {
                  setSyncError(e.message || 'Errore aggiornamento');
                } finally {
                  setIsSyncing(false);
                }
              }}
              disabled={isSyncing}
              className="p-1 rounded bg-slate-900 text-cyan-400 hover:text-cyan-300 border border-slate-800 hover:border-cyan-500/40 text-[10px] flex items-center gap-1 font-mono transition-colors disabled:opacity-50 cursor-pointer"
              title="Ricarica dal foglio Google"
            >
              <RotateCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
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

      {/* Sync Status Notifications */}
      {syncFeedback && (
        <div className="p-2.5 rounded-lg bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-xs font-mono flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            <span>{syncFeedback}</span>
          </div>
          <span className="text-[10px] text-emerald-400/80">Salvataggio automatico</span>
        </div>
      )}

      {syncError && (
        <div className="p-2.5 rounded-lg bg-rose-950/80 border border-rose-500/40 text-rose-300 text-xs font-mono flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-rose-500" />
          <span>{syncError}</span>
        </div>
      )}

      {!accessToken ? (
        <div className="p-4 sm:p-5 bg-slate-900/95 rounded-xl border border-cyan-500/40 text-left space-y-3.5 shadow-lg">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-slate-100 flex items-center gap-1.5 uppercase font-display">
                <span>AVVISO DI SISTEMA: AUTENTICAZIONE GOOGLE RICHIESTA</span>
              </h3>
              <p className="text-[11px] text-cyan-300 font-mono mt-0.5">
                Nessun parametro allenatore visualizzabile senza accesso Google
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            Per visualizzare i parametri vitali (HP, WILL), le statistiche primarie, sociali e le abilità della scheda Allenatore, effettua l'accesso con il tuo account Google e collega il foglio Google Drive con la tua scheda RPG (foglio TRNR).
          </p>

          <div className="p-3 bg-slate-950/80 rounded-lg border border-slate-800 space-y-1.5 text-[11px] font-mono text-slate-400">
            <div className="text-cyan-400 font-bold uppercase text-[10px] tracking-wider">
              Sincronizzazione Dati Allenatore (Foglio TRNR):
            </div>
            <div className="flex items-center gap-2 text-slate-300">
              <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>Lettura e salvataggio automatico celle TRNR (HP, WILL, Attributi, Sociali, Skill)</span>
            </div>
          </div>

          {onOpenDriveSync && (
            <div className="pt-1">
              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  onOpenDriveSync();
                }}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-bold text-xs flex items-center gap-2 transition-all shadow-md active:scale-95 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Collega Foglio Google Drive</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
        {/* TRAINER BIO & PLAYER PORTRAIT CARD */}
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800/90 relative overflow-hidden shadow-lg">
        {/* Holographic background glow */}
        <div className="absolute top-0 right-0 w-64 h-32 bg-cyan-500/5 rounded-full blur-2xl pointer-events-none" />

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {/* Player Portrait Container */}
            <div className="relative group shrink-0">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-slate-900 border-2 border-cyan-500/40 overflow-hidden relative flex items-center justify-center shadow-[0_0_15px_rgba(6,182,212,0.15)]">
                {activeAvatar ? (
                  <img
                    src={activeAvatar}
                    alt={name}
                    className="w-full h-full object-cover object-center image-render-pixel"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-cyan-300/80 bg-gradient-to-b from-cyan-950/50 to-slate-900">
                    <User className="w-8 h-8 opacity-70" />
                    <span className="text-[9px] font-mono mt-0.5 text-cyan-400/80">RITRATTO</span>
                  </div>
                )}

                {/* Scanlines overlay effect */}
                <div className="absolute inset-0 bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%)] bg-[length:100%_4px] pointer-events-none opacity-40" />

                {/* Hover overlay to change avatar */}
                <button
                  onClick={() => {
                    pokelarAudio.playClick();
                    setAvatarModalOpen(true);
                  }}
                  className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-cyan-300 text-[9px] font-mono transition-opacity cursor-pointer backdrop-blur-[1px]"
                  title="Cambia o configura immagine allenatore"
                >
                  <Camera className="w-4 h-4 mb-0.5" />
                  <span>Foto</span>
                </button>
              </div>

              {/* Edit button */}
              <button
                onClick={() => setAvatarModalOpen(true)}
                className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-cyan-950 border border-cyan-400 flex items-center justify-center text-cyan-300 text-[10px] cursor-pointer hover:bg-cyan-900"
                title="Configura ritratto allenatore"
              >
                ✎
              </button>
            </div>

            {/* Trainer Information */}
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-extrabold text-slate-100 font-display tracking-wide">
                  {name}
                </h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-950/80 text-amber-300 border border-amber-500/40 font-semibold">
                  {rank}
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-950/80 text-cyan-300 border border-cyan-500/30">
                  {nature}
                </span>
              </div>

              <div className="text-xs text-slate-400 font-mono flex items-center gap-2 flex-wrap">
                <span>Età: <strong className="text-slate-200">{age}</strong></span>
                <span>·</span>
                <span>Natura: <strong className="text-cyan-300">{nature}</strong></span>
                <span>·</span>
                <span>Grado: <strong className="text-amber-300">{rank}</strong></span>
              </div>

              <div className="text-[10px] text-cyan-400/90 font-mono flex items-center gap-2 pt-0.5 font-semibold">
                <span>TERMINALE SILPH CO. · REGISTRO ALLENATORE ATTIVO</span>
              </div>
            </div>
          </div>

          {spreadsheetTitle && (
            <div className="text-[10px] font-mono text-slate-400 bg-slate-900/90 px-3 py-1.5 rounded-lg border border-slate-800 shrink-0 flex items-center gap-2 self-start sm:self-auto">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <div className="flex flex-col">
                <span className="text-[9px] text-slate-400 uppercase font-semibold">FOGLIO COLLEGATO</span>
                <span className="truncate max-w-[180px] text-slate-200 font-medium">{spreadsheetTitle}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* INTERACTIVE HP & WILL SECTION */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {/* HP Card */}
        <div className="p-3.5 rounded-xl bg-slate-950 border border-rose-500/30 space-y-2.5 relative overflow-hidden shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shadow-[0_0_8px_rgba(244,63,94,0.2)]">
                <Heart className="w-4 h-4 fill-rose-500/40" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-100 font-mono">PUNTI SALUTE (HP)</span>
                <span className="text-[9px] text-slate-400 font-mono block">
                  Massimo: <strong className="text-rose-300 font-mono">{hpMax} HP</strong>
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => handleModifyHp(-1)}
                disabled={hp <= 0 || isSyncing}
                className="w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-850 text-rose-300 border border-slate-800 flex items-center justify-center font-mono font-bold text-base cursor-pointer disabled:opacity-40 transition-colors"
                title="Sottrai 1 HP (Salva sul foglio Google)"
              >
                -
              </button>
              <span className="text-lg font-extrabold font-mono px-2 text-rose-400 min-w-[64px] text-center">
                {hp} <span className="text-xs text-slate-400 font-normal">/ {hpMax}</span>
              </span>
              <button
                onClick={() => handleModifyHp(1)}
                disabled={hp >= hpMax || isSyncing}
                className="w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-850 text-rose-300 border border-slate-800 flex items-center justify-center font-mono font-bold text-base cursor-pointer disabled:opacity-40 transition-colors"
                title="Aggiungi 1 HP (Salva sul foglio Google)"
              >
                +
              </button>
            </div>
          </div>

          {/* Health Bar */}
          <div className="h-2.5 w-full bg-slate-900 rounded-full overflow-hidden border border-slate-800/80">
            <div
              className={`h-full transition-all duration-300 ${
                hpPercent > 50 ? 'bg-emerald-500' : hpPercent > 20 ? 'bg-amber-500' : 'bg-rose-500'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, hpPercent))}%` }}
            />
          </div>
        </div>

        {/* WILL Card */}
        <div className="p-3.5 rounded-xl bg-slate-950 border border-purple-500/30 space-y-2.5 relative overflow-hidden shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400 shadow-[0_0_8px_rgba(168,85,247,0.2)]">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-100 font-mono">FORZA DI VOLONTÀ (WILL)</span>
                <span className="text-[9px] text-slate-400 font-mono block">
                  Massima: <strong className="text-purple-300 font-mono">{willMax} WILL</strong>
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => handleModifyWill(-1)}
                disabled={will <= 0 || isSyncing}
                className="w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-850 text-purple-300 border border-slate-800 flex items-center justify-center font-mono font-bold text-base cursor-pointer disabled:opacity-40 transition-colors"
                title="Sottrai 1 WILL (Salva sul foglio Google)"
              >
                -
              </button>
              <span className="text-lg font-extrabold font-mono px-2 text-purple-400 min-w-[64px] text-center">
                {will} <span className="text-xs text-slate-400 font-normal">/ {willMax}</span>
              </span>
              <button
                onClick={() => handleModifyWill(1)}
                disabled={will >= willMax || isSyncing}
                className="w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-850 text-purple-300 border border-slate-800 flex items-center justify-center font-mono font-bold text-base cursor-pointer disabled:opacity-40 transition-colors"
                title="Aggiungi 1 WILL (Salva sul foglio Google)"
              >
                +
              </button>
            </div>
          </div>

          {/* Will Bar */}
          <div className="h-2.5 w-full bg-slate-900 rounded-full overflow-hidden border border-slate-800/80">
            <div
              className="h-full bg-purple-500 transition-all duration-300"
              style={{ width: `${Math.max(0, Math.min(100, willPercent))}%` }}
            />
          </div>
        </div>
      </div>

      {/* PRIMARY ATTRIBUTES & SOCIAL STATS */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* Attributi Primari (STR, DEX, VIT, INS) */}
        <div className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
            <span className="text-xs font-mono text-cyan-400 uppercase font-semibold flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-cyan-400" />
              <span>Attributi Primari Allenatore</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">Tocca per lanciare dadi</span>
          </div>

          <div className="grid grid-cols-4 gap-2 text-center font-mono">
            {[
              { label: 'STR', full: 'Forza', val: stats.strength, desc: 'Potenza fisica' },
              { label: 'DEX', full: 'Destrezza', val: stats.dexterity, desc: 'Agilità e riflessi' },
              { label: 'VIT', full: 'Vitalità', val: stats.vitality, desc: 'Resistenza e vigore' },
              { label: 'INS', full: 'Intuizione', val: stats.insight, desc: 'Percezione e mente' }
            ].map((st) => (
              <button
                key={st.label}
                onClick={() => {
                  if (onLaunchCustomDice) {
                    onLaunchCustomDice(`Tiro ${st.full} (${st.label} ${st.val})`, st.val, 'status');
                  }
                }}
                className="p-2.5 rounded-lg bg-slate-900 border border-slate-800/80 hover:border-cyan-500/50 hover:bg-slate-850 transition-all cursor-pointer group text-center relative"
                title={`Lancia ${st.val} dadi per ${st.full}`}
              >
                <div className="text-[10px] text-slate-400 group-hover:text-cyan-300 font-bold">{st.label}</div>
                <div className="text-lg font-extrabold text-slate-100 group-hover:text-cyan-200 mt-0.5">{st.val}</div>
                <div className="flex justify-center gap-0.5 mt-1.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <span
                      key={i}
                      className={`w-1.5 h-1.5 rounded-full ${i < st.val ? 'bg-cyan-400 shadow-[0_0_4px_rgba(6,182,212,0.6)]' : 'bg-slate-800'}`}
                    />
                  ))}
                </div>
                <div className="text-[9px] text-slate-400 font-mono mt-1 opacity-70 group-hover:opacity-100 truncate">
                  {st.full}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Statistiche Sociali (TOU, COO, BEA, CUT, CLE) */}
        <div className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
            <span className="text-xs font-mono text-amber-400 uppercase font-semibold flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-amber-400" />
              <span>Statistiche Sociali (Contest)</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">Tocca per lanciare dadi</span>
          </div>

          <div className="grid grid-cols-5 gap-1.5 text-center font-mono">
            {[
              { label: 'TOU', full: 'Tosto', val: socialStats.tough },
              { label: 'COO', full: 'Freddo', val: socialStats.cool },
              { label: 'BEA', full: 'Bellezza', val: socialStats.beauty },
              { label: 'CUT', full: 'Grazia', val: socialStats.cute },
              { label: 'CLE', full: 'Astuzia', val: socialStats.clever }
            ].map((st) => (
              <button
                key={st.label}
                onClick={() => {
                  if (onLaunchCustomDice) {
                    onLaunchCustomDice(`Tiro Sociale ${st.full} (${st.label} ${st.val})`, st.val, 'status');
                  }
                }}
                className="p-2 rounded-lg bg-slate-900 border border-slate-800/80 hover:border-amber-500/50 hover:bg-slate-850 transition-all cursor-pointer group text-center"
                title={`Lancia ${st.val} dadi per ${st.full}`}
              >
                <div className="text-[10px] text-slate-400 group-hover:text-amber-300 font-bold">{st.label}</div>
                <div className="text-base font-extrabold text-slate-100 group-hover:text-amber-200 mt-0.5">{st.val}</div>
                <div className="flex justify-center gap-0.5 mt-1.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <span
                      key={i}
                      className={`w-1.5 h-1.5 rounded-full ${i < st.val ? 'bg-amber-400 shadow-[0_0_4px_rgba(251,191,36,0.6)]' : 'bg-slate-800'}`}
                    />
                  ))}
                </div>
                <div className="text-[9px] text-slate-400 font-mono mt-1 opacity-70 group-hover:opacity-100 truncate">
                  {st.full}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 5 CATEGORIE DI SKILL ALLENATORE: FIGHT, SURVIVE, SOCIAL, KNOW, EXTRA */}
      <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-3.5 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <div className="flex items-center gap-2">
            <BrainCircuit className="w-4 h-4 text-emerald-400" />
            <h4 className="text-xs font-bold text-slate-100 font-mono uppercase tracking-wider flex items-center gap-2">
              <span>Abilità Allenatore · 5 Categorie</span>
              <span className="text-[10px] font-normal text-emerald-400 bg-emerald-950/80 px-2 py-0.2 rounded border border-emerald-500/30">
                {skillList.length} Abilità Rilevate
              </span>
            </h4>
          </div>
          <span className="text-[10px] text-slate-400 font-mono hidden sm:inline">
            Tiro pool automatico: Attributo Base + Skill
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs font-mono">
          {/* 1. FIGHT (Prime 4 Skill) */}
          <div className="space-y-1.5 p-2.5 rounded-lg bg-slate-900/60 border border-rose-500/30">
            <div className="flex items-center justify-between border-b border-rose-500/20 pb-1.5">
              <span className="text-[11px] uppercase font-bold text-rose-400 tracking-wider flex items-center gap-1.5">
                <Swords className="w-3.5 h-3.5" />
                <span>FIGHT</span>
              </span>
              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-rose-950 text-rose-300 border border-rose-500/30">
                {fightSkills.length} skill
              </span>
            </div>
            {fightSkills.length === 0 ? (
              <div className="text-[10px] text-slate-500 italic py-1">Nessuna skill in FIGHT</div>
            ) : (
              fightSkills.map((sk) => {
                const pool = sk.baseAttrVal + sk.value;
                return (
                  <button
                    key={sk.key}
                    onClick={() => {
                      if (onLaunchCustomDice) {
                        onLaunchCustomDice(`Prova ${sk.name} (Pool: ${pool}d6)`, pool, 'status');
                      }
                    }}
                    className="w-full flex items-center justify-between p-1.5 rounded hover:bg-slate-800/80 text-left transition-colors cursor-pointer group"
                  >
                    <span className="text-slate-300 group-hover:text-rose-300 text-[11px] truncate">{sk.name}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] text-rose-400 font-bold">{pool}d6</span>
                      <span className="text-[10px] text-slate-400 font-normal">({sk.value})</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* 2. SURVIVE (Successive 4 Skill) */}
          <div className="space-y-1.5 p-2.5 rounded-lg bg-slate-900/60 border border-emerald-500/30">
            <div className="flex items-center justify-between border-b border-emerald-500/20 pb-1.5">
              <span className="text-[11px] uppercase font-bold text-emerald-400 tracking-wider flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5" />
                <span>SURVIVE</span>
              </span>
              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30">
                {surviveSkills.length} skill
              </span>
            </div>
            {surviveSkills.length === 0 ? (
              <div className="text-[10px] text-slate-500 italic py-1">Nessuna skill in SURVIVE</div>
            ) : (
              surviveSkills.map((sk) => {
                const pool = sk.baseAttrVal + sk.value;
                return (
                  <button
                    key={sk.key}
                    onClick={() => {
                      if (onLaunchCustomDice) {
                        onLaunchCustomDice(`Prova ${sk.name} (Pool: ${pool}d6)`, pool, 'status');
                      }
                    }}
                    className="w-full flex items-center justify-between p-1.5 rounded hover:bg-slate-800/80 text-left transition-colors cursor-pointer group"
                  >
                    <span className="text-slate-300 group-hover:text-emerald-300 text-[11px] truncate">{sk.name}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] text-emerald-400 font-bold">{pool}d6</span>
                      <span className="text-[10px] text-slate-400 font-normal">({sk.value})</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* 3. SOCIAL (Successive Skill) */}
          <div className="space-y-1.5 p-2.5 rounded-lg bg-slate-900/60 border border-amber-500/30">
            <div className="flex items-center justify-between border-b border-amber-500/20 pb-1.5">
              <span className="text-[11px] uppercase font-bold text-amber-400 tracking-wider flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                <span>SOCIAL</span>
              </span>
              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-500/30">
                {socialSkills.length} skill
              </span>
            </div>
            {socialSkills.length === 0 ? (
              <div className="text-[10px] text-slate-500 italic py-1">Nessuna skill in SOCIAL</div>
            ) : (
              socialSkills.map((sk) => {
                const pool = sk.baseAttrVal + sk.value;
                return (
                  <button
                    key={sk.key}
                    onClick={() => {
                      if (onLaunchCustomDice) {
                        onLaunchCustomDice(`Prova ${sk.name} (Pool: ${pool}d6)`, pool, 'status');
                      }
                    }}
                    className="w-full flex items-center justify-between p-1.5 rounded hover:bg-slate-800/80 text-left transition-colors cursor-pointer group"
                  >
                    <span className="text-slate-300 group-hover:text-amber-300 text-[11px] truncate">{sk.name}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] text-amber-400 font-bold">{pool}d6</span>
                      <span className="text-[10px] text-slate-400 font-normal">({sk.value})</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* 4. KNOW (Conoscenza & Scienza) */}
          <div className="space-y-1.5 p-2.5 rounded-lg bg-slate-900/60 border border-sky-500/30">
            <div className="flex items-center justify-between border-b border-sky-500/20 pb-1.5">
              <span className="text-[11px] uppercase font-bold text-sky-400 tracking-wider flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5" />
                <span>KNOW</span>
              </span>
              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-sky-950 text-sky-300 border border-sky-500/30">
                {knowSkills.length} skill
              </span>
            </div>
            {knowSkills.length === 0 ? (
              <div className="text-[10px] text-slate-500 italic py-1">Nessuna skill in KNOW</div>
            ) : (
              knowSkills.map((sk) => {
                const pool = sk.baseAttrVal + sk.value;
                return (
                  <button
                    key={sk.key}
                    onClick={() => {
                      if (onLaunchCustomDice) {
                        onLaunchCustomDice(`Prova ${sk.name} (Pool: ${pool}d6)`, pool, 'status');
                      }
                    }}
                    className="w-full flex items-center justify-between p-1.5 rounded hover:bg-slate-800/80 text-left transition-colors cursor-pointer group"
                  >
                    <span className="text-slate-300 group-hover:text-sky-300 text-[11px] truncate">{sk.name}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] text-sky-400 font-bold">{pool}d6</span>
                      <span className="text-[10px] text-slate-400 font-normal">({sk.value})</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* 5. EXTRA (Abilità Speciali & Tecniche) */}
          <div className="space-y-1.5 p-2.5 rounded-lg bg-slate-900/60 border border-purple-500/30 md:col-span-2 lg:col-span-1">
            <div className="flex items-center justify-between border-b border-purple-500/20 pb-1.5">
              <span className="text-[11px] uppercase font-bold text-purple-400 tracking-wider flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>EXTRA</span>
              </span>
              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-purple-950 text-purple-300 border border-purple-500/30">
                {extraSkills.length} skill
              </span>
            </div>
            {extraSkills.length === 0 ? (
              <div className="text-[10px] text-slate-500 italic py-1">Nessuna skill in EXTRA</div>
            ) : (
              extraSkills.map((sk) => {
                const pool = sk.baseAttrVal + sk.value;
                return (
                  <button
                    key={sk.key}
                    onClick={() => {
                      if (onLaunchCustomDice) {
                        onLaunchCustomDice(`Prova ${sk.name} (Pool: ${pool}d6)`, pool, 'status');
                      }
                    }}
                    className="w-full flex items-center justify-between p-1.5 rounded hover:bg-slate-800/80 text-left transition-colors cursor-pointer group"
                  >
                    <span className="text-slate-300 group-hover:text-purple-300 text-[11px] truncate">{sk.name}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] text-purple-400 font-bold">{pool}d6</span>
                      <span className="text-[10px] text-slate-400 font-normal">({sk.value})</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
      </>
      )}

      {/* MODAL 1: CAMBIO FOTO ALLENATORE */}
      {avatarModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-950 border border-cyan-500/40 rounded-2xl p-5 shadow-2xl space-y-4 font-mono text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-cyan-400" />
                <h3 className="font-bold text-sm text-slate-100 font-display">Foto / Ritratto Allenatore</h3>
              </div>
              <button
                onClick={() => setAvatarModalOpen(false)}
                className="p-1 rounded hover:bg-slate-900 text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 text-[11px] text-slate-300 space-y-1">
                <p className="font-semibold text-cyan-300">Ritratto Allenatore Silph</p>
                <p className="text-slate-400">
                  Puoi inserire un URL immagine diretto nel foglio Google oppure impostare qui un'immagine locale per questo dispositivo.
                </p>
              </div>

              {/* Direct URL input */}
              <div className="space-y-1.5">
                <label className="text-slate-400 text-[11px]">Incolla URL Immagine Diretta:</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={inputAvatarUrl}
                    onChange={(e) => setInputAvatarUrl(e.target.value)}
                    placeholder="https://... o link Google Drive"
                    className="flex-1 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-100 text-xs focus:border-cyan-500 focus:outline-none"
                  />
                  <button
                    onClick={() => {
                      if (inputAvatarUrl.trim()) handleSaveAvatar(inputAvatarUrl.trim());
                    }}
                    className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-bold rounded-lg cursor-pointer"
                  >
                    Salva
                  </button>
                </div>
              </div>

              {/* Presets Grid */}
              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                <label className="text-slate-400 text-[11px]">Oppure seleziona un ritratto rapido Silph:</label>
                <div className="grid grid-cols-4 gap-2 max-h-48 overflow-y-auto p-1">
                  {PRESET_AVATARS.map((av) => (
                    <button
                      key={av.name}
                      onClick={() => handleSaveAvatar(av.url)}
                      className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-cyan-400 hover:bg-slate-850 flex flex-col items-center gap-1 cursor-pointer transition-all text-center group"
                    >
                      <img
                        src={av.url}
                        alt={av.name}
                        className="w-10 h-10 object-contain image-render-pixel group-hover:scale-105 transition-transform"
                      />
                      <span className="text-[9px] text-slate-400 group-hover:text-cyan-300 truncate w-full">{av.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Action buttons */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                <button
                  onClick={handleResetAvatar}
                  className="text-rose-400 hover:text-rose-300 hover:underline text-[11px] cursor-pointer"
                >
                  Rimuovi foto personalizzata
                </button>
                <button
                  onClick={() => setAvatarModalOpen(false)}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg cursor-pointer"
                >
                  Chiudi
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: REPORT RIEPILOGO TRNR */}
      {showInspectorModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-2xl bg-slate-950 border border-cyan-500/50 rounded-2xl p-5 shadow-2xl space-y-4 font-mono text-xs max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 shrink-0">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-cyan-400" />
                <h3 className="font-bold text-sm text-slate-100 font-display">
                  Riepilogo Parametri Allenatore
                </h3>
              </div>
              <button
                onClick={() => setShowInspectorModal(false)}
                className="p-1 rounded hover:bg-slate-900 text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-4 pr-1">
              <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Tab Registrato:</span>
                  <span className="text-cyan-300 font-bold">{trainerStatus?.sheetTitleUsed || 'TRNR'}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Totale Abilità Rilevate:</span>
                  <span className="text-emerald-300 font-bold">{skillList.length} skill (FIGHT, SURVIVE, SOCIAL, KNOW, EXTRA)</span>
                </div>
              </div>

              {/* Attributes Table */}
              <div className="space-y-1.5">
                <h4 className="font-bold text-slate-200 text-xs flex items-center gap-1.5">
                  <span>Valori Attributi e Parametri TRNR</span>
                </h4>
                <div className="border border-slate-800 rounded-lg overflow-hidden">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-900 text-slate-400 font-semibold border-b border-slate-800">
                      <tr>
                        <th className="p-2">Parametro</th>
                        <th className="p-2">Valore Interpretato</th>
                        <th className="p-2 text-right">Stato</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-850">
                      {[
                        { label: 'STR (Forza)', key: 'STR', val: stats.strength },
                        { label: 'DEX (Destrezza)', key: 'DEX', val: stats.dexterity },
                        { label: 'VIT (Vitalità)', key: 'VIT', val: stats.vitality },
                        { label: 'INS (Intuizione)', key: 'INS', val: stats.insight },
                        { label: 'TOU (Tosto)', key: 'TOU', val: socialStats.tough },
                        { label: 'COO (Freddo)', key: 'COO', val: socialStats.cool },
                        { label: 'BEA (Bellezza)', key: 'BEA', val: socialStats.beauty },
                        { label: 'CUT (Grazia)', key: 'CUT', val: socialStats.cute },
                        { label: 'CLE (Astuzia)', key: 'CLE', val: socialStats.clever },
                        { label: 'HP Attuale', key: 'HP_CURRENT', val: hp },
                        { label: 'HP Max', key: 'HP_MAX', val: hpMax },
                        { label: 'WILL Attuale', key: 'WILL_CURRENT', val: will },
                        { label: 'WILL Max', key: 'WILL_MAX', val: willMax },
                        { label: 'Nome Giocatore', key: 'NAME', val: name },
                        { label: 'Età Giocatore', key: 'AGE', val: age },
                        { label: 'Rank / Grado', key: 'RANK', val: rank },
                        { label: 'Natura', key: 'NATURE', val: nature },
                        { label: 'Immagine', key: 'IMAGE', val: activeAvatar ? 'Presente' : 'Vuoto' }
                      ].map((item) => (
                        <tr key={item.key} className="hover:bg-slate-900/50">
                          <td className="p-2 font-medium text-slate-300">{item.label}</td>
                          <td className="p-2 text-cyan-300 font-bold">{String(item.val)}</td>
                          <td className="p-2 text-right">
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30">
                              LETTO
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Skills summary */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-slate-200 text-xs">
                    Elenco 5 Categorie Skill ({skillList.length} skill):
                  </h4>
                  <span className="text-[10px] text-slate-400 font-mono">
                    FIGHT ({fightSkills.length}) · SURVIVE ({surviveSkills.length}) · SOCIAL ({socialSkills.length}) · KNOW ({knowSkills.length}) · EXTRA ({extraSkills.length})
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto p-1 bg-slate-900/50 rounded-lg border border-slate-800">
                  {skillList.map((sk) => (
                    <div key={sk.key} className="flex items-center justify-between p-1.5 rounded bg-slate-900 border border-slate-800 text-[10px]">
                      <span className="text-slate-300 truncate">
                        <strong className="text-cyan-400">[{sk.category}]</strong> {sk.name}
                      </span>
                      <span className="text-emerald-400 font-bold shrink-0">
                        Pool: {sk.baseAttrVal + sk.value}d6 ({sk.value})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Modal Footer with Copy Button */}
            <div className="flex items-center justify-between border-t border-slate-800 pt-3 shrink-0">
              <button
                onClick={handleCopyDiagnosticReport}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-bold text-xs cursor-pointer shadow-md transition-colors"
              >
                {copiedReport ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedReport ? 'Report Copiato!' : 'Copia Report Diagnostico'}</span>
              </button>
              <button
                onClick={() => setShowInspectorModal(false)}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs cursor-pointer"
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
