import { useState, useEffect, useMemo } from 'react';
import { 
  FolderArchive, 
  FileText, 
  Image as ImageIcon, 
  File, 
  ExternalLink, 
  Eye, 
  RefreshCw, 
  ArrowLeft, 
  FolderOpen, 
  Search, 
  AlertCircle, 
  Dices, 
  SlidersHorizontal, 
  X,
  Lock,
  UserCheck,
  Copy,
  Users,
  CheckCircle2,
  ShieldAlert
} from 'lucide-react';
import { pokelarAudio } from '../../utils/audio';
import { 
  fetchArchivePlayerFolders,
  fetchFolderFiles, 
  findMatchingFolderForTrainer,
  normalizePlayerName,
  copyDriveFileToFolder,
  DriveCopyError,
  DriveFolder, 
  DriveArchiveFile, 
  ArchiveFileCategory,
  getCampaignFolderId,
  setCampaignFolderId,
  resetCampaignFolderId,
  DEFAULT_CAMPAIGN_FOLDER_ID,
  fetchSpreadsheetTitle
} from '../../services/driveArchiveService';
import { googleSignIn } from '../../services/googleAuth';
import { TrainerStatus, fetchTrainerStatusFromSheet } from '../../services/googleDrivePokemon';

interface ArchiveTouchScreenProps {
  onBack: () => void;
  accessToken: string | null;
  spreadsheetId?: string | null;
  spreadsheetTitle?: string | null;
  trainerStatus?: TrainerStatus | null;
  onAccessTokenRefreshed?: (newToken: string) => void;
  onLaunchTest?: (modId: string) => void;
  onLaunchCustomDice?: (title: string, diceCount: number, modId?: string) => void;
}

function getUsableTrainerName(status?: TrainerStatus | null): string | null {
  if (!status || status.rawSheetFound === false || !status.name) return null;
  const trimmed = status.name.trim();
  const norm = normalizePlayerName(trimmed);
  if (!trimmed || !norm || norm === 'allenatore' || norm === 'trainer') return null;
  return trimmed;
}

export function ArchiveTouchScreen({
  onBack,
  accessToken,
  spreadsheetId,
  spreadsheetTitle,
  trainerStatus,
  onAccessTokenRefreshed,
  onLaunchTest,
  onLaunchCustomDice
}: ArchiveTouchScreenProps) {
  const [localToken, setLocalToken] = useState<string | null>(accessToken);

  useEffect(() => {
    setLocalToken(accessToken);
  }, [accessToken]);

  // Campaign folder settings
  const [campaignFolderId, setLocalCampaignFolderId] = useState<string>(() => getCampaignFolderId());
  const [isEditingCampaignFolder, setIsEditingCampaignFolder] = useState<boolean>(false);
  const [campaignFolderInput, setCampaignFolderInput] = useState<string>(() => getCampaignFolderId());

  // Drive state
  const [archiveRootFolder, setArchiveRootFolder] = useState<DriveFolder | null>(null);
  const [archiveSource, setArchiveSource] = useState<'archive_subfolder' | 'campaign_root'>('archive_subfolder');
  const [subfolders, setSubfolders] = useState<DriveFolder[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<DriveFolder | null>(null);
  const [files, setFiles] = useState<DriveArchiveFile[]>([]);
  const [isLoadingFolders, setIsLoadingFolders] = useState<boolean>(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Active TRNR & sheet identity
  const [activeSheetTitle, setActiveSheetTitle] = useState<string | null>(spreadsheetTitle || null);
  const [fetchedTrainerName, setFetchedTrainerName] = useState<string | null>(() =>
    getUsableTrainerName(trainerStatus)
  );

  const resolvedTrainerName = useMemo(() => {
    return getUsableTrainerName(trainerStatus) || fetchedTrainerName || null;
  }, [trainerStatus, fetchedTrainerName]);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ArchiveFileCategory>('all');

  // Preview Modal
  const [previewFile, setPreviewFile] = useState<DriveArchiveFile | null>(null);

  // Copy / Share document with other players' ARCHIVE folders (keeps original in sender folder)
  const [copyTargetFile, setCopyTargetFile] = useState<DriveArchiveFile | null>(null);
  const [selectedRecipientFolderId, setSelectedRecipientFolderId] = useState<string>('');
  const [customCopyName, setCustomCopyName] = useState<string>('');
  const [isCopyingFile, setIsCopyingFile] = useState<boolean>(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [copySuccessBanner, setCopySuccessBanner] = useState<string | null>(null);
  const [needsWriteAuth, setNeedsWriteAuth] = useState<boolean>(false);

  // Reset local identity fallback whenever spreadsheetId changes
  useEffect(() => {
    setFetchedTrainerName(getUsableTrainerName(trainerStatus));
    setActiveSheetTitle(spreadsheetTitle || null);
  }, [spreadsheetId]);

  // Sync trainer name from prop or fetch from TRNR sheet if missing
  useEffect(() => {
    const propName = getUsableTrainerName(trainerStatus);
    if (propName) {
      setFetchedTrainerName(propName);
      return;
    }
    if (!localToken || !spreadsheetId) return;

    let cancelled = false;
    fetchTrainerStatusFromSheet(localToken, spreadsheetId)
      .then((status) => {
        if (cancelled) return;
        const parsedName = getUsableTrainerName(status);
        if (parsedName) setFetchedTrainerName(parsedName);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [trainerStatus, localToken, spreadsheetId]);

  // If spreadsheetTitle changes or is loaded, keep activeSheetTitle in sync
  useEffect(() => {
    if (spreadsheetTitle) {
      setActiveSheetTitle(spreadsheetTitle);
      return;
    }
    if (!localToken || !spreadsheetId) return;

    let cancelled = false;
    fetchSpreadsheetTitle(localToken, spreadsheetId)
      .then((title) => {
        if (!cancelled) setActiveSheetTitle(title);
      })
      .catch((err) => {
        console.warn('Could not fetch spreadsheet title:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [spreadsheetTitle, localToken, spreadsheetId]);

  // Load "Campagna Pokerole / ARCHIVE" subfolders whenever localToken or campaignFolderId changes
  const loadCampaignSubfolders = async () => {
    if (!localToken) return;
    setIsLoadingFolders(true);
    setErrorMessage(null);

    try {
      const result = await fetchArchivePlayerFolders(localToken, campaignFolderId);
      setArchiveRootFolder(result.archiveFolder);
      setArchiveSource(result.source);
      setSubfolders(result.folders);

      const matched = findMatchingFolderForTrainer(result.folders, [
        resolvedTrainerName,
        activeSheetTitle
      ]);
      setSelectedFolder(matched);
    } catch (err: any) {
      console.error('Error fetching campaign ARCHIVE subfolders:', err);
      setErrorMessage(
        err.message || 'Errore durante l\'accesso alla cartella Campagna PokeRole / ARCHIVE su Google Drive.'
      );
    } finally {
      setIsLoadingFolders(false);
    }
  };

  useEffect(() => {
    if (localToken) {
      loadCampaignSubfolders();
    }
  }, [localToken, campaignFolderId]);

  // Whenever selectedFolder changes, load its files
  useEffect(() => {
    if (!localToken || !selectedFolder) {
      setFiles([]);
      return;
    }

    const loadFiles = async () => {
      setIsLoadingFiles(true);
      setErrorMessage(null);
      try {
        const folderFiles = await fetchFolderFiles(localToken, selectedFolder.id);
        setFiles(folderFiles);
      } catch (err: any) {
        console.error('Error fetching files in folder:', err);
        setErrorMessage(
          err.message || `Impossibile caricare i file della cartella "${selectedFolder.name}".`
        );
      } finally {
        setIsLoadingFiles(false);
      }
    };

    loadFiles();
  }, [localToken, selectedFolder]);

  // Re-evaluate TRNR folder association when TRNR name, sheet title, or ARCHIVE folders update
  useEffect(() => {
    if (subfolders.length > 0) {
      const matched = findMatchingFolderForTrainer(subfolders, [
        resolvedTrainerName,
        activeSheetTitle
      ]);
      if ((matched?.id || null) !== (selectedFolder?.id || null)) {
        setSelectedFolder(matched);
      }
    } else if (selectedFolder) {
      setSelectedFolder(null);
    }
  }, [resolvedTrainerName, activeSheetTitle, subfolders]);

  // Filtered files
  const filteredFiles = useMemo(() => {
    return files.filter((f) => {
      if (categoryFilter !== 'all' && f.category !== categoryFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return f.name.toLowerCase().includes(q);
      }
      return true;
    });
  }, [files, categoryFilter, searchQuery]);

  // Counts by category
  const counts = useMemo(() => {
    return {
      all: files.length,
      pdf: files.filter((f) => f.category === 'pdf').length,
      image: files.filter((f) => f.category === 'image').length,
      doc: files.filter((f) => f.category === 'doc').length,
    };
  }, [files]);

  // Save custom campaign folder
  const handleSaveCampaignFolder = () => {
    pokelarAudio.playClick();
    if (campaignFolderInput.trim()) {
      setCampaignFolderId(campaignFolderInput.trim());
      setLocalCampaignFolderId(campaignFolderInput.trim());
      setIsEditingCampaignFolder(false);
    }
  };

  const handleResetCampaignFolder = () => {
    pokelarAudio.playClick();
    resetCampaignFolderId();
    setLocalCampaignFolderId(DEFAULT_CAMPAIGN_FOLDER_ID);
    setCampaignFolderInput(DEFAULT_CAMPAIGN_FOLDER_ID);
    setIsEditingCampaignFolder(false);
  };

  // Other players' ARCHIVE folders eligible as copy recipients
  const recipientFolders = useMemo(() => {
    return subfolders.filter((f) => f.id !== selectedFolder?.id);
  }, [subfolders, selectedFolder]);

  const handleOpenCopyModal = (file: DriveArchiveFile) => {
    pokelarAudio.playClick();
    setCopyTargetFile(file);
    setCustomCopyName(file.name);
    setCopyError(null);
    setNeedsWriteAuth(false);
    setSelectedRecipientFolderId((prev) => {
      if (prev && recipientFolders.some((f) => f.id === prev)) return prev;
      return recipientFolders[0]?.id || '';
    });
  };

  const handleReauthorizeDriveWrite = async () => {
    pokelarAudio.playClick();
    setCopyError(null);
    try {
      const result = await googleSignIn(true);
      if (result?.accessToken) {
        setLocalToken(result.accessToken);
        setNeedsWriteAuth(false);
        onAccessTokenRefreshed?.(result.accessToken);
        pokelarAudio.playSuccessChirp();
      }
    } catch (err: any) {
      setCopyError(err?.message || 'Autorizzazione Google Drive annullata o non riuscita.');
    }
  };

  const handleConfirmCopyFile = async () => {
    if (!localToken || !copyTargetFile || !selectedRecipientFolderId) return;
    const recipient = recipientFolders.find((f) => f.id === selectedRecipientFolderId);
    if (!recipient) return;

    setIsCopyingFile(true);
    setCopyError(null);
    setNeedsWriteAuth(false);

    try {
      const finalName = customCopyName.trim() || copyTargetFile.name;
      const copied = await copyDriveFileToFolder(
        localToken,
        copyTargetFile.id,
        recipient.id,
        finalName
      );
      pokelarAudio.playSuccessChirp(true);
      setCopyTargetFile(null);
      setCopySuccessBanner(
        `Copia di "${copied.name}" inviata a 📁 ${recipient.name} (il documento originale rimane nel tuo ARCHIVE).`
      );
      setTimeout(() => setCopySuccessBanner(null), 5500);
    } catch (err: any) {
      pokelarAudio.playFailBeep();
      const driveErr = err as DriveCopyError;
      if (driveErr?.needsWriteScope) {
        setNeedsWriteAuth(true);
      }
      setCopyError(driveErr?.message || 'Impossibile copiare il documento nella cartella selezionata.');
    } finally {
      setIsCopyingFile(false);
    }
  };

  const activeIdentityLabel = resolvedTrainerName || activeSheetTitle || null;
  const archiveTargetLinkId = archiveRootFolder?.id || campaignFolderId;

  return (
    <div className="space-y-3">
      {/* Top Header Bar */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-full bg-amber-600/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
            <FolderArchive className="w-3.5 h-3.5" />
          </div>
          <div>
            <span className="text-xs font-bold text-slate-100 uppercase tracking-wider">Modulo ARCHIVE</span>
            <span className="text-[10px] text-amber-400 font-mono ml-2">Memoria Silph & File Drive</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {localToken && (
            <button
              onClick={() => {
                pokelarAudio.playClick();
                loadCampaignSubfolders();
              }}
              title="Ricarica cartelle e file da Google Drive"
              className="p-1 rounded bg-slate-900 text-amber-400 hover:text-amber-300 border border-slate-800 hover:border-amber-500/40 text-[10px] flex items-center gap-1 font-mono transition-colors"
            >
              <RefreshCw className={`w-3 h-3 ${isLoadingFolders || isLoadingFiles ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Aggiorna</span>
            </button>
          )}

          <button
            onClick={() => {
              pokelarAudio.playClick();
              onBack();
            }}
            className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 text-[10px] flex items-center gap-1 font-mono transition-colors"
          >
            <ArrowLeft className="w-3 h-3" />
            <span>Indietro</span>
          </button>
        </div>
      </div>

      {/* Auth Banner if not authenticated */}
      {!localToken ? (
        <div className="p-4 rounded-xl bg-slate-900/90 border border-amber-500/30 text-center space-y-2.5">
          <div className="w-10 h-10 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 mx-auto">
            <Lock className="w-5 h-5" />
          </div>
          <div className="text-xs font-semibold text-slate-100">
            Modulo ARCHIVE: Autenticazione Google Richiesta
          </div>
          <p className="text-[11px] text-slate-300 max-w-md mx-auto leading-relaxed">
            Per accedere alla tua cartella personale su Google Drive e consultare i file PDF, PNG e le schede di campagna, effettua l'accesso con il tuo account Google.
          </p>
          <div className="text-[10px] text-slate-400 font-mono">
            Percorso Campagna: <strong className="text-amber-300">Campagna PokeRole / ARCHIVE</strong>
          </div>
        </div>
      ) : (
        <>
          {/* Campaign Folder Info Bar */}
          <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-amber-400" />
                <div>
                  <div className="text-xs font-semibold text-slate-100 flex flex-wrap items-center gap-1.5">
                    <span>Archivio Drive:</span>
                    <span className="text-amber-300 font-mono font-bold">
                      {archiveRootFolder ? `Campagna PokeRole / ${archiveRootFolder.name}` : 'Campagna PokeRole'}
                    </span>
                    {campaignFolderId === DEFAULT_CAMPAIGN_FOLDER_ID && (
                      <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-500/30">
                        Predefinita
                      </span>
                    )}
                    {archiveSource === 'archive_subfolder' && archiveRootFolder && (
                      <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-500/30">
                        {subfolders.length} {subfolders.length === 1 ? 'TRNR' : 'TRNR'}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    ID {archiveRootFolder ? 'ARCHIVE' : 'Campagna'}:{' '}
                    <span className="font-mono text-slate-300">{archiveTargetLinkId}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <a
                  href={`https://drive.google.com/drive/folders/${archiveTargetLinkId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2 py-1 rounded bg-slate-850 hover:bg-slate-800 text-slate-300 hover:text-amber-300 border border-slate-750 text-[10px] font-mono flex items-center gap-1 transition-colors"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Apri su Drive</span>
                </a>
                <button
                  onClick={() => {
                    pokelarAudio.playClick();
                    setIsEditingCampaignFolder(!isEditingCampaignFolder);
                  }}
                  className="p-1 rounded bg-slate-850 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-750 text-[10px]"
                  title="Configura URL Cartella Campagna"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Editing Campaign Folder URL modal/collapsible */}
            {isEditingCampaignFolder && (
              <div className="p-2 rounded-lg bg-slate-950 border border-slate-800 space-y-1.5 text-[11px]">
                <div className="font-mono text-slate-300 font-bold uppercase text-[10px]">
                  Link o ID Cartella Campagna Google Drive:
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={campaignFolderInput}
                    onChange={(e) => setCampaignFolderInput(e.target.value)}
                    placeholder="https://drive.google.com/drive/folders/..."
                    className="flex-1 bg-slate-900 border border-slate-750 rounded px-2 py-1 text-slate-200 font-mono text-[10px] focus:outline-none focus:border-amber-500"
                  />
                  <button
                    onClick={handleSaveCampaignFolder}
                    className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold rounded text-[10px] font-mono"
                  >
                    Salva
                  </button>
                  <button
                    onClick={handleResetCampaignFolder}
                    className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded text-[10px] font-mono"
                  >
                    Default
                  </button>
                </div>
              </div>
            )}

            {/* Player Folder Active Status */}
            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className={`w-2 h-2 rounded-full ${
                    selectedFolder ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                  }`}
                />
                <span className="text-[11px] text-slate-300">
                  Cartella TRNR Associata:
                </span>
                {isLoadingFolders ? (
                  <span className="text-xs font-mono text-slate-400">
                    Ricerca sottocartella TRNR in ARCHIVE...
                  </span>
                ) : selectedFolder ? (
                  <span className="text-xs font-mono font-bold text-cyan-300 bg-cyan-950/60 px-2 py-0.5 rounded border border-cyan-500/40 flex items-center gap-1">
                    📁 {selectedFolder.name}
                  </span>
                ) : (
                  <span className="text-xs font-mono text-amber-400">
                    Nessuna sottocartella associata
                  </span>
                )}
                {activeIdentityLabel && (
                  <span className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                    <UserCheck className="w-3 h-3 text-emerald-400" />
                    <span>
                      TRNR: <strong className="text-slate-200">{activeIdentityLabel}</strong>
                    </span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Error display */}
          {errorMessage && (
            <div className="p-2.5 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Copy Success display */}
          {copySuccessBanner && (
            <div className="p-2.5 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-emerald-200 text-xs flex items-center justify-between gap-2 font-mono">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>{copySuccessBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setCopySuccessBanner(null)}
                className="text-emerald-300 hover:text-white px-1 cursor-pointer"
                title="Chiudi avviso"
              >
                ×
              </button>
            </div>
          )}

          {/* Search bar and Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Filter Pills */}
            <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800 text-[10px] font-mono">
              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  setCategoryFilter('all');
                }}
                className={`px-2 py-1 rounded transition-colors ${
                  categoryFilter === 'all'
                    ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Tutti ({counts.all})
              </button>
              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  setCategoryFilter('pdf');
                }}
                className={`px-2 py-1 rounded transition-colors flex items-center gap-1 ${
                  categoryFilter === 'pdf'
                    ? 'bg-rose-500/20 text-rose-300 font-bold border border-rose-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <FileText className="w-3 h-3" />
                PDF ({counts.pdf})
              </button>
              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  setCategoryFilter('image');
                }}
                className={`px-2 py-1 rounded transition-colors flex items-center gap-1 ${
                  categoryFilter === 'image'
                    ? 'bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <ImageIcon className="w-3 h-3" />
                PNG / Img ({counts.image})
              </button>
              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  setCategoryFilter('doc');
                }}
                className={`px-2 py-1 rounded transition-colors flex items-center gap-1 ${
                  categoryFilter === 'doc'
                    ? 'bg-blue-500/20 text-blue-300 font-bold border border-blue-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <File className="w-3 h-3" />
                Doc ({counts.doc})
              </button>
            </div>

            {/* Search input */}
            <div className="relative min-w-[140px] max-w-xs flex-1">
              <Search className="w-3 h-3 text-slate-500 absolute left-2 top-2" />
              <input
                type="text"
                placeholder="Cerca nei file..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-7 pr-2 py-1 text-[11px] text-slate-200 font-mono placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Files List */}
          {isLoadingFolders || isLoadingFiles ? (
            <div className="p-8 text-center space-y-2 bg-slate-900/60 rounded-xl border border-slate-800">
              <RefreshCw className="w-6 h-6 animate-spin text-amber-400 mx-auto" />
              <div className="text-xs font-mono text-slate-300">
                {isLoadingFolders
                  ? 'Ricerca sottocartella TRNR in Campagna PokeRole / ARCHIVE...'
                  : `Caricamento file dalla cartella 📁 ${selectedFolder?.name}...`}
              </div>
            </div>
          ) : !selectedFolder ? (
            <div className="p-8 text-center space-y-2.5 bg-slate-900/60 rounded-xl border border-slate-800">
              <FolderArchive className="w-8 h-8 text-amber-500/70 mx-auto" />
              <div className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                {activeIdentityLabel
                  ? 'Sottocartella TRNR Non Trovata in ARCHIVE'
                  : 'Scheda TRNR Non Collegata'}
              </div>
              <p className="text-[11px] text-slate-400 max-w-md mx-auto leading-relaxed">
                {activeIdentityLabel ? (
                  <>
                    Nessuna sottocartella corrispondente a{' '}
                    <strong className="text-amber-300">{activeIdentityLabel}</strong> è stata trovata dentro{' '}
                    <strong className="text-slate-200">
                      {archiveRootFolder ? `Campagna PokeRole / ${archiveRootFolder.name}` : 'Campagna PokeRole'}
                    </strong>
                    . Verifica che il nome della cartella in Drive corrisponda al nome del TRNR.
                  </>
                ) : (
                  <>
                    Collega il foglio Google Drive della scheda allenatore (<strong className="text-slate-200">TRNR</strong>) per associare automaticamente la tua sottocartella personale dentro{' '}
                    <strong className="text-amber-300">Campagna PokeRole / ARCHIVE</strong>.
                  </>
                )}
              </p>
              <a
                href={`https://drive.google.com/drive/folders/${archiveTargetLinkId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-mono rounded-lg border border-amber-500/30 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Apri {archiveRootFolder ? 'Cartella ARCHIVE' : 'Cartella Campagna'} su Drive</span>
              </a>
            </div>
          ) : filteredFiles.length === 0 ? (
            <div className="p-8 text-center space-y-2.5 bg-slate-900/60 rounded-xl border border-slate-800">
              <FolderArchive className="w-8 h-8 text-slate-600 mx-auto" />
              <div className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                Nessun File Trovato
              </div>
              <p className="text-[11px] text-slate-400 max-w-md mx-auto">
                La cartella <strong className="text-amber-300">📁 {selectedFolder.name}</strong> è al momento vuota.
                I file PDF o PNG inseriti dal Game Master in questa cartella appariranno automaticamente qui.
              </p>
              <a
                href={`https://drive.google.com/drive/folders/${selectedFolder.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-mono rounded-lg border border-amber-500/30 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Apri Cartella su Google Drive</span>
              </a>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {filteredFiles.map((file) => {
                const isPdf = file.category === 'pdf';
                const isImage = file.category === 'image';

                return (
                  <div
                    key={file.id}
                    className="p-2.5 bg-slate-900/90 hover:bg-slate-850 rounded-xl border border-slate-800 hover:border-amber-500/40 transition-all flex flex-col justify-between gap-2 group"
                  >
                    <div className="flex items-start gap-2.5">
                      {/* File Icon / Thumbnail */}
                      <div className="shrink-0 mt-0.5">
                        {isPdf ? (
                          <div className="w-9 h-9 rounded-lg bg-rose-600/20 border border-rose-500/40 flex items-center justify-center text-rose-400">
                            <FileText className="w-5 h-5" />
                          </div>
                        ) : isImage ? (
                          <div className="w-9 h-9 rounded-lg bg-cyan-600/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400 overflow-hidden">
                            {file.thumbnailLink ? (
                              <img
                                src={file.thumbnailLink}
                                alt={file.name}
                                className="w-full h-full object-cover"
                                onError={(e) => {
                                  // Fallback to icon if thumbnail fails
                                  (e.target as HTMLElement).style.display = 'none';
                                }}
                              />
                            ) : (
                              <ImageIcon className="w-5 h-5" />
                            )}
                          </div>
                        ) : (
                          <div className="w-9 h-9 rounded-lg bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400">
                            <File className="w-5 h-5" />
                          </div>
                        )}
                      </div>

                      {/* File Info */}
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-semibold text-slate-100 group-hover:text-amber-300 truncate" title={file.name}>
                          {file.name}
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-slate-400 font-mono mt-0.5">
                          <span className={`px-1 py-0.2 rounded text-[9px] uppercase ${
                            isPdf 
                              ? 'bg-rose-950 text-rose-300 border border-rose-500/30' 
                              : isImage 
                              ? 'bg-cyan-950 text-cyan-300 border border-cyan-500/30'
                              : 'bg-slate-800 text-slate-300'
                          }`}>
                            {isPdf ? 'PDF' : isImage ? 'PNG / IMG' : 'FILE'}
                          </span>
                          <span>{file.size}</span>
                          {file.modifiedTime && (
                            <span className="hidden sm:inline">
                              · {new Date(file.modifiedTime).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Actions row */}
                    <div className="flex items-center justify-end gap-1.5 pt-1.5 border-t border-slate-800/60 flex-wrap">
                      {recipientFolders.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleOpenCopyModal(file)}
                          className="px-2 py-1 rounded bg-cyan-950/70 hover:bg-cyan-900/80 text-cyan-300 border border-cyan-500/40 text-[10px] font-mono flex items-center gap-1 transition-colors cursor-pointer"
                          title="Invia una copia di questo documento a un altro giocatore (resta anche nel tuo ARCHIVE)"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Passa Copia</span>
                        </button>
                      )}

                      <button
                        onClick={() => {
                          pokelarAudio.playClick();
                          setPreviewFile(file);
                        }}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 text-[10px] font-mono flex items-center gap-1 transition-colors cursor-pointer"
                        title="Visualizza anteprima interna PokéLar"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Anteprima</span>
                      </button>

                      {file.webViewLink && (
                        <a
                          href={file.webViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-1 rounded bg-slate-850 hover:bg-slate-800 text-slate-300 hover:text-cyan-300 border border-slate-750 text-[10px] font-mono flex items-center gap-1 transition-colors"
                          title="Apri file su Google Drive"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Apri</span>
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Test Modulo ARCHIVE button */}
          <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
            <div className="text-[10px] font-mono text-slate-400">
              Modulo Nativo PokéLar ARCHIVE · Accesso Sicuro Memoria Interna
            </div>

            <button
              onClick={() => {
                pokelarAudio.playClick();
                if (onLaunchCustomDice) {
                  onLaunchCustomDice('Consultazione Memoria ARCHIVE & Documenti', 4, 'ARCHIVE');
                } else if (onLaunchTest) {
                  onLaunchTest('ARCHIVE');
                }
              }}
              className="px-2.5 py-1 bg-amber-950/80 hover:bg-amber-900/90 text-amber-300 border border-amber-500/40 rounded-lg text-[10px] font-mono flex items-center gap-1.5 transition-colors"
            >
              <Dices className="w-3 h-3 text-amber-400" />
              <span>Test Modulo ARCHIVE (4d6)</span>
            </button>
          </div>
        </>
      )}

      {/* IN-APP PREVIEW MODAL */}
      {previewFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-4xl max-h-[92vh] bg-slate-900 border border-amber-500/50 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-3.5 border-b border-slate-800 bg-slate-950">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
                  {previewFile.category === 'pdf' ? (
                    <FileText className="w-4 h-4 text-rose-400" />
                  ) : previewFile.category === 'image' ? (
                    <ImageIcon className="w-4 h-4 text-cyan-400" />
                  ) : (
                    <File className="w-4 h-4 text-blue-400" />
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
                {recipientFolders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleOpenCopyModal(previewFile)}
                    className="px-2.5 py-1 rounded bg-cyan-950/70 hover:bg-cyan-900/80 text-cyan-300 border border-cyan-500/40 text-xs font-mono flex items-center gap-1 transition-colors cursor-pointer"
                    title="Invia una copia di questo file a un altro giocatore"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Passa Copia</span>
                  </button>
                )}
                {previewFile.webViewLink && (
                  <a
                    href={previewFile.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 text-xs font-mono flex items-center gap-1 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Apri su Drive</span>
                  </a>
                )}
                <button
                  onClick={() => {
                    pokelarAudio.playClick();
                    setPreviewFile(null);
                  }}
                  className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-100 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Content */}
            <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-slate-950/70 min-h-[350px]">
              {previewFile.category === 'image' ? (
                <div className="max-w-full max-h-[70vh] flex items-center justify-center">
                  <img
                    src={`https://lh3.googleusercontent.com/d/${previewFile.id}=s1600`}
                    alt={previewFile.name}
                    className="max-w-full max-h-[70vh] object-contain rounded-lg border border-slate-800 shadow-xl"
                    onError={(e) => {
                      // If high-res direct lh3 link has auth issue, fall back to Drive iframe preview
                      (e.target as HTMLElement).style.display = 'none';
                      const iframe = document.getElementById(`preview-iframe-${previewFile.id}`);
                      if (iframe) iframe.style.display = 'block';
                    }}
                  />
                  <iframe
                    id={`preview-iframe-${previewFile.id}`}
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
                  <div className="text-center text-[10px] text-slate-400 font-mono">
                    Se l'anteprima PDF è bloccata dai cookie di terze parti del browser, usa il tasto "Apri su Drive" in alto a destra.
                  </div>
                </div>
              ) : (
                <div className="text-center space-y-3 p-6">
                  <File className="w-12 h-12 text-slate-500 mx-auto" />
                  <div className="text-sm font-semibold text-slate-200">
                    Anteprima non disponibile direttamente nel terminale
                  </div>
                  <p className="text-xs text-slate-400 max-w-sm">
                    Questo file può essere aperto o visualizzato direttamente su Google Drive.
                  </p>
                  {previewFile.webViewLink && (
                    <a
                      href={previewFile.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold rounded-lg text-xs font-mono transition-colors"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Apri File su Google Drive</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* COPY DOCUMENT TO ANOTHER PLAYER'S ARCHIVE FOLDER MODAL */}
      {copyTargetFile && (() => {
        const selectedRecipient = recipientFolders.find((f) => f.id === selectedRecipientFolderId) || null;
        return (
          <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3">
            <div className="bg-slate-900 border border-cyan-500/50 rounded-2xl max-w-md w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
              {/* Header */}
              <div className="p-3.5 border-b border-slate-800 bg-slate-950 flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shrink-0">
                    <Copy className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold text-slate-100 uppercase tracking-wider font-display truncate">
                      Invia Copia Documento (ARCHIVE)
                    </h3>
                    <p className="text-[10px] text-slate-400 font-mono truncate">
                      Una copia originale resta sempre nella tua cartella
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isCopyingFile}
                  onClick={() => {
                    pokelarAudio.playClick();
                    setCopyTargetFile(null);
                  }}
                  className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-100 flex items-center justify-center cursor-pointer transition-colors disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-4 space-y-3.5 overflow-y-auto">
                {/* Document info */}
                <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1">
                  <div className="text-[10px] font-mono text-slate-400 uppercase">Documento selezionato</div>
                  <div className="text-xs font-bold text-amber-300 break-words">{copyTargetFile.name}</div>
                  <div className="text-[10px] font-mono text-slate-400">
                    Origine: <strong className="text-slate-200">📁 {selectedFolder?.name}</strong> · {copyTargetFile.size}
                  </div>
                </div>

                {/* Reassuring non-destructive notice */}
                <div className="p-2.5 rounded-xl bg-emerald-950/35 border border-emerald-500/35 text-[11px] font-mono text-emerald-200 leading-snug">
                  Il documento <strong>non viene spostato</strong>: verrà creata una nuova copia nella cartella ARCHIVE del destinatario, mantenendo l&apos;originale nella tua cartella.
                </div>

                {/* Optional filename override */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-200 font-mono block">
                    Nome della copia per il destinatario
                  </label>
                  <input
                    type="text"
                    value={customCopyName}
                    onChange={(e) => setCustomCopyName(e.target.value)}
                    disabled={isCopyingFile}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 font-mono focus:outline-none focus:border-cyan-400"
                  />
                </div>

                {/* Recipient folder selector */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-200 font-mono flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Giocatore Destinatario (Cartelle ARCHIVE)</span>
                  </label>

                  {recipientFolders.length === 0 ? (
                    <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-300 font-mono">
                      Nessun&apos;altra cartella giocatore disponibile in ARCHIVE.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                      {recipientFolders.map((folder) => {
                        const isSelected = folder.id === selectedRecipientFolderId;
                        return (
                          <button
                            key={folder.id}
                            type="button"
                            disabled={isCopyingFile}
                            onClick={() => {
                              pokelarAudio.playClick();
                              setSelectedRecipientFolderId(folder.id);
                              setCopyError(null);
                            }}
                            className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 cursor-pointer ${
                              isSelected
                                ? 'bg-cyan-950/60 border-cyan-400 text-slate-100 shadow-sm'
                                : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-300'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xs font-bold truncate">📁 {folder.name}</span>
                            </div>
                            <span
                              className={`w-3.5 h-3.5 rounded-full border shrink-0 ${
                                isSelected ? 'bg-cyan-400 border-cyan-300' : 'border-slate-600'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {copyError && (
                  <div className="p-2.5 rounded-xl bg-rose-950/80 border border-rose-500/50 text-xs text-rose-200 font-mono space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>{copyError}</span>
                    </div>
                    {needsWriteAuth && (
                      <button
                        type="button"
                        onClick={handleReauthorizeDriveWrite}
                        className="w-full py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>Autorizza Scrittura Google Drive</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="p-3.5 border-t border-slate-800 bg-slate-950 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isCopyingFile}
                  onClick={() => {
                    pokelarAudio.playClick();
                    setCopyTargetFile(null);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-mono font-bold cursor-pointer transition-colors disabled:opacity-50"
                >
                  Annulla
                </button>
                <button
                  type="button"
                  disabled={isCopyingFile || !selectedRecipient}
                  onClick={handleConfirmCopyFile}
                  className="px-4 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isCopyingFile ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Copia in corso...</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Invia Copia</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
