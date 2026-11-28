import { useState, useEffect } from 'react';
import {
  X,
  Satellite,
  FileSpreadsheet,
  CheckCircle2,
  ExternalLink,
  AlertTriangle,
  RefreshCw,
  Sparkles,
  ShieldCheck,
  Check,
  Cloud,
  Upload,
  BookOpen,
  Database,
  Download,
  Users,
  ArrowRightLeft
} from 'lucide-react';
import {
  getMasterSpreadsheetId,
  setMasterSpreadsheetId,
  resetMasterSpreadsheetIdToDefault,
  DEFAULT_MASTER_SPREADSHEET_ID,
  DEFAULT_MASTER_SPREADSHEET_URL,
  initializeAllMasterModuleSheets,
  syncAllMasterModulesToFirestore,
  exportEncyclopediasToMasterSheet,
  MASTER_MODULE_DEFINITIONS,
  MASTER_ENCYCLOPEDIA_DEFINITIONS
} from '../services/adminMasterSheet';
import {
  googleSignIn,
  isCurrentUserMaster,
  MASTER_ADMIN_EMAIL
} from '../services/googleAuth';
import {
  checkCloudDbHealth,
  fetchMasterBootstrapFromCloudDb,
  fetchMasterModuleFromCloudDb,
  fetchAllTrainersFromCloudDb,
  assignUserToTrainerInCloudDb,
  importFullMigrationToCloudDb,
  CloudDbHealth
} from '../services/cloudDbClient';
import {
  discoverExistingTrnrSheets,
  buildFullMigrationBundle,
  generateMigrationSqlScript,
  DiscoveredTrnrSheet
} from '../services/migrationBridge';
import { extractSpreadsheetId, SheetItemCatalogEntry } from '../services/googleDrivePokemon';
import { pokelarAudio } from '../utils/audio';

interface MasterAdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  accessToken?: string | null;
  itemCatalog?: SheetItemCatalogEntry[];
  onMasterSheetUpdated?: (sheetId: string | null, freshToken?: string | null) => void;
  onEncyclopediasUpdated?: () => Promise<void> | void;
}

type ModalSectionTab = 'sync' | 'migration' | 'trainers';

export function MasterAdminModal({
  isOpen,
  onClose,
  accessToken,
  itemCatalog = [],
  onMasterSheetUpdated,
  onEncyclopediasUpdated
}: MasterAdminModalProps) {
  const [activeSection, setActiveSection] = useState<ModalSectionTab>('sync');
  const [sheetInput, setSheetInput] = useState<string>('');
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState<boolean>(false);
  const [isExportingEnc, setIsExportingEnc] = useState<boolean>(false);
  const [confirmInitOpen, setConfirmInitOpen] = useState<boolean>(false);
  const [confirmExportEncOpen, setConfirmExportEncOpen] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState<boolean>(false);

  // Cloudways DB Health & Migration State
  const [dbHealth, setDbHealth] = useState<CloudDbHealth | null>(null);
  const [isScanningDrive, setIsScanningDrive] = useState<boolean>(false);
  const [discoveredTrnr, setDiscoveredTrnr] = useState<DiscoveredTrnrSheet[]>([]);
  const [switchToDbOnly, setSwitchToDbOnly] = useState<boolean>(true);
  const [migrationProgress, setMigrationProgress] = useState<string | null>(null);
  const [isMigrating, setIsMigrating] = useState<boolean>(false);

  // Trainers <-> Google Users Management State
  const [dbTrainers, setDbTrainers] = useState<Array<{
    id: number;
    trnr_code: string;
    name: string;
    rank_label: string | null;
    nature: string | null;
    legacy_spreadsheet_id: string | null;
    pokemon_count: number;
    inventory_count: number;
    linked_emails: string | null;
  }>>([]);
  const [dbUsers, setDbUsers] = useState<Array<{
    id: number;
    email: string;
    display_name: string | null;
    role: 'master' | 'trainer';
    trainer_id: number | null;
    last_login_at: string | null;
  }>>([]);
  const [newAssignEmail, setNewAssignEmail] = useState<string>('');
  const [newAssignTrainerId, setNewAssignTrainerId] = useState<string>('');
  const [isLoadingTrainers, setIsLoadingTrainers] = useState<boolean>(false);

  const isMasterAccount = isCurrentUserMaster();

  const refreshHealthAndConfig = async () => {
    const health = await checkCloudDbHealth(true).catch(() => null);
    setDbHealth(health);

    fetchMasterBootstrapFromCloudDb()
      .then((boot) => {
        const remoteId = boot?.campaignConfig?.masterSpreadsheetId;
        if (remoteId) {
          setMasterSpreadsheetId(remoteId);
          setCurrentId(remoteId);
          setSheetInput(`https://docs.google.com/spreadsheets/d/${remoteId}/edit`);
          if (onMasterSheetUpdated) onMasterSheetUpdated(remoteId);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (isOpen) {
      const saved = getMasterSpreadsheetId();
      setCurrentId(saved);
      setSheetInput(
        saved
          ? `https://docs.google.com/spreadsheets/d/${saved}/edit`
          : DEFAULT_MASTER_SPREADSHEET_URL
      );
      setConfirmInitOpen(false);
      setConfirmExportEncOpen(false);
      setStatusMessage(null);
      setMigrationProgress(null);
      refreshHealthAndConfig();
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && activeSection === 'trainers' && isMasterAccount && dbHealth?.dbConnected) {
      loadTrainersDirectory();
    }
  }, [isOpen, activeSection, isMasterAccount, dbHealth?.dbConnected]);

  if (!isOpen) return null;

  const ensureValidToken = async (): Promise<string | null> => {
    if (accessToken) return accessToken;
    const signRes = await googleSignIn(false);
    if (signRes?.accessToken) {
      if (onMasterSheetUpdated) {
        onMasterSheetUpdated(currentId || DEFAULT_MASTER_SPREADSHEET_ID, signRes.accessToken);
      }
      return signRes.accessToken;
    }
    return null;
  };

  const loadTrainersDirectory = async () => {
    setIsLoadingTrainers(true);
    try {
      const data = await fetchAllTrainersFromCloudDb();
      if (data) {
        setDbTrainers(data.trainers);
        setDbUsers(data.users);
      }
    } finally {
      setIsLoadingTrainers(false);
    }
  };

  const verifyOrSyncSheet = async (targetSheetId: string, customPrefix?: string) => {
    setIsSyncingCloud(true);
    try {
      let token = accessToken || null;
      if (isMasterAccount && !token) {
        token = await ensureValidToken();
      }

      if (token) {
        const syncRes = await syncAllMasterModulesToFirestore(token, targetSheetId);
        if (syncRes.sheetReadable) {
          const count = syncRes.syncedModules.length;
          if (isMasterAccount && syncRes.dbSynced) {
            pokelarAudio.playSuccessChirp();
            setStatusMessage(
              `${customPrefix ? customPrefix + ' ' : ''}Sincronizzazione MySQL Cloudways completata (${count} schede salvate: ${syncRes.syncedModules.join(', ') || 'nessuna riga trovata'}).`
            );
            refreshHealthAndConfig();
          } else if (isMasterAccount) {
            pokelarAudio.playClick();
            setStatusMessage(
              `${customPrefix ? customPrefix + ' ' : ''}Foglio Master letto localmente (${count} schede). ${syncRes.dbError ? `Nota DB: ${syncRes.dbError}` : ''}`
            );
          } else {
            pokelarAudio.playSuccessChirp();
            setStatusMessage(
              `${customPrefix ? customPrefix + ' ' : ''}Connessione diretta al Foglio Google Master attiva (${count} moduli caricati).`
            );
          }
          setIsSuccess(true);
          return;
        }

        if (syncRes.errorStatus === 403 || syncRes.errorStatus === 404) {
          const cloudScan = await fetchMasterModuleFromCloudDb('SCAN');
          const cloudDex = await fetchMasterModuleFromCloudDb('DEX');
          if (
            (cloudScan?.tiers && Object.keys(cloudScan.tiers).length > 0) ||
            cloudDex?.dexTarget
          ) {
            pokelarAudio.playSuccessChirp();
            setStatusMessage(
              'Il Foglio Google è privato sul Drive del Master, ma il tuo PokéLar riceve automaticamente tutte le risposte ufficiali dal DB MySQL Cloudways!'
            );
            setIsSuccess(true);
            return;
          }

          pokelarAudio.playFailBeep();
          setStatusMessage(
            isMasterAccount
              ? `Accesso negato al Foglio Google (HTTP ${syncRes.errorStatus}). Verifica che l'account ${MASTER_ADMIN_EMAIL} abbia accesso al file.`
              : `Il Foglio Google del Master è privato (HTTP ${syncRes.errorStatus}) e il DB Cloudways non è ancora stato popolato dal Master (${MASTER_ADMIN_EMAIL}).`
          );
          setIsSuccess(false);
          return;
        }
      }

      const cloudScan = await fetchMasterModuleFromCloudDb('SCAN').catch(() => null);
      if (cloudScan?.tiers && Object.keys(cloudScan.tiers).length > 0) {
        pokelarAudio.playSuccessChirp();
        setStatusMessage(
          `${customPrefix ? customPrefix + ' ' : ''}Connesso automaticamente al DB MySQL Cloudways (agg. ${cloudScan.lastUpdated}).`
        );
        setIsSuccess(true);
      } else {
        setStatusMessage(
          isMasterAccount
            ? 'ID Foglio salvato. Premi "Sincronizza DB per Tutti" oppure usa la scheda "Migrazione Completa DB".'
            : 'Effettua l\'accesso con Google per ricevere automaticamente i dati dal DB MySQL del Master.'
        );
        setIsSuccess(Boolean(currentId));
      }
    } catch (err: any) {
      setStatusMessage(err?.message || 'Errore durante la sincronizzazione del Foglio Master.');
      setIsSuccess(false);
      pokelarAudio.playFailBeep();
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleSaveSheet = async () => {
    pokelarAudio.playClick();
    if (!sheetInput.trim()) {
      const defaultId = resetMasterSpreadsheetIdToDefault();
      setCurrentId(defaultId);
      setSheetInput(DEFAULT_MASTER_SPREADSHEET_URL);
      if (onMasterSheetUpdated) onMasterSheetUpdated(defaultId);
      await verifyOrSyncSheet(defaultId, 'Ripristinato il Foglio Master predefinito.');
      return;
    }

    const clean = extractSpreadsheetId(sheetInput.trim());
    if (!clean) {
      setStatusMessage('URL o ID del foglio non valido.');
      setIsSuccess(false);
      return;
    }

    setMasterSpreadsheetId(clean);
    setCurrentId(clean);
    if (onMasterSheetUpdated) onMasterSheetUpdated(clean);
    await verifyOrSyncSheet(
      clean,
      clean === DEFAULT_MASTER_SPREADSHEET_ID
        ? 'Foglio Master predefinito collegato.'
        : 'Foglio Master personalizzato collegato.'
    );
  };

  const handleResetToDefault = async () => {
    pokelarAudio.playClick();
    const defaultId = resetMasterSpreadsheetIdToDefault();
    setCurrentId(defaultId);
    setSheetInput(DEFAULT_MASTER_SPREADSHEET_URL);
    if (onMasterSheetUpdated) onMasterSheetUpdated(defaultId);
    await verifyOrSyncSheet(defaultId, 'Ripristinato il Foglio Master predefinito.');
  };

  const handleSyncCloudNow = async () => {
    pokelarAudio.playClick();
    const target = currentId || DEFAULT_MASTER_SPREADSHEET_ID;
    const token = await ensureValidToken();
    if (!token) {
      setStatusMessage('Accesso Google annullato o non riuscito. Riprova per sincronizzare il foglio.');
      setIsSuccess(false);
      return;
    }
    setIsSyncingCloud(true);
    try {
      const syncRes = await syncAllMasterModulesToFirestore(token, target);
      if (syncRes.sheetReadable) {
        await onEncyclopediasUpdated?.();
        if (isMasterAccount && syncRes.dbSynced) {
          pokelarAudio.playSuccessChirp();
          setStatusMessage(
            `DB Cloudways aggiornato! ${syncRes.syncedModules.length} schede salvate su MySQL (${syncRes.syncedModules.join(', ')}).`
          );
          setIsSuccess(true);
          refreshHealthAndConfig();
        } else if (isMasterAccount) {
          pokelarAudio.playClick();
          setStatusMessage(
            `Foglio Master letto (${syncRes.syncedModules.length} schede). ${syncRes.dbError || 'Collega il backend PHP Cloudways per salvare su MySQL.'}`
          );
          setIsSuccess(true);
        } else {
          pokelarAudio.playSuccessChirp();
          setStatusMessage(`Dati ricaricati dal Foglio Master (${syncRes.syncedModules.length} schede).`);
          setIsSuccess(true);
        }
      } else {
        await verifyOrSyncSheet(target);
      }
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleScanTrnrDrive = async () => {
    pokelarAudio.playClick();
    setStatusMessage(null);
    const token = await ensureValidToken();
    if (!token) {
      setStatusMessage('Accedi con Google per scansionare i fogli TRNR presenti sul Drive.');
      setIsSuccess(false);
      return;
    }
    setIsScanningDrive(true);
    try {
      const sheets = await discoverExistingTrnrSheets(token, currentId);
      setDiscoveredTrnr(sheets);
      pokelarAudio.playSuccessChirp();
      setStatusMessage(
        `Trovati ${sheets.length} fogli su Drive (${sheets.filter((s) => s.selected).length} preselezionati come schede TRNR). Verifica e avvia la migrazione.`
      );
      setIsSuccess(true);
    } catch (err: any) {
      setStatusMessage(err?.message || 'Errore nella scansione Drive.');
      setIsSuccess(false);
      pokelarAudio.playFailBeep();
    } finally {
      setIsScanningDrive(false);
    }
  };

  const handleRunFullMigration = async (mode: 'push_db' | 'download_sql') => {
    pokelarAudio.playClick();
    setStatusMessage(null);
    const token = await ensureValidToken();
    if (!token) {
      setStatusMessage('Accedi con Google per poter esportare Firestore, Foglio PokéLar e TRNR.');
      setIsSuccess(false);
      return;
    }

    setIsMigrating(true);
    try {
      let trnrList = discoveredTrnr;
      if (trnrList.length === 0) {
        setMigrationProgress('Scansione fogli TRNR su Google Drive...');
        trnrList = await discoverExistingTrnrSheets(token, currentId);
        setDiscoveredTrnr(trnrList);
      }

      const bundle = await buildFullMigrationBundle({
        accessToken: token,
        masterSpreadsheetId: currentId,
        trnrSheets: trnrList,
        switchToDbOnly,
        includeArchiveDocs: true,
        onProgress: (msg) => setMigrationProgress(msg)
      });

      if (mode === 'download_sql') {
        setMigrationProgress('Generazione file .SQL completo...');
        const sqlContent = generateMigrationSqlScript(bundle);
        const blob = new Blob([sqlContent], { type: 'application/sql;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `pokelar_migrazione_${new Date().toISOString().slice(0, 10)}.sql`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);

        pokelarAudio.playSuccessChirp(true);
        setStatusMessage(
          `Dump .SQL esportato! Inclusi: ${bundle.sourcesSummary.firestoreDocsRead} doc Firestore, ${bundle.trainers.length} TRNR completi, ${bundle.archiveDocuments.length} file Archive e tutte le enciclopedie.`
        );
        setIsSuccess(true);
        return;
      }

      setMigrationProgress('Caricamento atomico su database MySQL Cloudways...');
      const importRes = await importFullMigrationToCloudDb(bundle);
      if (!importRes.ok) {
        pokelarAudio.playFailBeep();
        setStatusMessage(importRes.error || 'Migrazione su Cloudways non riuscita.');
        setIsSuccess(false);
        return;
      }

      await onEncyclopediasUpdated?.();
      await refreshHealthAndConfig();
      pokelarAudio.playSuccessChirp(true);
      setStatusMessage(
        `Migrazione completa su MySQL riuscita! Importati ${importRes.trainersCount ?? 0} TRNR, ${importRes.tiersSaved ?? 0} risposte moduli, ${importRes.archiveDocumentsSaved ?? 0} doc Archive. Modalità attiva: ${importRes.dataMode}.`
      );
      setIsSuccess(true);
    } catch (err: any) {
      setStatusMessage(err?.message || 'Errore durante la migrazione completa.');
      setIsSuccess(false);
      pokelarAudio.playFailBeep();
    } finally {
      setIsMigrating(false);
      setMigrationProgress(null);
    }
  };

  const handleAssignUserToTrainer = async () => {
    if (!newAssignEmail.trim()) return;
    pokelarAudio.playClick();
    const res = await assignUserToTrainerInCloudDb(
      newAssignEmail.trim(),
      newAssignTrainerId ? Number(newAssignTrainerId) : null
    );
    if (res.ok) {
      pokelarAudio.playSuccessChirp();
      setNewAssignEmail('');
      setStatusMessage('Associazione account Google <-> TRNR salvata su MySQL!');
      setIsSuccess(true);
      await loadTrainersDirectory();
    } else {
      pokelarAudio.playFailBeep();
      setStatusMessage(res.error || 'Errore durante l\'associazione.');
      setIsSuccess(false);
    }
  };

  const executeInitializeSheets = async () => {
    setConfirmInitOpen(false);
    if (!currentId) {
      setStatusMessage('Collega prima un ID o URL di Google Spreadsheet valido.');
      setIsSuccess(false);
      return;
    }

    const token = await ensureValidToken();
    if (!token) {
      setStatusMessage('Accedi con Google per poter creare o verificare le schede nel foglio.');
      setIsSuccess(false);
      return;
    }

    setIsInitializing(true);
    setStatusMessage(null);
    pokelarAudio.playClick();

    try {
      const result = await initializeAllMasterModuleSheets(token, currentId);
      pokelarAudio.playSuccessChirp();
      const createdNote =
        result.created.length > 0
          ? `Create ${result.created.length} nuove schede (${result.created.join(', ')}). `
          : 'Tutte le 10 schede esistevano già. ';
      setStatusMessage(`${createdNote}Risposte sincronizzate con il server!`);
      setIsSuccess(true);
    } catch (err: any) {
      console.error('Error initializing master sheets:', err);
      setStatusMessage(err.message || 'Errore durante la creazione delle schede nel foglio.');
      setIsSuccess(false);
      pokelarAudio.playFailBeep();
    } finally {
      setIsInitializing(false);
    }
  };

  const executeExportEncyclopedias = async (overwriteExisting: boolean) => {
    setConfirmExportEncOpen(false);
    if (!currentId) {
      setStatusMessage('Collega prima un ID o URL di Google Spreadsheet valido.');
      setIsSuccess(false);
      return;
    }

    const token = await ensureValidToken();
    if (!token) {
      setStatusMessage('Accedi con Google per poter trasferire i database nel Foglio Master.');
      setIsSuccess(false);
      return;
    }

    setIsExportingEnc(true);
    setStatusMessage(null);
    pokelarAudio.playClick();

    try {
      const result = await exportEncyclopediasToMasterSheet(token, currentId, {
        itemCatalog,
        overwriteExisting
      });
      await onEncyclopediasUpdated?.();
      pokelarAudio.playSuccessChirp();

      const exportedSummary =
        result.exported.length > 0
          ? result.exported.map((e) => `${e.tabName} (${e.count})`).join(', ')
          : 'nessuna scheda aggiornata';
      const skippedNote =
        result.skipped.length > 0
          ? ` Schede già popolate mantenute invariate: ${result.skipped.join(', ')}.`
          : '';

      setStatusMessage(
        `Database trasferito sul Foglio Google Master! Trasferite: ${exportedSummary}.${skippedNote}`
      );
      setIsSuccess(true);
    } catch (err: any) {
      console.error('Error exporting encyclopedias to master sheet:', err);
      setStatusMessage(err?.message || 'Errore durante il trasferimento del DB nel Foglio Master.');
      setIsSuccess(false);
      pokelarAudio.playFailBeep();
    } finally {
      setIsExportingEnc(false);
    }
  };

  const moduleList = Object.values(MASTER_MODULE_DEFINITIONS);
  const encyclopediaList = Object.values(MASTER_ENCYCLOPEDIA_DEFINITIONS);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
      <div className="relative w-full max-w-3xl bg-slate-900 border border-cyan-500/40 rounded-2xl shadow-[0_0_40px_rgba(6,182,212,0.25)] overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-800 bg-slate-950/90">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-950 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
              <Satellite className="w-4 h-4 animate-pulse" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-100 flex items-center gap-2 flex-wrap">
                <span>Console Amministrazione Master &amp; DB Cloudways</span>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                    isMasterAccount
                      ? 'bg-emerald-950 text-emerald-300 border-emerald-500/30'
                      : 'bg-cyan-950 text-cyan-300 border-cyan-500/30'
                  }`}
                >
                  {isMasterAccount ? 'Account Master Attivo' : 'Connessione Giocatore'}
                </span>
              </h2>
              <p className="text-[11px] text-slate-400 font-mono">
                {dbHealth?.dbConnected
                  ? `MySQL Cloudways Connesso (${dbHealth.dataMode === 'db_only' ? 'Modalità 100% DB' : 'Ibrido Drive + DB'})`
                  : 'Modalità Anteprima / Google Sheets (Collega PHP+MySQL su Cloudways)'}
              </p>
            </div>
          </div>

          <button
            onClick={() => {
              pokelarAudio.playClick();
              onClose();
            }}
            className="p-1 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        {isMasterAccount && (
          <div className="flex items-center gap-1 px-4 pt-3 pb-2 bg-slate-950/60 border-b border-slate-800 font-mono text-xs overflow-x-auto">
            <button
              onClick={() => setActiveSection('sync')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeSection === 'sync'
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-bold'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
              }`}
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>Foglio Master &amp; Sync</span>
            </button>
            <button
              onClick={() => setActiveSection('migration')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeSection === 'migration'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>Migrazione Completa (Firestore + TRNR)</span>
            </button>
            <button
              onClick={() => setActiveSection('trainers')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                activeSection === 'trainers'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>TRNR &amp; Account Google</span>
            </button>
          </div>
        )}

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 text-xs font-sans">
          {/* DB Status Strip */}
          <div className="p-3 rounded-xl bg-slate-950/90 border border-slate-800 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
            <div className="flex items-center gap-2">
              <Database className={`w-4 h-4 ${dbHealth?.dbConnected ? 'text-emerald-400' : 'text-amber-400'}`} />
              {dbHealth?.dbConnected ? (
                <span className="text-emerald-300 font-semibold">
                  DB Cloudways MySQL Attivo · {dbHealth.counts.pokemon_species ?? 0} Specie · {dbHealth.counts.items ?? 0} Oggetti · {dbHealth.counts.moves ?? 0} Mosse · {dbHealth.counts.trainers ?? 0} TRNR
                </span>
              ) : (
                <span className="text-amber-300">
                  Backend PHP/MySQL non ancora rilevato su questo URL (puoi già esportare il file .SQL dalla scheda Migrazione)
                </span>
              )}
            </div>
            <button
              onClick={refreshHealthAndConfig}
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] cursor-pointer"
            >
              Verifica DB
            </button>
          </div>

          {/* Status Message */}
          {statusMessage && (
            <div
              className={`p-2.5 rounded-xl border text-xs font-mono flex items-center gap-2 ${
                isSuccess
                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                  : 'bg-rose-950/60 border-rose-500/40 text-rose-300'
              }`}
            >
              {isSuccess ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{statusMessage}</span>
            </div>
          )}

          {/* TAB 1: SYNC MASTER */}
          {activeSection === 'sync' && (
            <>
              <div className="p-3 bg-cyan-950/30 rounded-xl border border-cyan-500/20 text-slate-300 leading-relaxed space-y-1.5">
                <p className="font-semibold text-cyan-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-cyan-400" />
                  Database Proprietario MySQL Cloudways (Zero Limiti di Quota):
                </p>
                <p className="text-[11px] text-slate-400">
                  Tutte le risposte dei moduli, il target DEX e le 5 enciclopedie (Strumenti, Magazzino Silph, Mensa, Mosse, Abilità) vengono salvate direttamente su MySQL senza dipendere da Firestore.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-mono text-[11px] font-bold text-slate-300 uppercase tracking-wider block">
                    Link o ID del Foglio Google Master:
                  </label>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30">
                    {currentId === DEFAULT_MASTER_SPREADSHEET_ID ? 'Predefinito: Progetto Argento' : 'Personalizzato'}
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={sheetInput}
                    onChange={(e) => setSheetInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/.../edit oppure ID foglio"
                    className="flex-1 px-3 py-2 bg-slate-950 rounded-xl border border-slate-700 text-slate-100 placeholder:text-slate-600 font-mono text-xs focus:outline-none focus:border-cyan-500"
                  />
                  <div className="flex gap-2 shrink-0">
                    <button
                      onClick={handleSaveSheet}
                      disabled={isSyncingCloud}
                      className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-xl flex items-center gap-1.5 transition-all shadow-md shrink-0 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>{isSyncingCloud ? 'Verifica...' : 'Salva'}</span>
                    </button>
                    {currentId !== DEFAULT_MASTER_SPREADSHEET_ID && (
                      <button
                        onClick={handleResetToDefault}
                        disabled={isSyncingCloud}
                        className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-mono rounded-xl flex items-center gap-1.5 transition-all border border-slate-700 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Default</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <button
                onClick={handleSyncCloudNow}
                disabled={isSyncingCloud}
                className="w-full p-3 rounded-xl bg-emerald-950/50 hover:bg-emerald-900/50 border border-emerald-500/40 text-emerald-200 flex items-center justify-between transition-colors font-mono text-xs cursor-pointer disabled:opacity-50"
              >
                <span className="flex items-center gap-2 font-bold">
                  <Cloud className="w-4 h-4 text-emerald-400" />
                  <span>
                    {isSyncingCloud
                      ? 'Sincronizzazione in corso...'
                      : isMasterAccount
                        ? 'Sincronizza DB MySQL per Tutti i Giocatori (Moduli + Enciclopedie)'
                        : 'Aggiorna Risposte Master dal Server'}
                  </span>
                </span>
                <RefreshCw className={`w-4 h-4 text-emerald-400 ${isSyncingCloud ? 'animate-spin' : ''}`} />
              </button>

              {confirmInitOpen && (
                <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-200 space-y-2 font-mono text-[11px]">
                  <p>Confermi di voler creare eventuali schede modulo mancanti nel Foglio Google?</p>
                  <div className="flex items-center justify-end gap-2">
                    <button onClick={() => setConfirmInitOpen(false)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer">
                      Annulla
                    </button>
                    <button onClick={executeInitializeSheets} className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold cursor-pointer">
                      Conferma
                    </button>
                  </div>
                </div>
              )}

              {confirmExportEncOpen && (
                <div className="p-3 rounded-xl bg-cyan-950/60 border border-cyan-500/40 text-cyan-100 space-y-2.5 font-mono text-[11px]">
                  <p>Vuoi trasferire i database dell&apos;app nelle schede del Foglio Google Master?</p>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button onClick={() => setConfirmExportEncOpen(false)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer">
                      Annulla
                    </button>
                    <button onClick={() => executeExportEncyclopedias(false)} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-slate-950 font-bold cursor-pointer">
                      Popola solo schede vuote
                    </button>
                    <button onClick={() => executeExportEncyclopedias(true)} className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold cursor-pointer">
                      Sovrascrivi e trasferisci tutto
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {currentId && (
                  <a
                    href={`https://docs.google.com/spreadsheets/d/${currentId}/edit`}
                    target="_blank"
                    rel="noreferrer"
                    className="p-2.5 rounded-xl bg-slate-950 hover:bg-slate-850 border border-slate-800 text-cyan-300 flex items-center justify-between transition-colors font-mono text-[11px]"
                  >
                    <span className="flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4 text-cyan-400" />
                      <span>Apri Foglio Master su Google</span>
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                  </a>
                )}

                <button
                  onClick={() => {
                    pokelarAudio.playClick();
                    setConfirmExportEncOpen(false);
                    setConfirmInitOpen(true);
                  }}
                  disabled={isInitializing || !currentId}
                  className="p-2.5 rounded-xl bg-slate-950 border border-cyan-500/30 text-cyan-400 flex items-center justify-between transition-colors font-mono text-[11px] disabled:opacity-40 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-cyan-400" />
                    <span>{isInitializing ? 'Generazione...' : 'Inizializza le 10 Schede Moduli'}</span>
                  </span>
                  <RefreshCw className={`w-3.5 h-3.5 ${isInitializing ? 'animate-spin' : ''}`} />
                </button>
              </div>

              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  setConfirmInitOpen(false);
                  setConfirmExportEncOpen(true);
                }}
                disabled={isExportingEnc || !currentId}
                className="w-full p-2.5 rounded-xl bg-amber-950/40 hover:bg-amber-900/40 border border-amber-500/40 text-amber-200 flex items-center justify-between transition-colors font-mono text-[11px] disabled:opacity-40 cursor-pointer"
              >
                <span className="flex items-center gap-2 font-bold">
                  <Upload className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    {isExportingEnc
                      ? 'Trasferimento in corso...'
                      : 'Trasferisci DB Enciclopedie & Magazzino nel Foglio Master'}
                  </span>
                </span>
                <BookOpen className={`w-4 h-4 text-amber-400 shrink-0 ${isExportingEnc ? 'animate-pulse' : ''}`} />
              </button>

              <div className="space-y-1.5 pt-1">
                <div className="font-mono text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                  <span>Moduli &amp; Enciclopedie Sincronizzate:</span>
                  <span className="text-cyan-400 text-[10px]">{moduleList.length} Moduli · {encyclopediaList.length} Cataloghi</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[10px] font-mono">
                  {encyclopediaList.map((enc) => (
                    <div key={enc.id} className="p-2 rounded-lg bg-slate-950 border border-amber-500/20">
                      <span className="font-bold text-amber-200 block truncate">{enc.tabName}</span>
                      <span className="text-[9px] text-slate-500 block truncate">{enc.id}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* TAB 2: FULL MIGRATION (FIRESTORE + MASTER SHEET + ALL TRNR DRIVE) */}
          {activeSection === 'migration' && isMasterAccount && (
            <div className="space-y-4">
              <div className="p-3 bg-emerald-950/30 rounded-xl border border-emerald-500/30 text-slate-300 space-y-1.5">
                <p className="font-semibold text-emerald-300 flex items-center gap-1.5">
                  <Database className="w-4 h-4 text-emerald-400" />
                  Esportazione &amp; Migrazione Automatica Completa (Zero Dati Persi)
                </p>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Legge in un solo passaggio i dati già salvati su <strong>Firestore</strong>, li fonde con il <strong>Foglio Google PokéLar</strong> e importa tutti i <strong>TRNR esistenti su Drive</strong> (attributi, skill, squadre Pokémon, mosse, abilità, borsa, Pokédex, moduli e documenti ARCHIVE) nelle 21 tabelle MySQL.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  onClick={handleScanTrnrDrive}
                  disabled={isScanningDrive || isMigrating}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-cyan-500/40 text-cyan-300 font-mono text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isScanningDrive ? 'animate-spin' : ''}`} />
                  <span>{isScanningDrive ? 'Scansione Drive...' : '1. Scansiona Fogli TRNR su Drive'}</span>
                </button>

                <label className="flex items-center gap-2 font-mono text-[11px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={switchToDbOnly}
                    onChange={(e) => setSwitchToDbOnly(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-950 text-emerald-500"
                  />
                  <span>Attiva modalità 100% DB dopo l&apos;importazione</span>
                </label>
              </div>

              {discoveredTrnr.length > 0 && (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  <div className="text-[11px] font-mono font-bold text-slate-400 uppercase">
                    Fogli Drive rilevati ({discoveredTrnr.filter((d) => d.selected).length} selezionati):
                  </div>
                  {discoveredTrnr.map((item, idx) => (
                    <div
                      key={item.spreadsheetId}
                      className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center gap-2"
                    >
                      <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={(e) => {
                            const next = [...discoveredTrnr];
                            next[idx] = { ...item, selected: e.target.checked };
                            setDiscoveredTrnr(next);
                          }}
                          className="rounded border-slate-600 bg-slate-900 text-emerald-500"
                        />
                        <span className="font-mono text-xs text-slate-200 truncate font-semibold">
                          {item.spreadsheetTitle}
                        </span>
                      </label>
                      <input
                        type="email"
                        value={item.assignedEmail}
                        onChange={(e) => {
                          const next = [...discoveredTrnr];
                          next[idx] = { ...item, assignedEmail: e.target.value };
                          setDiscoveredTrnr(next);
                        }}
                        placeholder="Email Google giocatore (opzionale)"
                        className="sm:w-56 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 placeholder:text-slate-600 font-mono text-[11px]"
                      />
                    </div>
                  ))}
                </div>
              )}

              {migrationProgress && (
                <div className="p-2.5 rounded-xl bg-cyan-950/60 border border-cyan-500/40 text-cyan-200 font-mono text-xs flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-cyan-400 animate-spin shrink-0" />
                  <span>{migrationProgress}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  onClick={() => handleRunFullMigration('push_db')}
                  disabled={isMigrating || !dbHealth?.dbConnected}
                  className="p-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-slate-950 font-mono text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Database className="w-4 h-4" />
                  <span>{isMigrating ? 'Migrazione in corso...' : '2A. Migra Tutto su MySQL Cloudways'}</span>
                </button>

                <button
                  onClick={() => handleRunFullMigration('download_sql')}
                  disabled={isMigrating}
                  className="p-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-mono text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-45"
                >
                  <Download className="w-4 h-4 text-amber-400" />
                  <span>2B. Scarica Export Completo (.SQL)</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: TRAINERS <-> GOOGLE ACCOUNTS */}
          {activeSection === 'trainers' && isMasterAccount && (
            <div className="space-y-4">
              <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/30 text-slate-300 space-y-2">
                <p className="font-semibold text-amber-300 flex items-center gap-1.5">
                  <ArrowRightLeft className="w-4 h-4 text-amber-400" />
                  Associazione Diretta Account Google &lt;-&gt; TRNR su MySQL
                </p>
                <p className="text-[11px] text-slate-400">
                  Associa l&apos;email Google di ogni giocatore al suo TRNR su database: al login Google riceverà subito squadra, borsa, moduli e Pokédex senza dover selezionare fogli Drive.
                </p>

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="email"
                    value={newAssignEmail}
                    onChange={(e) => setNewAssignEmail(e.target.value)}
                    placeholder="Email Google del giocatore"
                    className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 font-mono text-xs"
                  />
                  <select
                    value={newAssignTrainerId}
                    onChange={(e) => setNewAssignTrainerId(e.target.value)}
                    className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 font-mono text-xs"
                  >
                    <option value="">-- Seleziona TRNR --</option>
                    {dbTrainers.map((t) => (
                      <option key={t.id} value={String(t.id)}>
                        {t.name} ({t.trnr_code})
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={handleAssignUserToTrainer}
                    disabled={!dbHealth?.dbConnected}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold font-mono text-xs cursor-pointer"
                  >
                    Collega
                  </button>
                </div>
              </div>

              {isLoadingTrainers ? (
                <div className="text-center py-6 font-mono text-xs text-slate-400">Caricamento TRNR da MySQL...</div>
              ) : dbTrainers.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-center font-mono text-xs text-slate-400">
                  Nessun TRNR ancora importato su MySQL. Esegui prima la Migrazione Completa.
                </div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {dbTrainers.map((t) => (
                    <div
                      key={t.id}
                      className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2 font-mono text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-100">
                          {t.name} <span className="text-cyan-400 text-[10px]">[{t.trnr_code}]</span>
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {t.pokemon_count} Pokémon · {t.inventory_count} oggetti in Borsa
                          {t.rank_label ? ` · ${t.rank_label}` : ''}
                        </div>
                      </div>
                      <div className="text-right">
                        {t.linked_emails ? (
                          <span className="px-2 py-1 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30 text-[10px]">
                            {t.linked_emails}
                          </span>
                        ) : (
                          <span className="px-2 py-1 rounded bg-slate-900 text-slate-500 border border-slate-800 text-[10px]">
                            Nessuna email associata
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {dbUsers.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="font-mono text-[10px] font-bold text-slate-400 uppercase">
                    Utenti Google Registrati ({dbUsers.length}):
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono text-[10px]">
                    {dbUsers.map((u) => (
                      <div key={u.id} className="p-2 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between">
                        <span className="truncate text-slate-200">{u.email}</span>
                        <span className={`px-1.5 py-0.5 rounded ${u.role === 'master' ? 'bg-emerald-950 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}>
                          {u.role}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3 border-t border-slate-800 bg-slate-950 flex items-center justify-between text-[11px] font-mono text-slate-400">
          <span>
            Stato:{' '}
            {dbHealth?.dbConnected ? (
              <span className="text-emerald-400 font-bold">
                Cloudways MySQL Connesso ({dbHealth.dataMode})
              </span>
            ) : currentId ? (
              <span className="text-cyan-400 font-bold">Foglio Master Attivo (Progetto Argento)</span>
            ) : (
              'Modalità Locale Campagna'
            )}
          </span>
          <button
            onClick={() => {
              pokelarAudio.playClick();
              onClose();
            }}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold rounded-lg transition-colors cursor-pointer"
          >
            Chiudi
          </button>
        </div>
      </div>
    </div>
  );
}
