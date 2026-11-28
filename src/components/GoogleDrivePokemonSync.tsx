import { useState, useEffect } from 'react';
import { 
  AuthUser,
  googleSignIn, 
  logout, 
  initAuth, 
  getAccessToken,
  renewGoogleAccessToken,
  subscribeAccessToken
} from '../services/googleAuth';
import { 
  listDriveSpreadsheets, 
  fetchPokemonFromSheet, 
  extractSpreadsheetId,
  parseAllPokemonFromSheet,
  parseCsvToGrid,
  DEFAULT_RPG_SQUAD,
  DEFAULT_POKEDEX_ENTRIES,
  DriveSpreadsheetFile, 
  DriveFetchResult, 
  PokemonMember,
  PokedexEntry,
  PokelarSheetConfig,
  BorsaItem,
  SheetItemCatalogEntry,
  create1025PokedexSheetInSpreadsheet,
  TrainerStatus
} from '../services/googleDrivePokemon';
import { 
  FolderSync, 
  RotateCw, 
  FileSpreadsheet, 
  CheckCircle2, 
  AlertTriangle, 
  LogOut, 
  HelpCircle, 
  Sparkles,
  Link,
  ShieldCheck,
  Check,
  FileText,
  BookOpen
} from 'lucide-react';
import { pokelarAudio } from '../utils/audio';

interface GoogleDrivePokemonSyncProps {
  onPokemonLoaded: (
    members: PokemonMember[], 
    fileInfo?: { name: string; time: string },
    pokedex?: PokedexEntry[],
    spreadsheetId?: string,
    token?: string,
    pokelarConfig?: PokelarSheetConfig,
    borsaItems?: BorsaItem[],
    isBorsaFromSheet?: boolean,
    itemCatalog?: SheetItemCatalogEntry[],
    trainerStatus?: TrainerStatus
  ) => void;
  activePokemonCount: number;
}

export function GoogleDrivePokemonSync({
  onPokemonLoaded,
  activePokemonCount
}: GoogleDrivePokemonSyncProps) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [isLoadingSheet, setIsLoadingSheet] = useState(false);
  const [driveFiles, setDriveFiles] = useState<DriveSpreadsheetFile[]>([]);
  const [selectedSpreadsheetId, setSelectedSpreadsheetId] = useState<string>(
    () => localStorage.getItem('pokelar_spreadsheet_id') || ''
  );
  const [manualInput, setManualInput] = useState<string>(
    () => localStorage.getItem('pokelar_spreadsheet_id') || ''
  );
  const [csvPasteInput, setCsvPasteInput] = useState<string>('');
  const [inputMode, setInputMode] = useState<'link' | 'drive' | 'csv'>('drive');
  const [syncResult, setSyncResult] = useState<DriveFetchResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showFormatGuide, setShowFormatGuide] = useState(false);

  // Initialize Auth listener & subscribe to live token renewals
  useEffect(() => {
    const unsubscribeAuth = initAuth(
      (currentUser, currentToken) => {
        setUser(currentUser);
        setToken(currentToken);
        if (currentToken) {
          loadDriveFiles(currentToken);
        }
      },
      () => {
        setUser(null);
        setToken(null);
      }
    );

    const unsubscribeToken = subscribeAccessToken((freshToken) => {
      setToken(freshToken);
      if (freshToken) {
        loadDriveFiles(freshToken);
      }
    });

    return () => {
      unsubscribeAuth();
      unsubscribeToken();
    };
  }, []);

  // Load files from Google Drive
  const loadDriveFiles = async (authToken: string) => {
    setIsLoadingFiles(true);
    setErrorMessage(null);
    try {
      const files = await listDriveSpreadsheets(authToken);
      setDriveFiles(files);
      if (files.length > 0) {
        setInputMode('drive');
        if (!selectedSpreadsheetId) {
          setSelectedSpreadsheetId(files[0].id);
        }
      } else {
        setInputMode('link');
      }
    } catch (err: any) {
      console.warn('Listing files notice:', err.message);
      // If listing had scope error, keep error message so user can re-consent
      setErrorMessage(err.message || 'Errore nel recupero file da Google Drive');
      setInputMode('link');
    } finally {
      setIsLoadingFiles(false);
    }
  };

  const handleSignIn = async (forceConsent: boolean = false) => {
    setIsAuthenticating(true);
    setErrorMessage(null);
    pokelarAudio.playClick();
    try {
      if (!forceConsent && user) {
        const renewed = await renewGoogleAccessToken();
        if (renewed) {
          setToken(renewed);
          await loadDriveFiles(renewed);
          return;
        }
      }
      const result = await googleSignIn(forceConsent);
      if (result) {
        setUser(result.user);
        setToken(result.accessToken);
        await loadDriveFiles(result.accessToken);
      }
    } catch (err: any) {
      console.error('Sign in failed:', err);
      setErrorMessage(err.message || 'Accesso Google fallito');
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleSignOut = async () => {
    pokelarAudio.playClick();
    await logout();
    setUser(null);
    setToken(null);
    setDriveFiles([]);
    setSyncResult(null);
  };

  // Sync Pokémon from PKMN sheet
  const handleSyncSheet = async (overrideTarget?: string) => {
    const rawTarget = overrideTarget || (inputMode === 'drive' ? selectedSpreadsheetId : manualInput);

    if (!rawTarget || !rawTarget.trim()) {
      setErrorMessage('Inserisci o seleziona un file Google Spreadsheet valido.');
      return;
    }

    let authToken = token;
    if (!authToken) {
      authToken = await getAccessToken(true);
      if (authToken) {
        setToken(authToken);
      }
    }

    if (!authToken) {
      setErrorMessage('Sessione Google in attesa di rinnovo. Premi "Ripristina Connessione Drive" qui sopra.');
      return;
    }

    setIsLoadingSheet(true);
    setErrorMessage(null);
    pokelarAudio.playClick();

    try {
      const result = await fetchPokemonFromSheet(authToken, rawTarget);
      setSyncResult(result);
      const cleanSpreadsheetId = extractSpreadsheetId(rawTarget);
      onPokemonLoaded(
        result.members, 
        {
          name: `${result.spreadsheetName} [${result.sheetName}]`,
          time: result.lastUpdated
        },
        result.pokedexEntries,
        cleanSpreadsheetId,
        authToken,
        result.pokelarConfig,
        result.borsaItems,
        result.isBorsaFromSheet,
        result.itemCatalog,
        result.trainerStatus
      );
      pokelarAudio.playSuccessChirp();
    } catch (err: any) {
      console.error('Error fetching sheet PKMN:', err);
      setErrorMessage(err.message || 'Errore nel caricamento del foglio PKMN');
      pokelarAudio.playFailBeep();
    } finally {
      setIsLoadingSheet(false);
    }
  };

  // Parse CSV text directly
  const handleParseCsv = () => {
    if (!csvPasteInput.trim()) {
      setErrorMessage('Inserisci o incolla le righe CSV del foglio PKMN.');
      return;
    }
    try {
      const grid = parseCsvToGrid(csvPasteInput);
      const members = parseAllPokemonFromSheet(grid);
      if (members.length === 0) {
        throw new Error('Nessun Pokémon valido identificato nel testo incollato. Assicurati che contenga le righe del foglio con NICKNAME e SPECIES.');
      }
      pokelarAudio.playSuccessChirp();
      onPokemonLoaded(members, {
        name: 'Foglio PKMN (Importazione CSV)',
        time: 'Adesso'
      });
      setSyncResult({
        spreadsheetName: 'Scheda Allenatore (CSV Incollato)',
        sheetName: 'PKMN',
        members,
        rawRowsCount: grid.length,
        lastUpdated: 'Adesso'
      });
      setErrorMessage(null);
    } catch (err: any) {
      setErrorMessage(err.message || 'Errore durante la lettura del CSV.');
    }
  };

  const isScopeError = errorMessage && (
    errorMessage.toLowerCase().includes('insufficient') ||
    errorMessage.toLowerCase().includes('permessi') ||
    errorMessage.toLowerCase().includes('scopes') ||
    errorMessage.toLowerCase().includes('403')
  );

  const [isCreatingPokedexSheet, setIsCreatingPokedexSheet] = useState(false);
  const [pokedexCreatedSuccess, setPokedexCreatedSuccess] = useState<string | null>(null);

  const handleCreatePokedexSheet = async () => {
    const rawTarget = inputMode === 'drive' ? selectedSpreadsheetId : manualInput;
    const targetId = rawTarget ? extractSpreadsheetId(rawTarget) : null;
    if (!targetId || !token) {
      setErrorMessage('Collega o seleziona prima un foglio di calcolo Google.');
      return;
    }
    setIsCreatingPokedexSheet(true);
    setPokedexCreatedSuccess(null);
    setErrorMessage(null);
    pokelarAudio.playClick();
    try {
      const ok = await create1025PokedexSheetInSpreadsheet(token, targetId);
      if (ok) {
        pokelarAudio.playSuccessChirp();
        setPokedexCreatedSuccess(
          'Scheda "POKEDEX" creata con successo nel tuo foglio! (Col A vuota, Gen 1: B-E, Gen 2: G-J, Gen 3: L-O, Gen 4: Q-T, Gen 5: V-Y, Gen 6: AA-AD, Gen 7: AF-AI, Gen 8: AK-AN, Gen 9: AP-AS con tutti i 1025 Pokémon)'
        );
        await handleSyncSheet();
      } else {
        pokelarAudio.playFailBeep();
        setErrorMessage('Impossibile creare la scheda Pokédex nel foglio Google.');
      }
    } catch (e: any) {
      pokelarAudio.playFailBeep();
      setErrorMessage(e.message || 'Errore nella creazione della scheda Pokédex.');
    } finally {
      setIsCreatingPokedexSheet(false);
    }
  };

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-100 font-display flex items-center gap-2">
              Sincronizzazione Squadra Pokémon da Google Drive
            </h3>
            <p className="text-xs text-slate-400">
              Legge le caratteristiche dei Pokémon in tuo possesso dal foglio nominato <span className="font-mono text-cyan-300 font-semibold">PKMN</span>.
            </p>
          </div>
        </div>

        {/* User state badge / sign-in action */}
        {user ? (
          <div className="flex items-center gap-2 text-xs">
            <div className="text-right">
              <span className="text-slate-200 font-medium block truncate max-w-[150px]">{user.displayName || user.email}</span>
              <span className={`text-[10px] font-mono ${token ? 'text-emerald-400' : 'text-amber-400'}`}>
                {token ? 'Drive Attivo' : 'Sessione Salvata'}
              </span>
            </div>
            <button
              data-skip-auto-renew="true"
              onClick={handleSignOut}
              title="Disconnetti"
              className="p-1.5 text-slate-400 hover:text-rose-400 rounded-lg bg-slate-800 hover:bg-slate-750 border border-slate-700 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : null}
      </div>

      {/* Main Content Area */}
      {!user ? (
        <div className="p-6 bg-slate-950/60 rounded-xl border border-slate-800 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center text-cyan-400">
            <FolderSync className="w-6 h-6 animate-pulse" />
          </div>

          <div className="space-y-1 max-w-md mx-auto">
            <h4 className="text-sm font-semibold text-slate-100">
              Collega il tuo account Google per caricare la squadra
            </h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              Il PokéLar accederà in sola lettura ai tuoi file su Google Drive per individuare il foglio di calcolo con il tab <strong>PKMN</strong> e mostrare in tempo reale le statistiche e lo stato della tua squadra.
            </p>
          </div>

          {/* Official Google Sign-In Button */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              onClick={() => handleSignIn(false)}
              disabled={isAuthenticating}
              className="inline-flex items-center gap-3 px-5 py-2.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 font-semibold text-xs sm:text-sm shadow-md transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 48 48">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>{isAuthenticating ? 'Accesso in corso...' : 'Accedi con Google'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Seamless 1-click renewal banner if page was reloaded and token is not yet refreshed */}
          {!token && (
            <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-amber-100 space-y-0.5">
                <div className="font-semibold text-amber-300">
                  Account {user.email} già memorizzato
                </div>
                <div className="text-[11px] text-amber-200/80">
                  Dopo il caricamento della pagina, tocca qui per riattivare subito i fogli Google Drive senza dover uscire o rifare il login.
                </div>
              </div>
              <button
                data-skip-auto-renew="true"
                onClick={() => handleSignIn(false)}
                disabled={isAuthenticating}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer disabled:opacity-50"
              >
                <RotateCw className={`w-3.5 h-3.5 ${isAuthenticating ? 'animate-spin' : ''}`} />
                <span>{isAuthenticating ? 'Riconnessione...' : 'Ripristina Fogli Drive'}</span>
              </button>
            </div>
          )}

          {/* Method Selector: Dropdown from Drive OR Paste Direct Link */}
          <div className="flex items-center gap-2 border-b border-slate-800 pb-2 flex-wrap">
            <span className="text-xs text-slate-400 font-mono">Modalità di selezione:</span>
            <button
              onClick={() => setInputMode('link')}
              className={`px-3 py-1 text-xs rounded-md font-medium transition-colors flex items-center gap-1 ${
                inputMode === 'link'
                  ? 'bg-slate-800 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Link className="w-3.5 h-3.5" />
              Incolla Link / ID Foglio Google
            </button>
            <button
              onClick={async () => {
                setInputMode('drive');
                const activeTok = token || (await getAccessToken(true));
                if (activeTok && driveFiles.length === 0) loadDriveFiles(activeTok);
              }}
              className={`px-3 py-1 text-xs rounded-md font-medium transition-colors flex items-center gap-1 ${
                inputMode === 'drive'
                  ? 'bg-slate-800 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FolderSync className="w-3.5 h-3.5" />
              Cerca nei miei file Drive ({driveFiles.length})
            </button>
            <button
              onClick={() => setInputMode('csv')}
              className={`px-3 py-1 text-xs rounded-md font-medium transition-colors flex items-center gap-1 ${
                inputMode === 'csv'
                  ? 'bg-slate-800 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Incolla CSV Foglio PKMN
            </button>
          </div>

          {/* Input field based on selected mode */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <div className="md:col-span-2 space-y-1.5">
              {inputMode === 'csv' ? (
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300 font-mono uppercase tracking-wider block">
                    Incolla qui le celle / CSV del foglio PKMN:
                  </label>
                  <textarea
                    rows={4}
                    placeholder="Incolla le righe CSV del foglio PKMN (es. 1,,,,,,..., Scittino, Magby...)"
                    value={csvPasteInput}
                    onChange={(e) => setCsvPasteInput(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-xs text-slate-200 font-mono placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 resize-y"
                  />
                  <p className="text-[10px] text-slate-400">
                    Il sistema rileva automaticamente tutti i blocchi Pokémon presenti nel foglio, le mosse e le statistiche operative.
                  </p>
                </div>
              ) : inputMode === 'link' ? (
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300 font-mono uppercase tracking-wider block">
                    Link o ID del Foglio Google:
                  </label>
                  <input
                    type="text"
                    placeholder="Es: https://docs.google.com/spreadsheets/d/.../edit oppure ID foglio"
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-xs text-slate-200 font-mono placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                  />
                  <p className="text-[10px] text-slate-400">
                    Copia e incolla l'URL completo dalla barra degli indirizzi del tuo browser quando visualizzi il foglio con la scheda <strong>PKMN</strong>.
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-300 font-mono uppercase tracking-wider">
                      Seleziona File da Google Drive:
                    </label>
                    <button
                      onClick={async () => {
                        const activeTok = token || (await getAccessToken(true));
                        if (activeTok) loadDriveFiles(activeTok);
                      }}
                      disabled={isLoadingFiles}
                      className="text-[11px] text-cyan-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCw className={`w-3 h-3 ${isLoadingFiles ? 'animate-spin' : ''}`} />
                      Ricarica elenco
                    </button>
                  </div>

                  {driveFiles.length > 0 ? (
                    <select
                      value={selectedSpreadsheetId}
                      onChange={(e) => setSelectedSpreadsheetId(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500 font-mono truncate"
                    >
                      {driveFiles.map((file) => (
                        <option key={file.id} value={file.id}>
                          {file.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="p-3 bg-slate-950 rounded-lg border border-slate-800 text-xs text-slate-400">
                      {!token
                        ? 'Premi "Ripristina Fogli Drive" o "Ricarica elenco" per caricare subito i tuoi fogli Google.'
                        : isLoadingFiles
                        ? 'Ricerca dei tuoi fogli Google Drive in corso...'
                        : 'Nessun foglio di calcolo trovato nei file recenti. Usa la modalità "Incolla Link" per specificare direttamente l\'URL del tuo foglio.'}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Sync Action Buttons */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => (inputMode === 'csv' ? handleParseCsv() : handleSyncSheet())}
                disabled={isLoadingSheet}
                className="flex-1 py-2.5 px-4 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-slate-950 font-bold text-xs rounded-lg shadow-md flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                {inputMode === 'csv' ? (
                  <>
                    <FileText className="w-4 h-4" />
                    <span>Elabora e Carica Squadra CSV</span>
                  </>
                ) : (
                  <>
                    <FolderSync className={`w-4 h-4 ${isLoadingSheet ? 'animate-spin' : ''}`} />
                    <span>{isLoadingSheet ? 'Caricamento PKMN...' : 'Sincronizza Foglio PKMN'}</span>
                  </>
                )}
              </button>

              {user && inputMode !== 'csv' && (
                <button
                  onClick={handleCreatePokedexSheet}
                  disabled={isCreatingPokedexSheet || isLoadingSheet}
                  title="Crea nel tuo Foglio Google la scheda POKEDEX completa con tutti i 1025 Pokémon (Col A vuota, Gen 1: B-E, Gen 2: G-J, Gen 3: L-O, Gen 4: Q-T, Gen 5: V-Y, Gen 6: AA-AD, Gen 7: AF-AI, Gen 8: AK-AN, Gen 9: AP-AS)"
                  className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-750 text-cyan-300 hover:text-cyan-200 border border-slate-700 hover:border-cyan-500/40 font-medium text-xs rounded-lg flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  <BookOpen className={`w-4 h-4 ${isCreatingPokedexSheet ? 'animate-spin' : ''}`} />
                  <span>{isCreatingPokedexSheet ? 'Generazione...' : 'Crea Pokédex 1025 nel Foglio'}</span>
                </button>
              )}
            </div>

            {pokedexCreatedSuccess && (
              <div className="p-3 bg-cyan-950/40 border border-cyan-500/40 rounded-xl text-xs font-mono text-cyan-300 flex items-center gap-2">
                <Check className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>{pokedexCreatedSuccess}</span>
              </div>
            )}
          </div>

          {/* Sync Success Banner */}
          {syncResult && (
            <div className="p-3.5 bg-emerald-950/40 border border-emerald-500/40 rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>Sincronizzazione completata: {syncResult.members.length} Pokémon caricati da "{syncResult.sheetName}"!</span>
                </div>
                <span className="text-[10px] font-mono text-slate-400">
                  Ultimo aggiornamento: {syncResult.lastUpdated}
                </span>
              </div>

              <div className="flex flex-wrap gap-2 text-[11px] font-mono text-slate-300 pt-1">
                {syncResult.members.map((m) => (
                  <span
                    key={m.id}
                    className="px-2 py-0.5 rounded bg-slate-900 border border-emerald-500/30 text-emerald-200"
                  >
                    {m.name} {m.level ? `(Lv.${m.level})` : ''} · PS: {m.hpPercent}%
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Error Message with Quick Recovery Action */}
          {errorMessage && (
            <div className="p-4 bg-rose-950/40 border border-rose-500/40 rounded-xl space-y-2 text-xs text-rose-200">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1 flex-1">
                  <div className="font-semibold text-rose-100">Avviso Sincronizzazione</div>
                  <div className="text-[11px] text-rose-300/90 leading-relaxed">{errorMessage}</div>
                </div>
              </div>

              {/* One-click consent renewal button if scopes were insufficient */}
              {isScopeError && (
                <div className="pt-2 flex items-center gap-3">
                  <button
                    onClick={() => handleSignIn(true)}
                    className="px-3.5 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs rounded-lg shadow-sm flex items-center gap-1.5 transition-colors"
                  >
                    <ShieldCheck className="w-4 h-4 text-slate-950" />
                    <span>Rinnova Permessi Google Drive & Sheets (Consenso)</span>
                  </button>
                  <span className="text-[10px] text-slate-400">
                    Apre la finestra Google per confermare l'accesso a Drive e Fogli.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Guide: How to structure the PKMN sheet */}
      <div className="pt-2 border-t border-slate-800">
        <button
          onClick={() => setShowFormatGuide(!showFormatGuide)}
          className="text-xs text-slate-400 hover:text-cyan-300 flex items-center gap-1.5 transition-colors"
        >
          <HelpCircle className="w-3.5 h-3.5 text-cyan-400" />
          <span>{showFormatGuide ? 'Nascondi formato consigliato per il foglio PKMN ▲' : 'Come deve essere impostato il foglio PKMN su Google Sheets? ▼'}</span>
        </button>

        {showFormatGuide && (
          <div className="mt-3 p-3.5 bg-slate-950 rounded-xl border border-slate-800 text-xs space-y-3 animate-fadeIn">
            <div className="text-slate-300 space-y-1">
              <p>
                Il foglio Google Spreadsheet deve contenere un tab chiamato esattamente <strong className="text-cyan-300 font-mono">PKMN</strong>.
              </p>
              <p className="text-slate-400 text-[11px]">
                La prima riga conterrà le intestazioni di colonna. Il sistema riconosce automaticamente sia nomi in italiano sia in inglese:
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-[11px] border border-slate-800 rounded">
                <thead className="bg-slate-900 text-cyan-300">
                  <tr>
                    <th className="p-1.5 border-b border-slate-800">Nome</th>
                    <th className="p-1.5 border-b border-slate-800">Dex</th>
                    <th className="p-1.5 border-b border-slate-800">Livello</th>
                    <th className="p-1.5 border-b border-slate-800">Tipo</th>
                    <th className="p-1.5 border-b border-slate-800">PS</th>
                    <th className="p-1.5 border-b border-slate-800">Fame</th>
                    <th className="p-1.5 border-b border-slate-800">Felicità</th>
                    <th className="p-1.5 border-b border-slate-800">Stato</th>
                  </tr>
                </thead>
                <tbody className="text-slate-300 divide-y divide-slate-800/60">
                  <tr>
                    <td className="p-1.5 text-slate-100 font-bold">Lucario</td>
                    <td className="p-1.5">#448</td>
                    <td className="p-1.5">42</td>
                    <td className="p-1.5">Lotta / Acciaio</td>
                    <td className="p-1.5 text-emerald-400">128/134</td>
                    <td className="p-1.5 text-cyan-400">88%</td>
                    <td className="p-1.5 text-amber-400">92%</td>
                    <td className="p-1.5">In Forma</td>
                  </tr>
                  <tr>
                    <td className="p-1.5 text-slate-100 font-bold">Pikachu</td>
                    <td className="p-1.5">#025</td>
                    <td className="p-1.5">38</td>
                    <td className="p-1.5">Elettro</td>
                    <td className="p-1.5 text-emerald-400">95/95</td>
                    <td className="p-1.5 text-cyan-400">90%</td>
                    <td className="p-1.5 text-amber-400">95%</td>
                    <td className="p-1.5">In Forma</td>
                  </tr>
                  <tr>
                    <td className="p-1.5 text-slate-100 font-bold">Gardevoir</td>
                    <td className="p-1.5">#282</td>
                    <td className="p-1.5">45</td>
                    <td className="p-1.5">Psico / Folletto</td>
                    <td className="p-1.5 text-emerald-400">140/140</td>
                    <td className="p-1.5 text-cyan-400">95%</td>
                    <td className="p-1.5 text-amber-400">99%</td>
                    <td className="p-1.5">In Forma</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
