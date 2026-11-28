import { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  HardDrive,
  KeyRound,
  RefreshCw,
  FileText,
  Image as ImageIcon,
  File,
  Eye,
  ExternalLink,
  Copy,
  CheckCircle2,
  AlertCircle,
  Lock,
  Unlock,
  Dices,
  FolderArchive,
  Monitor,
  ShieldCheck,
  X,
  Key
} from 'lucide-react';
import { pokelarAudio } from '../../utils/audio';
import { googleSignIn } from '../../services/googleAuth';
import {
  fetchArchivePlayerFolders,
  fetchSubfoldersInFolder,
  fetchFolderFiles,
  findMatchingFolderForTrainer,
  copyDriveFileToFolder,
  DriveCopyError,
  DriveFolder,
  DriveArchiveFile,
  getCampaignFolderId,
  fetchSpreadsheetTitle
} from '../../services/driveArchiveService';
import {
  TrainerStatus,
  PokelarSheetConfig,
  logDiceRollToSheet
} from '../../services/googleDrivePokemon';
import { saveModuleRoll } from '../../utils/moduleRollStore';

interface RocketTouchScreenProps {
  onBack: () => void;
  onOpenArchive?: () => void;
  accessToken: string | null;
  onAccessTokenRefreshed?: (newToken: string) => void;
  spreadsheetId?: string | null;
  spreadsheetTitle?: string | null;
  trainerStatus?: TrainerStatus | null;
  pokelarConfig?: PokelarSheetConfig;
  onSignIn?: () => Promise<void>;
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
  pokelarConfig?: PokelarSheetConfig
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
  onBack,
  onOpenArchive,
  accessToken,
  onAccessTokenRefreshed,
  spreadsheetId,
  spreadsheetTitle,
  trainerStatus,
  pokelarConfig,
  onSignIn
}: RocketTouchScreenProps) {
  const [activeMode, setActiveMode] = useState<'pc' | 'doors'>('pc');

  // --- TAB 1: PC CONNECTION & FILE EXFILTRATION STATE ---
  const [localToken, setLocalToken] = useState<string | null>(accessToken);
  useEffect(() => {
    setLocalToken(accessToken);
  }, [accessToken]);

  const [activeSheetTitle, setActiveSheetTitle] = useState<string | null>(
    spreadsheetTitle || null
  );
  const [campaignFolders, setCampaignFolders] = useState<DriveFolder[]>([]);
  const [playerFolder, setPlayerFolder] = useState<DriveFolder | null>(null);
  const [playerArchiveFiles, setPlayerArchiveFiles] = useState<DriveArchiveFile[]>([]);
  const [pcSubfolders, setPcSubfolders] = useState<DriveFolder[]>([]);
  const [selectedPcFolder, setSelectedPcFolder] = useState<DriveFolder | null>(null);
  const [pcFiles, setPcFiles] = useState<DriveArchiveFile[]>([]);

  const [isScanningPc, setIsScanningPc] = useState<boolean>(false);
  const [isLoadingPcFiles, setIsLoadingPcFiles] = useState<boolean>(false);
  const [pcError, setPcError] = useState<string | null>(null);
  const [needsWriteAuth, setNeedsWriteAuth] = useState<boolean>(false);

  // Mandatory inline user confirmation before writing/copying to Google Drive
  const [pendingCopyFiles, setPendingCopyFiles] = useState<DriveArchiveFile[] | null>(null);
  const [isCopying, setIsCopying] = useState<boolean>(false);
  const [copiedFileIds, setCopiedFileIds] = useState<Record<string, boolean>>({});
  const [copySuccessBanner, setCopySuccessBanner] = useState<string | null>(null);

  // In-app file preview modal
  const [previewFile, setPreviewFile] = useState<DriveArchiveFile | null>(null);

  // --- TAB 2: DOOR OVERRIDE STATE ---
  const [doorNameInput, setDoorNameInput] = useState<string>('');
  const [diceCount, setDiceCount] = useState<number>(() =>
    computeDefaultBypassDice(trainerStatus, pokelarConfig)
  );
  const [isUnlockingDoor, setIsUnlockingDoor] = useState<boolean>(false);
  const [doorResult, setDoorResult] = useState<DoorBypassResult | null>(null);

  // Sync sheet title if needed
  useEffect(() => {
    if (spreadsheetTitle) {
      setActiveSheetTitle(spreadsheetTitle);
    } else if (localToken && spreadsheetId && !activeSheetTitle) {
      fetchSpreadsheetTitle(localToken, spreadsheetId)
        .then((title) => setActiveSheetTitle(title))
        .catch(() => {});
    }
  }, [spreadsheetTitle, localToken, spreadsheetId, activeSheetTitle]);

  // Discover Player Folder & PC Subfolders (supports both Campagna Pokerole/ARCHIVE/<TRNR> and root <TRNR>)
  const scanConnectedPc = async (tokenOverride?: string) => {
    const token = tokenOverride || localToken;
    if (!token) return;

    setIsScanningPc(true);
    setPcError(null);
    setCopySuccessBanner(null);

    try {
      const campaignId = getCampaignFolderId();
      const { folders: archivePlayerFolders, campaignRootFolders } = await fetchArchivePlayerFolders(
        token,
        campaignId
      );

      // Prioritize folders inside ARCHIVE, plus any distinct folders at campaign root as fallback
      const seenIds = new Set<string>();
      const candidateFolders: DriveFolder[] = [];
      for (const f of [...archivePlayerFolders, ...campaignRootFolders]) {
        if (!seenIds.has(f.id)) {
          seenIds.add(f.id);
          candidateFolders.push(f);
        }
      }
      setCampaignFolders(candidateFolders);

      const resolvedTrainerName =
        trainerStatus?.rawSheetFound !== false ? trainerStatus?.name : null;

      let matchedPlayer: DriveFolder | null = null;
      if (archivePlayerFolders.length > 0) {
        matchedPlayer = findMatchingFolderForTrainer(archivePlayerFolders, [
          resolvedTrainerName,
          activeSheetTitle
        ]);
      }
      if (!matchedPlayer && campaignRootFolders.length > 0) {
        matchedPlayer = findMatchingFolderForTrainer(campaignRootFolders, [
          resolvedTrainerName,
          activeSheetTitle
        ]);
      }

      if (!matchedPlayer) {
        setPlayerFolder(null);
        setPcSubfolders([]);
        setSelectedPcFolder(null);
        setPcFiles([]);
        if (candidateFolders.length === 0) {
          setPcError('Nessuna cartella giocatore trovata nella cartella Campagna / ARCHIVE su Google Drive.');
        }
        return;
      }

      setPlayerFolder(matchedPlayer);

      // Load both player's existing archive files (to mark already-copied files) and PC subfolders
      const [existingFiles, subPcFolders] = await Promise.all([
        fetchFolderFiles(token, matchedPlayer.id).catch(() => []),
        fetchSubfoldersInFolder(token, matchedPlayer.id)
      ]);

      setPlayerArchiveFiles(existingFiles);
      setPcSubfolders(subPcFolders);

      if (subPcFolders.length > 0) {
        const nextPc =
          selectedPcFolder && subPcFolders.some((f) => f.id === selectedPcFolder.id)
            ? subPcFolders.find((f) => f.id === selectedPcFolder.id)!
            : subPcFolders[0];
        setSelectedPcFolder(nextPc);
      } else {
        setSelectedPcFolder(null);
        setPcFiles([]);
      }
    } catch (err: any) {
      console.error('Modulo Rocket PC scan error:', err);
      setPcError(
        err.message || 'Errore durante la connessione al terminale PC su Google Drive.'
      );
    } finally {
      setIsScanningPc(false);
    }
  };

  useEffect(() => {
    if (localToken) {
      scanConnectedPc();
    }
  }, [localToken, activeSheetTitle, trainerStatus?.name]);

  // Load files inside the selected PC subfolder
  useEffect(() => {
    if (!localToken || !selectedPcFolder) {
      setPcFiles([]);
      return;
    }

    let cancelled = false;
    const loadPcContents = async () => {
      setIsLoadingPcFiles(true);
      setPcError(null);
      try {
        const files = await fetchFolderFiles(localToken, selectedPcFolder.id);
        if (!cancelled) {
          setPcFiles(files);
        }
      } catch (err: any) {
        if (!cancelled) {
          setPcError(
            err.message ||
              `Impossibile leggere i file del terminale "${selectedPcFolder.name}".`
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingPcFiles(false);
        }
      }
    };

    loadPcContents();
    return () => {
      cancelled = true;
    };
  }, [localToken, selectedPcFolder]);

  // Switch player folder manually if needed
  const handleSelectPlayerFolder = async (folder: DriveFolder) => {
    if (!localToken) return;
    pokelarAudio.playClick();
    setPlayerFolder(folder);
    setPendingCopyFiles(null);
    setCopySuccessBanner(null);
    setIsScanningPc(true);
    setPcError(null);
    try {
      const [existingFiles, subPcFolders] = await Promise.all([
        fetchFolderFiles(localToken, folder.id).catch(() => []),
        fetchSubfoldersInFolder(localToken, folder.id)
      ]);
      setPlayerArchiveFiles(existingFiles);
      setPcSubfolders(subPcFolders);
      setSelectedPcFolder(subPcFolders.length > 0 ? subPcFolders[0] : null);
    } catch (err: any) {
      setPcError(err.message || 'Errore lettura cartella giocatore.');
    } finally {
      setIsScanningPc(false);
    }
  };

  // Set of file names already present in player's ARCHIVE folder
  const existingArchiveNames = useMemo(() => {
    const names = new Set<string>();
    playerArchiveFiles.forEach((f) => names.add(f.name.trim().toLowerCase()));
    return names;
  }, [playerArchiveFiles]);

  const uncopiedPcFiles = useMemo(() => {
    return pcFiles.filter(
      (f) => !copiedFileIds[f.id] && !existingArchiveNames.has(f.name.trim().toLowerCase())
    );
  }, [pcFiles, copiedFileIds, existingArchiveNames]);

  const handleRequestCopySingle = (file: DriveArchiveFile) => {
    pokelarAudio.playClick();
    setPcError(null);
    setCopySuccessBanner(null);
    setPendingCopyFiles([file]);
  };

  const handleRequestCopyAllNew = () => {
    if (uncopiedPcFiles.length === 0) return;
    pokelarAudio.playClick();
    setPcError(null);
    setCopySuccessBanner(null);
    setPendingCopyFiles(uncopiedPcFiles);
  };

  const handleReauthorizeDriveWrite = async () => {
    pokelarAudio.playClick();
    setPcError(null);
    try {
      const result = await googleSignIn(true);
      if (result?.accessToken) {
        setLocalToken(result.accessToken);
        setNeedsWriteAuth(false);
        if (onAccessTokenRefreshed) {
          onAccessTokenRefreshed(result.accessToken);
        }
        pokelarAudio.playSuccessChirp();
      }
    } catch (err: any) {
      setPcError(err?.message || 'Autorizzazione Google Drive annullata o non riuscita.');
    }
  };

  const handleConfirmDriveCopy = async () => {
    if (!localToken || !playerFolder || !pendingCopyFiles || pendingCopyFiles.length === 0) {
      return;
    }

    setIsCopying(true);
    setPcError(null);
    setNeedsWriteAuth(false);

    try {
      const newlyCopied: DriveArchiveFile[] = [];
      const updatedMap: Record<string, boolean> = { ...copiedFileIds };

      for (const file of pendingCopyFiles) {
        const copied = await copyDriveFileToFolder(
          localToken,
          file.id,
          playerFolder.id,
          file.name
        );
        newlyCopied.push(copied);
        updatedMap[file.id] = true;
      }

      setCopiedFileIds(updatedMap);
      setPlayerArchiveFiles((prev) => [...newlyCopied, ...prev]);
      setPendingCopyFiles(null);
      pokelarAudio.playSuccessChirp(true);

      setCopySuccessBanner(
        newlyCopied.length === 1
          ? `File "${newlyCopied[0].name}" copiato con successo nella tua cartella ARCHIVE (${playerFolder.name}).`
          : `${newlyCopied.length} file copiati con successo nella tua cartella ARCHIVE (${playerFolder.name}).`
      );
    } catch (err: any) {
      pokelarAudio.playFailBeep();
      const driveErr = err as DriveCopyError;
      if (driveErr?.needsWriteScope) {
        setNeedsWriteAuth(true);
      }
      setPcError(
        driveErr?.message || 'Impossibile completare la copia del file su Google Drive.'
      );
    } finally {
      setIsCopying(false);
    }
  };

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
    const dateFormatted = `${String(now.getDate()).padStart(2, '0')}/${String(
      now.getMonth() + 1
    ).padStart(2, '0')}/${now.getFullYear()} ${timeShort}`;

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

      if (localToken && spreadsheetId) {
        logDiceRollToSheet(localToken, spreadsheetId, {
          timestamp: dateFormatted,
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

      if (localToken && spreadsheetId) {
        logDiceRollToSheet(localToken, spreadsheetId, {
          timestamp: dateFormatted,
          actionName: `Modulo Rocket · Forzatura ${targetLabel}`,
          diceCount,
          results,
          successes,
          outcome: `${successes} Successi — ${headline}`
        }).catch(() => {});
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

        <button
          onClick={() => {
            pokelarAudio.playClick();
            onBack();
          }}
          className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 text-[11px] flex items-center gap-1 font-mono transition-colors cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Indietro</span>
        </button>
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
      {/* TAB 1: TERMINALE PC & COPIA FILE SU GOOGLE DRIVE                      */}
      {/* ===================================================================== */}
      {activeMode === 'pc' && (
        <div className="space-y-3">
          {!localToken ? (
            <div className="p-4 rounded-xl bg-slate-900/90 border border-red-900/50 text-center space-y-3">
              <HardDrive className="w-8 h-8 text-red-400 mx-auto" />
              <div className="space-y-1">
                <div className="text-xs font-semibold text-slate-100">
                  Connessione Google Drive Richiesta
                </div>
                <p className="text-[11px] text-slate-400">
                  Autenticati con Google per collegare il Modulo Rocket al terminale PC presente nella tua cartella giocatore e copiare i file.
                </p>
              </div>
              {onSignIn && (
                <button
                  onClick={() => {
                    pokelarAudio.playClick();
                    onSignIn();
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Accedi con Google Drive
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Connected Player & PC Link Bar */}
              <div className="p-2.5 rounded-xl bg-slate-900/95 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-mono text-slate-400 uppercase">
                      Nodo Giocatore Rilevato
                    </div>
                    <div className="text-xs font-semibold text-slate-100 truncate">
                      {playerFolder ? (
                        <span>
                          Cartella Drive:{' '}
                          <span className="text-red-300 font-mono">{playerFolder.name}</span>
                        </span>
                      ) : isScanningPc ? (
                        <span className="text-slate-400">Ricerca cartella giocatore...</span>
                      ) : (
                        <span className="text-amber-300">Seleziona la tua cartella giocatore</span>
                      )}
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      pokelarAudio.playClick();
                      scanConnectedPc();
                    }}
                    disabled={isScanningPc}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 text-red-300 border border-red-500/30 text-[10px] font-mono flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                    title="Aggiorna collegamento con il PC"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isScanningPc ? 'animate-spin' : ''}`} />
                    <span>Scansiona PC</span>
                  </button>
                </div>

                {/* Fallback manual player folder selector ONLY if sheet title did not match automatically */}
                {!playerFolder && !isScanningPc && campaignFolders.length > 0 && (
                  <div className="pt-2 border-t border-slate-800 space-y-1.5">
                    <div className="text-[10px] font-mono text-amber-300">
                      Seleziona la tua cartella personale per cercare il PC collegato:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {campaignFolders
                        .filter((f) => f.name.toLowerCase() !== 'pokelar')
                        .map((folder) => (
                          <button
                            key={folder.id}
                            onClick={() => handleSelectPlayerFolder(folder)}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-200 border border-slate-700 text-[11px] font-mono cursor-pointer"
                          >
                            {folder.name}
                          </button>
                        ))}
                    </div>
                  </div>
                )}

                {/* Active PC Subfolder Selector / Indicator */}
                {playerFolder && pcSubfolders.length > 0 && (
                  <div className="pt-2 border-t border-slate-800/90 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-emerald-400 flex items-center gap-1.5 font-semibold">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                        TERMINALE PC CONNESSO ({pcSubfolders.length})
                      </span>
                      {selectedPcFolder && (
                        <span className="text-slate-400 truncate max-w-[180px]">
                          {playerFolder.name} / {selectedPcFolder.name}
                        </span>
                      )}
                    </div>

                    {pcSubfolders.length > 1 && (
                      <div className="flex flex-wrap gap-1.5">
                        {pcSubfolders.map((pc) => {
                          const isSelected = selectedPcFolder?.id === pc.id;
                          return (
                            <button
                              key={pc.id}
                              onClick={() => {
                                pokelarAudio.playClick();
                                setSelectedPcFolder(pc);
                                setPendingCopyFiles(null);
                              }}
                              className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-mono flex items-center gap-1.5 border transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-red-950/90 text-red-200 border-red-500/60 font-bold'
                                  : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                              }`}
                            >
                              <Monitor className="w-3 h-3 text-red-400" />
                              <span>{pc.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Error & Scope Re-Authorization Alert */}
              {pcError && (
                <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/50 space-y-2 text-xs text-rose-200">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{pcError}</span>
                  </div>
                  {needsWriteAuth && (
                    <button
                      onClick={handleReauthorizeDriveWrite}
                      className="min-h-[40px] w-full px-3 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Key className="w-3.5 h-3.5" />
                      <span>Autorizza Scrittura Google Drive</span>
                    </button>
                  )}
                </div>
              )}

              {/* Success Banner after Copy */}
              {copySuccessBanner && (
                <div className="p-3 rounded-xl bg-emerald-950/70 border border-emerald-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-emerald-200">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{copySuccessBanner}</span>
                  </div>
                  {onOpenArchive && (
                    <button
                      onClick={() => {
                        pokelarAudio.playClick();
                        onOpenArchive();
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-900/90 hover:bg-emerald-800 text-emerald-100 border border-emerald-500/40 text-[11px] font-mono font-semibold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <FolderArchive className="w-3.5 h-3.5 text-amber-300" />
                      <span>Apri in ARCHIVE →</span>
                    </button>
                  )}
                </div>
              )}

              {/* MANDATORY INLINE USER CONFIRMATION BEFORE GOOGLE DRIVE COPY */}
              {pendingCopyFiles && pendingCopyFiles.length > 0 && playerFolder && (
                <div className="p-3.5 rounded-xl bg-slate-900 border-2 border-red-500/70 shadow-[0_0_25px_rgba(239,68,68,0.2)] space-y-2.5">
                  <div className="text-xs font-bold text-red-200 flex items-center gap-2">
                    <Copy className="w-4 h-4 text-red-400 shrink-0" />
                    <span>Conferma Copia File su Google Drive</span>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {pendingCopyFiles.length === 1 ? (
                      <>
                        Vuoi copiare il file{' '}
                        <span className="font-mono font-semibold text-white">
                          "{pendingCopyFiles[0].name}"
                        </span>{' '}
                        dal terminale{' '}
                        <span className="font-mono text-red-300">
                          {selectedPcFolder?.name || 'PC'}
                        </span>{' '}
                        nella tua cartella personale{' '}
                        <span className="font-mono text-amber-300">"{playerFolder.name}"</span>?
                      </>
                    ) : (
                      <>
                        Vuoi copiare{' '}
                        <span className="font-mono font-semibold text-white">
                          {pendingCopyFiles.length} file
                        </span>{' '}
                        dal terminale{' '}
                        <span className="font-mono text-red-300">
                          {selectedPcFolder?.name || 'PC'}
                        </span>{' '}
                        nella tua cartella personale{' '}
                        <span className="font-mono text-amber-300">"{playerFolder.name}"</span>?
                      </>
                    )}
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      onClick={handleConfirmDriveCopy}
                      disabled={isCopying}
                      className="min-h-[42px] flex-1 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>
                        {isCopying ? 'Trasferimento in corso...' : 'Conferma Copia in ARCHIVE'}
                      </span>
                    </button>
                    <button
                      onClick={() => {
                        pokelarAudio.playClick();
                        setPendingCopyFiles(null);
                      }}
                      disabled={isCopying}
                      className="min-h-[42px] px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Annulla
                    </button>
                  </div>
                </div>
              )}

              {/* PC Files Display */}
              {playerFolder && pcSubfolders.length === 0 && !isScanningPc ? (
                <div className="p-5 rounded-xl bg-slate-900/70 border border-slate-800 text-center space-y-2">
                  <Monitor className="w-8 h-8 text-slate-500 mx-auto" />
                  <div className="text-xs font-semibold text-slate-200">
                    Nessun Computer Connesso
                  </div>
                  <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
                    Nella cartella <span className="font-mono text-slate-200">{playerFolder.name}</span> non è presente alcuna sottocartella PC attiva. Collegati a un computer e premi{' '}
                    <span className="font-mono text-red-300">Scansiona PC</span>.
                  </p>
                </div>
              ) : selectedPcFolder ? (
                <div className="space-y-2">
                  {/* Bulk header */}
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[11px] font-mono text-slate-300">
                      Memoria <span className="text-red-300 font-semibold">{selectedPcFolder.name}</span>:{' '}
                      <span className="tabular-nums font-bold">{pcFiles.length}</span> file rilevati
                    </span>

                    {uncopiedPcFiles.length > 1 && (
                      <button
                        onClick={handleRequestCopyAllNew}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-red-950/90 hover:bg-red-900 text-red-200 border border-red-500/40 text-[10px] font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Copy className="w-3 h-3 text-red-400" />
                        <span>Copia Tutti ({uncopiedPcFiles.length})</span>
                      </button>
                    )}
                  </div>

                  {isLoadingPcFiles ? (
                    <div className="p-6 rounded-xl bg-slate-900/60 border border-slate-800 text-center text-xs font-mono text-slate-400">
                      Lettura settori di memoria del PC in corso...
                    </div>
                  ) : pcFiles.length === 0 ? (
                    <div className="p-5 rounded-xl bg-slate-900/60 border border-slate-800 text-center text-xs text-slate-400 font-mono">
                      Il terminale "{selectedPcFolder.name}" non contiene file leggibili al momento.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {pcFiles.map((file) => {
                        const alreadyInArchive =
                          Boolean(copiedFileIds[file.id]) ||
                          existingArchiveNames.has(file.name.trim().toLowerCase());

                        return (
                          <div
                            key={file.id}
                            className="p-3 rounded-xl bg-slate-900/95 border border-slate-800 hover:border-red-500/40 transition-colors space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <div className="w-8 h-8 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0 mt-0.5">
                                  {file.category === 'pdf' ? (
                                    <FileText className="w-4 h-4 text-rose-400" />
                                  ) : file.category === 'image' ? (
                                    <ImageIcon className="w-4 h-4 text-cyan-400" />
                                  ) : (
                                    <File className="w-4 h-4 text-slate-300" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-slate-100 break-words">
                                    {file.name}
                                  </div>
                                  <div className="text-[10px] font-mono text-slate-400 flex items-center gap-2 mt-0.5">
                                    <span className="uppercase">{file.category}</span>
                                    <span>·</span>
                                    <span className="tabular-nums">{file.size || '—'}</span>
                                  </div>
                                </div>
                              </div>

                              {alreadyInArchive && (
                                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/40 shrink-0 flex items-center gap-1">
                                  <CheckCircle2 className="w-2.5 h-2.5" />
                                  <span>IN ARCHIVE</span>
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1.5 border-t border-slate-800/70">
                              <button
                                onClick={() => {
                                  pokelarAudio.playClick();
                                  setPreviewFile(file);
                                }}
                                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-mono flex items-center gap-1 transition-colors cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5 text-cyan-400" />
                                <span>Anteprima</span>
                              </button>

                              {file.webViewLink && (
                                <a
                                  href={file.webViewLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-[11px] font-mono flex items-center gap-1 transition-colors"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>Apri</span>
                                </a>
                              )}

                              <button
                                onClick={() => handleRequestCopySingle(file)}
                                className={`min-h-[36px] px-3 py-1 rounded-lg text-[11px] font-mono font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                                  alreadyInArchive
                                    ? 'bg-slate-950 hover:bg-slate-800 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-red-600 hover:bg-red-500 text-white border border-red-500'
                                }`}
                              >
                                <Copy className="w-3.5 h-3.5" />
                                <span>{alreadyInArchive ? 'Ricopia File' : 'Copia File'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : null}
            </>
          )}
        </div>
      )}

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

      {/* IN-APP FILE PREVIEW MODAL FOR PC FILES */}
      {previewFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/85 backdrop-blur-md">
          <div className="w-full max-w-4xl max-h-[92vh] bg-slate-900 border border-red-500/50 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between p-3.5 border-b border-slate-800 bg-slate-950">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-red-950 border border-red-500/40 flex items-center justify-center shrink-0">
                  {previewFile.category === 'pdf' ? (
                    <FileText className="w-4 h-4 text-rose-400" />
                  ) : previewFile.category === 'image' ? (
                    <ImageIcon className="w-4 h-4 text-cyan-400" />
                  ) : (
                    <File className="w-4 h-4 text-slate-300" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-semibold text-slate-100 truncate">
                    {previewFile.name}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    {previewFile.size} · {previewFile.mimeType}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const target = previewFile;
                    setPreviewFile(null);
                    handleRequestCopySingle(target);
                  }}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-mono font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copia in ARCHIVE</span>
                </button>
                <button
                  onClick={() => {
                    pokelarAudio.playClick();
                    setPreviewFile(null);
                  }}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-slate-950/70 min-h-[340px]">
              {previewFile.category === 'image' ? (
                <div className="max-w-full max-h-[70vh] flex items-center justify-center">
                  <img
                    src={`https://lh3.googleusercontent.com/d/${previewFile.id}=s1600`}
                    alt={previewFile.name}
                    className="max-w-full max-h-[70vh] object-contain rounded-lg border border-slate-800 shadow-xl"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                      const iframe = document.getElementById(
                        `rocket-preview-iframe-${previewFile.id}`
                      );
                      if (iframe) iframe.style.display = 'block';
                    }}
                  />
                  <iframe
                    id={`rocket-preview-iframe-${previewFile.id}`}
                    src={`https://drive.google.com/file/d/${previewFile.id}/preview`}
                    className="w-full h-[65vh] rounded-lg border border-slate-800 hidden"
                    title={previewFile.name}
                  />
                </div>
              ) : previewFile.category === 'pdf' ? (
                <div className="w-full h-[68vh] flex flex-col space-y-2">
                  <iframe
                    src={`https://drive.google.com/file/d/${previewFile.id}/preview`}
                    className="w-full flex-1 rounded-lg border border-slate-800 shadow-lg bg-slate-900"
                    title={previewFile.name}
                    allow="autoplay"
                  />
                </div>
              ) : (
                <div className="text-center space-y-3 p-6">
                  <File className="w-12 h-12 text-slate-500 mx-auto" />
                  <div className="text-sm font-semibold text-slate-200">
                    Anteprima diretta non disponibile per questo formato
                  </div>
                  {previewFile.webViewLink && (
                    <a
                      href={previewFile.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-600 hover:bg-red-500 text-white font-bold rounded-lg text-xs font-mono transition-colors"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Apri su Google Drive</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
