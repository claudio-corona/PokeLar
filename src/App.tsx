/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef } from 'react';
import { TopNav } from './components/TopNav';
import { PokelarChassis } from './components/PokelarChassis';
import { SlotManager } from './components/SlotManager';
import { SynergiesView } from './components/SynergiesView';
import { SilphDatasheetModal } from './components/SilphDatasheetModal';
import { DiceSimulatorModal } from './components/DiceSimulatorModal';
import { MasterAdminModal } from './components/MasterAdminModal';
import { GoogleDrivePokemonSync } from './components/GoogleDrivePokemonSync';
import { 
  PokemonMember, 
  PokedexEntry, 
  DEFAULT_POKEDEX_ENTRIES,
  PokelarSheetConfig,
  fetchPokemonFromSheet,
  syncPokedexEntryToSheet,
  pullPokedexFromSpreadsheet,
  BorsaItem,
  fetchBorsaFromSheet,
  SheetItemCatalogEntry,
  TrainerStatus,
  fetchTrainerStatusFromSheet,
  fetchPokelarConfigFromSheet,
  hasSecretBlackModule
} from './services/googleDrivePokemon';
import {
  AuthUser,
  initAuth,
  googleSignIn,
  logout,
  getCachedAccessToken,
  renewGoogleAccessToken,
  subscribeAccessToken,
  getInitialAssignedTrainerBundle,
  getBackendSessionToken
} from './services/googleAuth';
import {
  getMasterSpreadsheetId,
  setMasterSpreadsheetId as persistMasterSpreadsheetId,
  fetchMasterEncyclopediasFromSheet,
  getCachedMasterEncyclopedias,
  MasterEncyclopediasData
} from './services/adminMasterSheet';
import {
  fetchMasterBootstrapFromCloudDb,
  fetchMyTrainerFromCloudDb,
  syncMyTrainerToCloudDb,
  CloudTrainerBundle
} from './services/cloudDbClient';
import { fetchSpreadsheetTitle } from './services/driveArchiveService';
import { pokelarAudio } from './utils/audio';
import { mapModuleIdToScreenApp } from './utils/moduleRollStore';
import { useMobilePlatform } from './hooks/useMobilePlatform';
import { MobileSlotsView } from './components/MobileSlotsView';
import { AppNavTab, MobileBottomNav, MobileMoreView } from './components/MobileBottomNav';
import { OfflineIndicator } from './components/PWAInstallButton';

const PLAYER_CACHE_KEYS = [
  'pokelar_spreadsheet_id',
  'pokelar_spreadsheet_title',
  'pokelar_sheet_config',
  'pokelar_cached_slots',
  'pokelar_cached_squad',
  'pokelar_cached_pokedex',
  'pokelar_cached_borsa',
  'pokelar_cached_trainer_status',
  'pokelar_cached_drive_info'
] as const;

function readSheetCache<T>(storageKey: string, expectedSheetId: string | null): T | undefined {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    if (!parsed) return undefined;
    if (expectedSheetId && parsed.sheetId && parsed.sheetId !== expectedSheetId) {
      return undefined;
    }
    return parsed.data as T;
  } catch {
    return undefined;
  }
}

function writeSheetCache<T>(storageKey: string, sheetId: string | null, data: T): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ sheetId, data }));
  } catch {
    // ignore storage quota errors
  }
}

export default function App() {
  const { isFramelessMobile } = useMobilePlatform();

  // Navigation tabs: 'interface' (Touch screen), 'chassis' (Slots), 'drive' (Google Drive PKMN sheet), 'synergies', 'modules', 'items', 'datasheet', 'more'
  const [activeTab, setActiveTab] = useState<AppNavTab>('interface');

  useEffect(() => {
    if (!isFramelessMobile && activeTab === 'more') {
      setActiveTab('interface');
    }
  }, [isFramelessMobile, activeTab]);

  // Google Auth & connected spreadsheet ID for "Tiri" and "COM"
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() => getCachedAccessToken());
  const [spreadsheetId, setSpreadsheetId] = useState<string | null>(() => {
    return localStorage.getItem('pokelar_spreadsheet_id') || null;
  });
  const [spreadsheetTitle, setSpreadsheetTitle] = useState<string | null>(() => {
    return localStorage.getItem('pokelar_spreadsheet_title') || null;
  });

  // The 3 physical slots on the back of the PokéLar (persisted across reloads)
  const [slot1, setSlot1] = useState<string | null>(() => {
    const savedId = localStorage.getItem('pokelar_spreadsheet_id') || null;
    return readSheetCache<{ slot1: string | null; slot2: string | null; slot3: string | null }>('pokelar_cached_slots', savedId)?.slot1 ?? null;
  });
  const [slot2, setSlot2] = useState<string | null>(() => {
    const savedId = localStorage.getItem('pokelar_spreadsheet_id') || null;
    return readSheetCache<{ slot1: string | null; slot2: string | null; slot3: string | null }>('pokelar_cached_slots', savedId)?.slot2 ?? null;
  });
  const [slot3, setSlot3] = useState<string | null>(() => {
    const savedId = localStorage.getItem('pokelar_spreadsheet_id') || null;
    return readSheetCache<{ slot1: string | null; slot2: string | null; slot3: string | null }>('pokelar_cached_slots', savedId)?.slot3 ?? null;
  });

  // Pokémon squad, Pokédex, Borsa & Trainer Status (restored immediately on reload, synced live when token renews)
  const [pokemonSquad, setPokemonSquad] = useState<PokemonMember[]>(() => {
    const savedId = localStorage.getItem('pokelar_spreadsheet_id') || null;
    if (!savedId) return [];
    return readSheetCache<PokemonMember[]>('pokelar_cached_squad', savedId) || [];
  });
  const [pokedexEntries, setPokedexEntries] = useState<PokedexEntry[]>(() => {
    const savedId = localStorage.getItem('pokelar_spreadsheet_id') || null;
    if (!savedId) return DEFAULT_POKEDEX_ENTRIES;
    return readSheetCache<PokedexEntry[]>('pokelar_cached_pokedex', savedId) || DEFAULT_POKEDEX_ENTRIES;
  });
  const [driveFileInfo, setDriveFileInfo] = useState<{ name: string; time: string } | undefined>(() => {
    const savedId = localStorage.getItem('pokelar_spreadsheet_id') || null;
    if (!savedId) return undefined;
    return readSheetCache<{ name: string; time: string }>('pokelar_cached_drive_info', savedId);
  });

  const [pokelarConfig, setPokelarConfig] = useState<PokelarSheetConfig | undefined>(() => {
    try {
      const savedSheetId = localStorage.getItem('pokelar_spreadsheet_id');
      const raw = localStorage.getItem('pokelar_sheet_config');
      if (savedSheetId && raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.sheetId === savedSheetId && parsed.config) {
          return parsed.config as PokelarSheetConfig;
        }
      }
    } catch {
      // ignore corrupted local cache
    }
    return undefined;
  });
  const [borsaItems, setBorsaItems] = useState<BorsaItem[]>(() => {
    const savedId = localStorage.getItem('pokelar_spreadsheet_id') || null;
    if (!savedId) return [];
    return readSheetCache<{ items: BorsaItem[]; isLive: boolean; catalog: SheetItemCatalogEntry[] }>('pokelar_cached_borsa', savedId)?.items || [];
  });
  const [isBorsaFromSheet, setIsBorsaFromSheet] = useState<boolean>(() => {
    const savedId = localStorage.getItem('pokelar_spreadsheet_id') || null;
    if (!savedId) return false;
    return Boolean(readSheetCache<{ items: BorsaItem[]; isLive: boolean; catalog: SheetItemCatalogEntry[] }>('pokelar_cached_borsa', savedId)?.isLive);
  });
  const [itemCatalog, setItemCatalog] = useState<SheetItemCatalogEntry[]>(() => {
    const savedId = localStorage.getItem('pokelar_spreadsheet_id') || null;
    if (!savedId) return [];
    return readSheetCache<{ items: BorsaItem[]; isLive: boolean; catalog: SheetItemCatalogEntry[] }>('pokelar_cached_borsa', savedId)?.catalog || [];
  });
  const [trainerStatus, setTrainerStatus] = useState<TrainerStatus | null>(() => {
    const savedId = localStorage.getItem('pokelar_spreadsheet_id') || null;
    if (!savedId) return null;
    return readSheetCache<TrainerStatus>('pokelar_cached_trainer_status', savedId) || null;
  });

  // Persist non-sensitive player state across page reloads
  useEffect(() => {
    writeSheetCache('pokelar_cached_slots', spreadsheetId, { slot1, slot2, slot3 });
  }, [slot1, slot2, slot3, spreadsheetId]);

  useEffect(() => {
    if (spreadsheetId && pokemonSquad.length > 0) {
      writeSheetCache('pokelar_cached_squad', spreadsheetId, pokemonSquad);
    }
  }, [spreadsheetId, pokemonSquad]);

  useEffect(() => {
    if (spreadsheetId && pokedexEntries.length > 0) {
      writeSheetCache('pokelar_cached_pokedex', spreadsheetId, pokedexEntries);
    }
  }, [spreadsheetId, pokedexEntries]);

  useEffect(() => {
    if (spreadsheetId && driveFileInfo) {
      writeSheetCache('pokelar_cached_drive_info', spreadsheetId, driveFileInfo);
    }
  }, [spreadsheetId, driveFileInfo]);

  useEffect(() => {
    if (spreadsheetId && (borsaItems.length > 0 || itemCatalog.length > 0)) {
      writeSheetCache('pokelar_cached_borsa', spreadsheetId, {
        items: borsaItems,
        isLive: isBorsaFromSheet,
        catalog: itemCatalog
      });
    }
  }, [spreadsheetId, borsaItems, isBorsaFromSheet, itemCatalog]);

  useEffect(() => {
    if (spreadsheetId && trainerStatus) {
      writeSheetCache('pokelar_cached_trainer_status', spreadsheetId, trainerStatus);
    }
  }, [spreadsheetId, trainerStatus]);

  // Auto-fetch spreadsheet title if ID and token are present but title is not yet cached
  useEffect(() => {
    if (accessToken && spreadsheetId && !spreadsheetTitle) {
      fetchSpreadsheetTitle(accessToken, spreadsheetId)
        .then((title) => {
          setSpreadsheetTitle(title);
          localStorage.setItem('pokelar_spreadsheet_title', title);
        })
        .catch((err) => {
          console.warn('Could not auto-fetch spreadsheet title:', err);
        });
    }
  }, [accessToken, spreadsheetId, spreadsheetTitle]);

  // Auto-fetch Borsa inventory, Item catalog & Trainer Status from connected TRNR sheet when authenticated
  useEffect(() => {
    if (accessToken && spreadsheetId && (borsaItems.length === 0 || itemCatalog.length === 0)) {
      fetchBorsaFromSheet(accessToken, spreadsheetId)
        .then((res) => {
          if (res) {
            if (res.items && res.items.length > 0) {
              setBorsaItems(res.items);
              setIsBorsaFromSheet(res.isLive);
            }
            if (res.itemCatalog && res.itemCatalog.length > 0) {
              setItemCatalog(res.itemCatalog);
            }
          }
        })
        .catch((err) => {
          console.warn('Could not auto-fetch borsa from sheet:', err);
        });
    }

    if (accessToken && spreadsheetId && !trainerStatus) {
      fetchTrainerStatusFromSheet(accessToken, spreadsheetId)
        .then((ts) => {
          if (ts) setTrainerStatus(ts);
        })
        .catch((err) => {
          console.warn('Could not auto-fetch trainer status from sheet:', err);
        });
    }
  }, [accessToken, spreadsheetId, borsaItems.length, trainerStatus]);

  // Auto-sync Pokelar config (modules & secret Modulo Nero) when authenticated with a connected sheet
  useEffect(() => {
    if (!accessToken || !spreadsheetId) return;
    let cancelled = false;
    fetchPokelarConfigFromSheet(accessToken, spreadsheetId).then((cfg) => {
      if (!cancelled && cfg) {
        setPokelarConfig(cfg);
        try {
          localStorage.setItem(
            'pokelar_sheet_config',
            JSON.stringify({ sheetId: spreadsheetId, config: cfg })
          );
        } catch {
          // ignore storage quota errors
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [accessToken, spreadsheetId]);

  // Master Admin Spreadsheet (SCAN, MAP, RADAR, MED, etc. shared GM responses & encyclopedias)
  const [masterSpreadsheetId, setMasterSpreadsheetId] = useState<string | null>(() => {
    return getMasterSpreadsheetId();
  });
  const [masterEncyclopedias, setMasterEncyclopedias] = useState<MasterEncyclopediasData | null>(() => {
    return getCachedMasterEncyclopedias(getMasterSpreadsheetId());
  });
  const [masterModalOpen, setMasterModalOpen] = useState<boolean>(false);

  const hadAuthenticatedUserRef = useRef<boolean>(false);
  const lastAutoSyncedSheetRef = useRef<string | null>(null);

  const clearCachedPlayerSession = () => {
    setPokemonSquad([]);
    setPokedexEntries(DEFAULT_POKEDEX_ENTRIES);
    setSlot1(null);
    setSlot2(null);
    setSlot3(null);
    setBorsaItems([]);
    setIsBorsaFromSheet(false);
    setItemCatalog([]);
    setTrainerStatus(null);
    setPokelarConfig(undefined);
    setDriveFileInfo(undefined);
    setSpreadsheetId(null);
    setSpreadsheetTitle(null);
    lastAutoSyncedSheetRef.current = null;
    try {
      PLAYER_CACHE_KEYS.forEach((key) => localStorage.removeItem(key));
    } catch {
      // ignore storage errors
    }
  };

  const applyCloudTrainerBundle = (bundle: CloudTrainerBundle) => {
    if (!bundle) return;
    if (bundle.members && bundle.members.length > 0) {
      setPokemonSquad(bundle.members);
    }
    if (bundle.trainerStatus) {
      setTrainerStatus(bundle.trainerStatus);
    }
    if (bundle.borsaItems && bundle.borsaItems.length > 0) {
      setBorsaItems(bundle.borsaItems);
      setIsBorsaFromSheet(true);
    }
    if (bundle.pokedexUpdates && bundle.pokedexUpdates.length > 0) {
      const updateMap = new Map(
        bundle.pokedexUpdates.map((p) => [p.dexNumber, p])
      );
      setPokedexEntries(
        DEFAULT_POKEDEX_ENTRIES.map((base) => {
          const hit = updateMap.get(base.dexNumber);
          return hit
            ? { ...base, seen: hit.seen, caught: hit.caught, notes: hit.notes }
            : base;
        })
      );
    }
    if (bundle.pokelarConfig) {
      setPokelarConfig(bundle.pokelarConfig);
      const slots = bundle.pokelarConfig.installedSlots;
      if (slots) {
        if (slots[0]) setSlot1(slots[0]);
        if (slots[1]) setSlot2(slots[1]);
        if (slots[2]) setSlot3(slots[2]);
      }
    }
    if (bundle.spreadsheetId && !spreadsheetId) {
      setSpreadsheetId(bundle.spreadsheetId);
      localStorage.setItem('pokelar_spreadsheet_id', bundle.spreadsheetId);
    }
    if (bundle.spreadsheetTitle && !spreadsheetTitle) {
      setSpreadsheetTitle(bundle.spreadsheetTitle);
      localStorage.setItem('pokelar_spreadsheet_title', bundle.spreadsheetTitle);
    }
  };

  // Track native Google OAuth state & subscribe to automatic OAuth token renewals
  useEffect(() => {
    const unsubscribeAuth = initAuth(
      (currentUser, token) => {
        hadAuthenticatedUserRef.current = true;
        setUser(currentUser);
        if (token) {
          setAccessToken(token);
        }
        const initialBundle = getInitialAssignedTrainerBundle() as CloudTrainerBundle | null;
        if (initialBundle) {
          applyCloudTrainerBundle(initialBundle);
        } else if (currentUser.trainerId) {
          fetchMyTrainerFromCloudDb()
            .then((b) => {
              if (b) applyCloudTrainerBundle(b);
            })
            .catch(() => {});
        }
      },
      () => {
        const wasLogged = hadAuthenticatedUserRef.current;
        hadAuthenticatedUserRef.current = false;
        setUser(null);
        setAccessToken(null);
        if (wasLogged) {
          clearCachedPlayerSession();
        }
      }
    );

    const unsubscribeToken = subscribeAccessToken((freshToken) => {
      setAccessToken(freshToken);
    });

    return () => {
      unsubscribeAuth();
      unsubscribeToken();
    };
  }, []);

  // Automatically sync connected player spreadsheet in background as soon as a fresh token is available
  useEffect(() => {
    if (!accessToken || !spreadsheetId) return;
    if (lastAutoSyncedSheetRef.current === spreadsheetId) return;
    lastAutoSyncedSheetRef.current = spreadsheetId;

    let cancelled = false;
    fetchPokemonFromSheet(accessToken, spreadsheetId)
      .then((result) => {
        if (cancelled) return;
        handlePokemonLoaded(
          result.members,
          {
            name: `${result.spreadsheetName} [${result.sheetName}]`,
            time: result.lastUpdated
          },
          result.pokedexEntries,
          spreadsheetId,
          accessToken,
          result.pokelarConfig,
          result.borsaItems,
          result.isBorsaFromSheet,
          result.itemCatalog,
          result.trainerStatus,
          true
        );
      })
      .catch((err) => {
        console.warn('Background sheet refresh notice:', err);
        lastAutoSyncedSheetRef.current = null;
      });

    return () => {
      cancelled = true;
    };
  }, [accessToken, spreadsheetId]);

  // Load global Master Spreadsheet ID and campaign config from Cloudways MySQL DB
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetchMasterBootstrapFromCloudDb()
      .then((boot) => {
        if (cancelled || !boot?.campaignConfig?.masterSpreadsheetId) return;
        persistMasterSpreadsheetId(boot.campaignConfig.masterSpreadsheetId);
        setMasterSpreadsheetId(boot.campaignConfig.masterSpreadsheetId);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleRefreshMasterEncyclopedias = async (forceRefresh: boolean = false) => {
    try {
      const data = await fetchMasterEncyclopediasFromSheet(accessToken, masterSpreadsheetId, {
        forceRefresh
      });
      setMasterEncyclopedias(data);
    } catch (err) {
      console.warn('Master encyclopedias fetch notice:', err);
    }
  };

  // Auto-load Master Encyclopedias (Strumenti, Magazzino Silph, Mensa, Mosse, Abilità) read-only without automatic Firestore writes
  useEffect(() => {
    if (!user && !accessToken) return;
    let cancelled = false;
    fetchMasterEncyclopediasFromSheet(accessToken, masterSpreadsheetId)
      .then((data) => {
        if (!cancelled) setMasterEncyclopedias(data);
      })
      .catch((err) => {
        console.warn('Auto Master encyclopedias fetch notice:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [user, accessToken, masterSpreadsheetId]);

  // Refresh Master Encyclopedias when opening Catalogo Strumenti or Scheda Tecnica
  useEffect(() => {
    if ((activeTab === 'datasheet' || activeTab === 'items') && (accessToken || user)) {
      handleRefreshMasterEncyclopedias(true);
    }
  }, [activeTab]);

  const handleReconnectDrive = async () => {
    try {
      pokelarAudio.playClick();
      const renewed = await renewGoogleAccessToken();
      if (renewed) {
        setAccessToken(renewed);
        pokelarAudio.playSuccessChirp();
        return;
      }
      const result = await googleSignIn(false);
      if (result) {
        setUser(result.user);
        setAccessToken(result.accessToken);
        pokelarAudio.playSuccessChirp();
      }
    } catch (err) {
      console.error('Drive token renewal failed:', err);
    }
  };

  const handleSignIn = async () => {
    try {
      pokelarAudio.playClick();
      if (user) {
        const renewed = await renewGoogleAccessToken();
        if (renewed) {
          setAccessToken(renewed);
          setActiveTab('drive');
          return;
        }
      }
      const result = await googleSignIn(false);
      if (result) {
        setUser(result.user);
        setAccessToken(result.accessToken);
        setActiveTab('drive');
      }
    } catch (err: any) {
      console.error('Google Sign In failed:', err);
    }
  };

  const handleSignOut = async () => {
    try {
      pokelarAudio.playClick();
      hadAuthenticatedUserRef.current = false;
      await logout();
      setUser(null);
      setAccessToken(null);
      clearCachedPlayerSession();
    } catch (err) {
      console.error('Sign Out error:', err);
    }
  };

  // Audio mute state
  const [isMuted, setIsMuted] = useState<boolean>(false);

  // Dice simulation modal state
  const [diceModalOpen, setDiceModalOpen] = useState<boolean>(false);
  const [diceTargetModule, setDiceTargetModule] = useState<string | null>(null);
  const [diceInitialCount, setDiceInitialCount] = useState<number>(4);
  const [diceCustomTitle, setDiceCustomTitle] = useState<string | null>(null);
  const [diceAutoRoll, setDiceAutoRoll] = useState<boolean>(false);
  const [targetScreenApp, setTargetScreenApp] = useState<string | null>(null);

  const handleToggleMute = () => {
    const newState = pokelarAudio.toggleMute();
    setIsMuted(newState);
  };

  const handleSetSlot = (slotNum: 1 | 2 | 3, moduleId: string | null) => {
    let next1 = slot1;
    let next2 = slot2;
    let next3 = slot3;
    if (moduleId) {
      // Ensure a module cannot be installed in more than one slot simultaneously
      if (slotNum !== 1 && next1 === moduleId) next1 = null;
      if (slotNum !== 2 && next2 === moduleId) next2 = null;
      if (slotNum !== 3 && next3 === moduleId) next3 = null;
    }
    if (slotNum === 1) next1 = moduleId;
    if (slotNum === 2) next2 = moduleId;
    if (slotNum === 3) next3 = moduleId;

    setSlot1(next1);
    setSlot2(next2);
    setSlot3(next3);

    if (getBackendSessionToken() && user?.trainerId) {
      syncMyTrainerToCloudDb({
        installedSlots: [next1, next2, next3]
      }).catch(() => {});
    }
  };

  const borsaCloudSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleBorsaItemsChange = (newItems: BorsaItem[]) => {
    setBorsaItems(newItems);
    setIsBorsaFromSheet(true);
    if (getBackendSessionToken() && user?.trainerId) {
      if (borsaCloudSyncTimerRef.current) {
        clearTimeout(borsaCloudSyncTimerRef.current);
      }
      borsaCloudSyncTimerRef.current = setTimeout(() => {
        syncMyTrainerToCloudDb({ borsaItems: newItems }).catch(() => {});
      }, 400);
    }
  };

  const handleLaunchTest = (moduleId: string) => {
    const ownsBlack = hasSecretBlackModule(pokelarConfig, borsaItems);
    if (moduleId === 'NERO') {
      if (!ownsBlack) return;
    } else if (pokelarConfig?.installableModuleIds && pokelarConfig.installableModuleIds.length > 0) {
      if (!pokelarConfig.installableModuleIds.includes(moduleId)) {
        return;
      }
    }
    pokelarAudio.playClick();
    setDiceCustomTitle(null);
    setDiceInitialCount(4);
    setDiceAutoRoll(false);
    setDiceTargetModule(moduleId);
    setDiceModalOpen(true);
  };

  // Launch simulated dice roll for moves (Accuracy & Damage) and skills
  const handleLaunchCustomDice = (actionName: string, diceCount: number, moduleId?: string) => {
    pokelarAudio.playDiceRoll();
    setDiceCustomTitle(actionName);
    setDiceInitialCount(diceCount);
    setDiceTargetModule(moduleId || slot1 || 'DEX');
    setDiceAutoRoll(true);
    setDiceModalOpen(true);
  };

  const handlePokemonLoaded = (
    members: PokemonMember[], 
    info?: { name: string; time: string },
    pokedex?: PokedexEntry[],
    cleanSpreadsheetId?: string,
    token?: string,
    config?: PokelarSheetConfig,
    borsa?: BorsaItem[],
    isBorsaLive?: boolean,
    catalog?: SheetItemCatalogEntry[],
    newTrainerStatus?: TrainerStatus,
    preserveLocalSlots: boolean = false
  ) => {
    setPokemonSquad(members);
    if (newTrainerStatus) {
      setTrainerStatus(newTrainerStatus);
    }
    if (info) {
      setDriveFileInfo(info);
      const cleanTitle = info.name.replace(/\s*\[.*?\]$/, '').trim();
      setSpreadsheetTitle(cleanTitle);
      localStorage.setItem('pokelar_spreadsheet_title', cleanTitle);
    }
    if (pokedex && pokedex.length > 0) {
      setPokedexEntries(pokedex);
    }
    if (cleanSpreadsheetId) {
      setSpreadsheetId(cleanSpreadsheetId);
      localStorage.setItem('pokelar_spreadsheet_id', cleanSpreadsheetId);
      lastAutoSyncedSheetRef.current = cleanSpreadsheetId;
    }
    if (token) {
      setAccessToken(token);
    }
    if (borsa && borsa.length > 0) {
      setBorsaItems(borsa);
      setIsBorsaFromSheet(Boolean(isBorsaLive));
    }
    if (catalog && catalog.length > 0) {
      setItemCatalog(catalog);
    }
    if (config) {
      setPokelarConfig(config);
      const targetSheetId = cleanSpreadsheetId || spreadsheetId;
      if (targetSheetId) {
        try {
          localStorage.setItem(
            'pokelar_sheet_config',
            JSON.stringify({ sheetId: targetSheetId, config })
          );
        } catch {
          // ignore storage errors
        }
      }
      const ownsBlack = hasSecretBlackModule(config, borsa && borsa.length > 0 ? borsa : borsaItems);
      if (!ownsBlack) {
        if (slot1 === 'NERO') setSlot1(null);
        if (slot2 === 'NERO') setSlot2(null);
        if (slot3 === 'NERO') setSlot3(null);
      }
      // Auto-assign installed modules only if explicitly configured in Pokelar sheet (V3:AF4, V8:AF9, V13:AF14)
      const hasAnyLocalSlot = Boolean(slot1 || slot2 || slot3);
      if (
        (!preserveLocalSlots || !hasAnyLocalSlot) &&
        config.installedSlots &&
        (config.installedSlots[0] || config.installedSlots[1] || config.installedSlots[2])
      ) {
        const isAllowed = (id: string | null) => {
          if (!id) return null;
          if (id === 'NERO') return ownsBlack ? 'NERO' : null;
          if (!config.installableModuleIds || config.installableModuleIds.length === 0) return id;
          return config.installableModuleIds.includes(id) ? id : null;
        };
        if (config.installedSlots[0]) setSlot1(isAllowed(config.installedSlots[0]));
        if (config.installedSlots[1]) setSlot2(isAllowed(config.installedSlots[1]));
        if (config.installedSlots[2]) setSlot3(isAllowed(config.installedSlots[2]));
      }
    }
  };

  const handleRefreshBorsa = async () => {
    if (!spreadsheetId) return;
    const res = await fetchBorsaFromSheet(accessToken, spreadsheetId);
    if (res && res.items) {
      setBorsaItems(res.items);
      setIsBorsaFromSheet(res.isLive);
      if (res.itemCatalog) {
        setItemCatalog(res.itemCatalog);
      }
    }
  };

  const handleTogglePokedexSeen = (dexNumber: string) => {
    pokelarAudio.playSuccessChirp();
    let nextSeen = false;
    let nextCaught = false;

    setPokedexEntries((prev) =>
      prev.map((item) => {
        if (item.dexNumber === dexNumber) {
          nextSeen = !item.seen;
          nextCaught = nextSeen ? item.caught : false;
          return {
            ...item,
            seen: nextSeen,
            caught: nextCaught
          };
        }
        return item;
      })
    );

    // Synchronize to Google Sheet in background if spreadsheet is connected
    if (spreadsheetId) {
      syncPokedexEntryToSheet(accessToken, spreadsheetId, dexNumber, nextSeen, nextCaught);
    }
  };

  const handleTogglePokedexCaught = (dexNumber: string) => {
    pokelarAudio.playSuccessChirp();
    let nextSeen = false;
    let nextCaught = false;

    setPokedexEntries((prev) =>
      prev.map((item) => {
        if (item.dexNumber === dexNumber) {
          nextCaught = !item.caught;
          nextSeen = nextCaught ? true : item.seen;
          return {
            ...item,
            caught: nextCaught,
            seen: nextSeen
          };
        }
        return item;
      })
    );

    // Synchronize to Google Sheet in background if spreadsheet is connected
    if (spreadsheetId) {
      syncPokedexEntryToSheet(accessToken, spreadsheetId, dexNumber, nextSeen, nextCaught);
    }
  };

  const handleSyncPokedexFromSheet = async () => {
    if (!spreadsheetId) return;
    try {
      const updated = await pullPokedexFromSpreadsheet(accessToken, spreadsheetId);
      if (updated && updated.length > 0) {
        setPokedexEntries(updated);
        pokelarAudio.playSuccessChirp();
      }
    } catch (e) {
      console.warn('Error refreshing pokedex from sheet:', e);
    }
  };

  const handleRefreshTrainerStatus = async () => {
    if (accessToken && spreadsheetId) {
      try {
        const ts = await fetchTrainerStatusFromSheet(accessToken, spreadsheetId);
        if (ts) setTrainerStatus(ts);
      } catch (e) {
        console.warn('Error refreshing trainer status from sheet:', e);
      }
    }
  };

  const activePokemonCount = pokemonSquad.filter((p) => {
    const name = (p.name || p.nickname || '').trim();
    const species = (p.species || '').trim();
    return (
      name !== '' &&
      !['____', 'VUOTO', 'NONE', '-', ''].includes(name.toUpperCase()) &&
      species !== '' &&
      !['____', 'VUOTO', 'NONE', '-', '#', ''].includes(species.toUpperCase())
    );
  }).length;

  const installedCount = [slot1, slot2, slot3].filter(Boolean).length;

  const openDefaultDiceModal = () => {
    const isAllowed = (modId: string | null) => {
      if (!modId) return false;
      if (!pokelarConfig?.installableModuleIds || pokelarConfig.installableModuleIds.length === 0) {
        return true;
      }
      return pokelarConfig.installableModuleIds.includes(modId);
    };
    const fallback = pokelarConfig?.installableModuleIds?.[0] || 'DEX';
    const target =
      (isAllowed(slot1) ? slot1 : null) ||
      (isAllowed(slot2) ? slot2 : null) ||
      (isAllowed(slot3) ? slot3 : null) ||
      fallback;
    setDiceTargetModule(target);
    setDiceModalOpen(true);
  };

  return (
    <div
      className={`min-h-dvh text-slate-100 flex flex-col font-sans selection:bg-cyan-500 selection:text-slate-950 ${
        isFramelessMobile ? 'bg-slate-950' : 'bg-[#3a427d]'
      }`}
    >
      <TopNav
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isMuted={isMuted}
        onToggleMute={handleToggleMute}
        onOpenDiceModal={openDefaultDiceModal}
        installedCount={installedCount}
        pokemonCount={activePokemonCount}
        user={user}
        hasActiveDriveToken={Boolean(accessToken)}
        onReconnectDrive={handleReconnectDrive}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onOpenMasterModal={() => setMasterModalOpen(true)}
        hasMasterSheet={Boolean(masterSpreadsheetId)}
        isFramelessMobile={isFramelessMobile}
      />

      {/* Main View Area */}
      <main
        className={
          isFramelessMobile
            ? activeTab === 'interface'
              ? 'flex-1 w-full flex flex-col bg-slate-950 pb-20'
              : 'flex-1 w-full max-w-2xl mx-auto px-3.5 py-4 pb-24 bg-slate-950'
            : 'flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 bg-[#3a427d]'
        }
      >
        {/* Back button when viewing sub-pages from Mobile Menu */}
        {isFramelessMobile &&
          (activeTab === 'modules' ||
            activeTab === 'synergies' ||
            activeTab === 'items' ||
            activeTab === 'datasheet') && (
            <div className="mb-3">
              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  setActiveTab('more');
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>← Torna al Menu</span>
              </button>
            </div>
          )}

        {/* VIEW 1: Front Touch Interface (and Desktop Back Chassis when !isFramelessMobile) */}
        {(activeTab === 'interface' || (!isFramelessMobile && activeTab === 'chassis')) && (
          <PokelarChassis
            frameless={isFramelessMobile}
            activeSide={activeTab === 'chassis' ? 'back' : 'front'}
            onSwitchSide={(side) => setActiveTab(side === 'back' ? 'chassis' : 'interface')}
            slot1={slot1}
            slot2={slot2}
            slot3={slot3}
            onSetSlot={handleSetSlot}
            onLaunchTest={handleLaunchTest}
            onOpenSynergies={() => setActiveTab('synergies')}
            pokemonSquad={pokemonSquad}
            driveSourceInfo={driveFileInfo}
            onOpenDriveSync={() => setActiveTab('drive')}
            onLaunchCustomDice={handleLaunchCustomDice}
            pokedexEntries={pokedexEntries}
            onTogglePokedexSeen={handleTogglePokedexSeen}
            onTogglePokedexCaught={handleTogglePokedexCaught}
            user={user}
            accessToken={accessToken}
            spreadsheetId={spreadsheetId}
            spreadsheetTitle={spreadsheetTitle}
            masterSpreadsheetId={masterSpreadsheetId}
            onOpenMasterConfig={() => setMasterModalOpen(true)}
            onSignIn={handleSignIn}
            targetScreenApp={targetScreenApp}
            onResetTargetScreenApp={() => setTargetScreenApp(null)}
            pokelarConfig={pokelarConfig}
            onSyncPokedexFromSheet={handleSyncPokedexFromSheet}
            borsaItems={borsaItems}
            isBorsaFromSheet={isBorsaFromSheet}
            itemCatalog={itemCatalog}
            masterEncyclopediaItems={masterEncyclopedias?.items}
            masterMoves={masterEncyclopedias?.moves}
            masterMovePropertyNotes={masterEncyclopedias?.movePropertyNotes}
            masterAbilities={masterEncyclopedias?.abilities}
            onRefreshMasterEncyclopedias={() => handleRefreshMasterEncyclopedias(true)}
            onRefreshBorsa={handleRefreshBorsa}
            onBorsaItemsChange={handleBorsaItemsChange}
            trainerStatus={trainerStatus}
            onRefreshTrainerStatus={handleRefreshTrainerStatus}
            onAccessTokenRefreshed={(freshToken) => setAccessToken(freshToken)}
            onUpdatePokemonVitals={(pokemonId, patch) => {
              setPokemonSquad((prev) =>
                prev.map((p) => (p.id === pokemonId ? { ...p, ...patch } : p))
              );
            }}
            onPokemonTransferred={(pokemonId) => {
              setPokemonSquad((prev) => prev.filter((p) => p.id !== pokemonId));
            }}
          />
        )}

        {/* VIEW 2 (Android / Mobile Only): Clean Frameless 3-Slot Manager without back chassis */}
        {isFramelessMobile && activeTab === 'chassis' && (
          <MobileSlotsView
            slot1={slot1}
            slot2={slot2}
            slot3={slot3}
            onSetSlot={handleSetSlot}
            onOpenModuleOnScreen={(moduleId) => {
              setTargetScreenApp(mapModuleIdToScreenApp(moduleId));
              setActiveTab('interface');
            }}
            onOpenSynergies={() => setActiveTab('synergies')}
            onOpenCatalog={() => setActiveTab('modules')}
            pokelarConfig={pokelarConfig}
            borsaItems={borsaItems}
            accessToken={accessToken}
            spreadsheetId={spreadsheetId}
          />
        )}

        {/* VIEW: Mobile More Hub (Android / Mobile Only) */}
        {isFramelessMobile && activeTab === 'more' && (
          <MobileMoreView
            setActiveTab={setActiveTab}
            onOpenDiceModal={openDefaultDiceModal}
            onOpenMasterModal={() => setMasterModalOpen(true)}
            hasMasterSheet={Boolean(masterSpreadsheetId)}
            user={user}
            hasActiveDriveToken={Boolean(accessToken)}
            onReconnectDrive={handleReconnectDrive}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
          />
        )}

        {/* VIEW: Google Drive PKMN Sheet Sync */}
        {activeTab === 'drive' && (
          <div className="space-y-6">
            <GoogleDrivePokemonSync
              onPokemonLoaded={handlePokemonLoaded}
              activePokemonCount={pokemonSquad.length}
            />
            <div className="flex justify-end">
              <button
                onClick={() => {
                  pokelarAudio.playClick();
                  setActiveTab('interface');
                }}
                className="min-h-[44px] px-4 py-2 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                {isFramelessMobile
                  ? 'Torna al Terminale →'
                  : 'Visualizza Squadra sullo Schermo PokéLar →'}
              </button>
            </div>
          </div>
        )}

        {/* VIEW 3: Module Catalogue & Slot Configurator */}
        {activeTab === 'modules' && (
          <SlotManager
            slot1={slot1}
            slot2={slot2}
            slot3={slot3}
            onSetSlot={handleSetSlot}
            onLaunchTest={handleLaunchTest}
            onOpenSynergies={() => setActiveTab('synergies')}
            pokelarConfig={pokelarConfig}
            onOpenTouchScreen={(moduleId) => {
              setTargetScreenApp(mapModuleIdToScreenApp(moduleId));
              setActiveTab('interface');
            }}
          />
        )}

        {/* VIEW 4: Combined Effects & Synergy Matrix */}
        {activeTab === 'synergies' && (
          <SynergiesView
            slot1={slot1}
            slot2={slot2}
            slot3={slot3}
            onLaunchTest={handleLaunchTest}
            onGoToSlots={() => setActiveTab(isFramelessMobile ? 'chassis' : 'modules')}
          />
        )}

        {/* VIEW 5: Items Catalog (Enciclopedia Strumenti & Magazzino Silph) */}
        {activeTab === 'items' && (
          <SilphDatasheetModal
            key="items-catalog"
            viewMode="items_catalog"
            initialTab="items"
            onClose={() => setActiveTab(isFramelessMobile ? 'more' : 'interface')}
            itemCatalog={itemCatalog}
            accessToken={accessToken}
            spreadsheetId={spreadsheetId}
            spreadsheetTitle={spreadsheetTitle}
            masterSpreadsheetId={masterSpreadsheetId}
            masterEncyclopedias={masterEncyclopedias}
            onRefreshMasterEncyclopedias={() => handleRefreshMasterEncyclopedias(true)}
            onOpenMasterConfig={() => setMasterModalOpen(true)}
            borsaItems={borsaItems}
            onBorsaItemsChange={handleBorsaItemsChange}
          />
        )}

        {/* VIEW 6: Technical Datasheet (Hardware, Mosse & Abilità) */}
        {activeTab === 'datasheet' && (
          <SilphDatasheetModal
            key="technical-datasheet"
            viewMode="datasheet"
            initialTab="hardware"
            onClose={() => setActiveTab(isFramelessMobile ? 'more' : 'interface')}
            itemCatalog={itemCatalog}
            accessToken={accessToken}
            spreadsheetId={spreadsheetId}
            spreadsheetTitle={spreadsheetTitle}
            masterSpreadsheetId={masterSpreadsheetId}
            masterEncyclopedias={masterEncyclopedias}
            onRefreshMasterEncyclopedias={() => handleRefreshMasterEncyclopedias(true)}
            onOpenMasterConfig={() => setMasterModalOpen(true)}
            borsaItems={borsaItems}
            onBorsaItemsChange={handleBorsaItemsChange}
          />
        )}
      </main>

      {/* D6 Dice Simulator Modal */}
      <DiceSimulatorModal
        isOpen={diceModalOpen}
        onClose={() => {
          setDiceModalOpen(false);
          setDiceAutoRoll(false);
          setDiceCustomTitle(null);
        }}
        initialModuleId={diceTargetModule}
        slot1={slot1}
        slot2={slot2}
        slot3={slot3}
        initialDiceCount={diceInitialCount}
        customActionTitle={diceCustomTitle}
        autoRoll={diceAutoRoll}
        accessToken={accessToken}
        spreadsheetId={spreadsheetId}
        masterSpreadsheetId={masterSpreadsheetId}
        pokelarConfig={pokelarConfig}
        borsaItems={borsaItems}
        onReturnToModuleScreen={(modId) => {
          setDiceModalOpen(false);
          setActiveTab('interface');
          setTargetScreenApp(mapModuleIdToScreenApp(modId));
        }}
      />

      {/* Master Admin Google Sheet Configurator Modal */}
      <MasterAdminModal
        isOpen={masterModalOpen}
        onClose={() => setMasterModalOpen(false)}
        accessToken={accessToken}
        itemCatalog={itemCatalog}
        onMasterSheetUpdated={(id, freshToken) => {
          setMasterSpreadsheetId(id);
          if (freshToken) setAccessToken(freshToken);
        }}
        onEncyclopediasUpdated={() => handleRefreshMasterEncyclopedias(true)}
      />

      {/* Offline Connectivity Toast */}
      <OfflineIndicator hasBottomNav={isFramelessMobile} />

      {/* Mobile Fixed Bottom Navigation Bar (Android / Smartphone) vs Desktop Footer */}
      {isFramelessMobile ? (
        <MobileBottomNav
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          installedCount={installedCount}
          pokemonCount={activePokemonCount}
        />
      ) : (
        <footer className="border-t border-slate-900 bg-slate-950/80 py-4 px-4 sm:px-8 text-center text-xs text-slate-400 font-mono">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
            <div>
              <span>PokéLar · Progetto Silph Corporation</span>
            </div>
            <div className="flex items-center gap-3 text-slate-400">
              <span>Google Drive PKMN Integrato</span>
              <span aria-hidden="true">·</span>
              <span>Regola D6: 4, 5, 6 = Successo</span>
              <span aria-hidden="true">·</span>
              <span>3 Slot Hardware Attivi</span>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
