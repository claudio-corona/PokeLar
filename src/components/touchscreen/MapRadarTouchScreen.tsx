import {DeviceHeaderButton} from '../DeviceHeader';
import type {BoundCampaignClient} from '../../services/campaignSession';
import {MapHistoryWorkspace} from '../locations/react/MapHistoryWorkspace';
import { useState, useEffect, useRef } from 'react';
import { useLocationMedia } from './useLocationMedia';
import {
  MapPin,
  Radar as RadarIcon,
  Waves,
  Maximize2,
  Minimize2,
  Compass,
  ArrowLeft,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  AlertCircle,
  ExternalLink,
  Lock,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  X,
  Crosshair
} from 'lucide-react';
import { pokelarAudio } from '../../utils/audio';
import { MasterResponseCard } from './MasterResponseCard';
import { fetchPublishedLocationsFromDb } from '../../services/cloudDbClient';
import { getBackendSessionToken } from '../../services/googleAuth';

import type { LocationEntry } from '../../types/pokelar';

interface LocationImage { id: string; name: string; url: string; size?: string; webViewLink?: string; }

interface MapRadarTouchScreenProps {
  campaignClient?:BoundCampaignClient;
  hasMap: boolean;
  hasRadar: boolean;
  hasSonar: boolean;
  onLaunchTest?: (moduleId: string) => void;
  onLaunchCustomDice?: (actionName: string, diceCount: number, moduleId?: string) => void;
  onBack: () => void;
  onSignIn?: () => void;
}

export function MapRadarTouchScreen({
  campaignClient,
  hasMap,
  hasRadar,
  hasSonar,
  onBack,
  onSignIn
}: MapRadarTouchScreenProps) {
  // Determine initial active sub-tab
  const initialTab = hasRadar ? 'radar' : hasMap ? 'map' : 'sonar';
  const [activeTab, setActiveTab] = useState<'radar' | 'map' | 'sonar'>(initialTab);
  const [radarRange, setRadarRange] = useState<'50m' | '100m' | '250m'>('100m');

  // Stato della mappa
  const [storedLocations, setLocations] = useState<LocationEntry[]>([]);
  const [storedMapImages, setMapImages] = useState<LocationImage[]>([]);
  const [selectedMapIndex, setSelectedMapIndex] = useState<number>(0);
  const [mediaRevision,setMediaRevision] = useState(0);
  const listGeneration = useRef(0);
  const [loadedSession,setLoadedSession] = useState<string|null>(null);
  const [isLoadingMaps, setIsLoadingMaps] = useState<boolean>(false);
  const [mapError, setMapError] = useState<string | null>(null);

  // Enlarged Modal View
  const [isMapModalOpen, setIsMapModalOpen] = useState<boolean>(false);
  const [modalZoom, setModalZoom] = useState<number>(100);

  const session = getBackendSessionToken();
  const connected = Boolean(session);
  const mapImages = connected && loadedSession === session ? storedMapImages : [];
  const locations = connected && loadedSession === session ? storedLocations : [];
  const loadMapImages = async () => {
    const generation = ++listGeneration.current;
    setLoadedSession(null);
    if (!connected) {
      setMapImages([]);
      setLocations([]);
      setIsLoadingMaps(false);
      setMediaRevision(value=>value+1);
      return;
    }

    setIsLoadingMaps(true);
    setMapError(null);
    setMapImages([]);
    setLocations([]);

    try {
      const locations = await fetchPublishedLocationsFromDb();
      if (generation !== listGeneration.current || session !== getBackendSessionToken()) return;
      setLocations(locations);
      const images = locations.flatMap((location) => location.map_image_url
        ? [{ id: String(location.id), name: location.name, url: location.map_image_url }] : []);
      setMapImages(images);
      const index = selectedMapIndex < images.length ? selectedMapIndex : 0;
      setSelectedMapIndex(index);
      setLoadedSession(session);
      setMediaRevision(value=>value+1);
    } catch (err: any) {
      if (generation !== listGeneration.current || session !== getBackendSessionToken()) return;
      console.warn('Error loading map images:', err);
      setMapError(err.message || 'Errore durante la lettura delle mappe della campagna');
    } finally {
      if(generation === listGeneration.current) setIsLoadingMaps(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'map') {
      loadMapImages();
    }
    return () => {++listGeneration.current;};
  }, [activeTab, session]);

  // Handle ESC key to reduce/close the enlarged map modal
  useEffect(() => {
    if (!isMapModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMapModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMapModalOpen]);

  // When selected map index changes
  const handleSelectMapIndex = async (index: number) => {
    if (index < 0 || index >= mapImages.length || !connected) return;
    pokelarAudio.playClick();
    setSelectedMapIndex(index);
  };

  const currentMap = mapImages[selectedMapIndex] || null;
  const media = useLocationMedia(activeTab === 'map' && !isLoadingMaps ? currentMap?.url ?? null : null,session,mediaRevision);
  const activeMapBlobUrl = media.url;

  return (
    <div className="space-y-3">
      {/* Top Header Bar */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-full bg-cyan-600/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
            <Compass className="w-3.5 h-3.5" />
          </div>
          <div>
            <span className="text-xs font-bold text-slate-100 uppercase tracking-wider">Mappa & Radar</span>
            <span className="text-[10px] text-cyan-400 font-mono ml-2">Telemetria Silph</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {activeTab === 'map' && connected && !campaignClient && (
            <DeviceHeaderButton kind="refresh"
              onClick={() => {
                pokelarAudio.playClick();
                loadMapImages();
              }}
              disabled={isLoadingMaps}
              className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-cyan-300 border border-slate-800 text-[10px] flex items-center gap-1 font-mono transition-colors cursor-pointer disabled:opacity-50"
              title="Ricarica mappe dei luoghi"
            >
              <RefreshCw className={`w-3 h-3 ${isLoadingMaps ? 'animate-spin text-cyan-400' : ''}`} />
              <span className="hidden sm:inline">Aggiorna Mappa</span>
            </DeviceHeaderButton>
          )}

          <DeviceHeaderButton kind="back"
            onClick={() => {
              pokelarAudio.playClick();
              onBack();
            }}
            className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 text-[10px] flex items-center gap-1 font-mono transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3 h-3" />
            <span>Indietro</span>
          </DeviceHeaderButton>
        </div>
      </div>

      {/* Sub Tabs based on installed modules */}
      <div className="flex items-center gap-1.5 p-1 bg-slate-900 rounded-lg border border-slate-800 text-xs">
        {hasRadar && (
          <button
            onClick={() => {
              pokelarAudio.playClick();
              setActiveTab('radar');
            }}
            className={`flex-1 py-1.5 px-2 rounded-md font-medium text-center flex items-center justify-center gap-1.5 transition-all ${
              activeTab === 'radar'
                ? 'bg-sky-950/90 text-sky-300 border border-sky-500/40 font-bold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-850'
            }`}
          >
            <RadarIcon className="w-3.5 h-3.5 text-sky-400" />
            <span>Radar Telemetria</span>
          </button>
        )}

        {hasMap && (
          <button
            onClick={() => {
              pokelarAudio.playClick();
              setActiveTab('map');
            }}
            className={`flex-1 py-1.5 px-2 rounded-md font-medium text-center flex items-center justify-center gap-1.5 transition-all ${
              activeTab === 'map'
                ? 'bg-cyan-950/90 text-cyan-300 border border-cyan-500/40 font-bold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-850'
            }`}
          >
            <MapPin className="w-3.5 h-3.5 text-cyan-400" />
            <span>Mappa Tattica</span>
          </button>
        )}

        {hasSonar && (
          <button
            onClick={() => {
              pokelarAudio.playClick();
              setActiveTab('sonar');
            }}
            className={`flex-1 py-1.5 px-2 rounded-md font-medium text-center flex items-center justify-center gap-1.5 transition-all ${
              activeTab === 'sonar'
                ? 'bg-teal-950/90 text-teal-300 border border-teal-500/40 font-bold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-850'
            }`}
          >
            <Waves className="w-3.5 h-3.5 text-teal-400" />
            <span>Eco Sonar</span>
          </button>
        )}
      </div>

      {/* VIEW: RADAR */}
      {activeTab === 'radar' && hasRadar && (
        <div className="space-y-3">
          {/* Animated Radar Canvas Simulation */}
          <div className="relative w-full h-48 bg-slate-950 rounded-xl border border-sky-500/30 overflow-hidden flex items-center justify-center shadow-inner">
            {/* Concentric rings */}
            <div className="absolute w-40 h-40 rounded-full border border-sky-500/20" />
            <div className="absolute w-28 h-28 rounded-full border border-sky-500/30" />
            <div className="absolute w-14 h-14 rounded-full border border-sky-500/40" />
            <div className="absolute w-full h-[1px] bg-sky-500/20" />
            <div className="absolute h-full w-[1px] bg-sky-500/20" />

            {/* Sweep radar gradient animation */}
            <div className="absolute w-40 h-40 rounded-full overflow-hidden pointer-events-none radar-sweep">
              <div className="w-1/2 h-1/2 origin-bottom-right bg-gradient-to-tr from-sky-400/40 to-transparent" />
            </div>

            {/* Trainer center blip */}
            <div className="relative z-10 w-3 h-3 rounded-full bg-cyan-400 shadow-[0_0_10px_#06b6d4] border-2 border-white flex items-center justify-center">
              <span className="w-1 h-1 rounded-full bg-slate-950" />
            </div>

            {/* Blip 1: Pikachu */}
            <div className="absolute top-10 right-14 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
              <span className="text-[9px] font-mono bg-slate-900/90 text-amber-300 px-1 py-0.2 rounded border border-amber-500/30">
                Pikachu (24m)
              </span>
            </div>

            {/* Blip 2: Unknown presence */}
            <div className="absolute bottom-11 left-12 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-rose-400" />
              <span className="text-[9px] font-mono bg-slate-900/90 text-rose-300 px-1 py-0.2 rounded border border-rose-500/30">
                Presenza (43m)
              </span>
            </div>

            {/* Range selector badge */}
            <div className="absolute top-2 right-2 flex gap-1">
              {(['50m', '100m', '250m'] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => {
                    pokelarAudio.playClick();
                    setRadarRange(r);
                  }}
                  className={`px-1.5 py-0.5 rounded text-[9px] font-mono ${
                    radarRange === r
                      ? 'bg-sky-600 text-white font-bold'
                      : 'bg-slate-900/80 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {/* Risposta Master */}
          <MasterResponseCard
            moduleId="RADAR"
            accentColor="blue"
          />
        </div>
      )}

      {/* Mappa della campagna */}
      {activeTab==='map'&&hasMap&&campaignClient&&<MapHistoryWorkspace client={campaignClient}/>}
      {activeTab === 'map' && hasMap && !campaignClient && (
        <div className="space-y-3">
          {/* Risposta Master */}
          <MasterResponseCard
            moduleId="MAP"
            accentColor="cyan"
          />

          {/* Map Preview Container / Card */}
          {activeMapBlobUrl ? (
            <div className="space-y-2">
              {/* Tactical Map Header Bar */}
              <div className="flex items-center justify-between text-xs px-1">
                <div className="flex items-center gap-1.5 overflow-hidden">
                  <MapPin className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span className="font-bold text-slate-200 truncate max-w-[200px]" title={currentMap?.name}>
                    {currentMap?.name}
                  </span>
                  {currentMap?.size && (
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">
                      ({currentMap.size})
                    </span>
                  )}
                </div>

                <button
                  onClick={() => {
                    pokelarAudio.playClick();
                    setModalZoom(100);
                    setIsMapModalOpen(true);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-md transition-all active:scale-95 cursor-pointer"
                  title="Apri a schermo intero"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Ingrandisci Mappa</span>
                </button>
              </div>

              {/* Multiple Maps Selector Switcher */}
              {mapImages.length > 1 && (
                <div className="p-1.5 bg-slate-900 rounded-lg border border-slate-800 flex items-center justify-between text-xs font-mono">
                  <button
                    onClick={() => handleSelectMapIndex(selectedMapIndex > 0 ? selectedMapIndex - 1 : mapImages.length - 1)}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
                    title="Mappa precedente"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>

                  <div className="flex items-center gap-1.5 text-[10px] text-slate-300">
                    <span className="font-bold text-cyan-400">
                      [{selectedMapIndex + 1}/{mapImages.length}]
                    </span>
                    <span>Seleziona Layer Cartografico</span>
                  </div>

                  <button
                    onClick={() => handleSelectMapIndex(selectedMapIndex < mapImages.length - 1 ? selectedMapIndex + 1 : 0)}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
                    title="Mappa successiva"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Clickable Map Display Card */}
              <div
                onClick={() => {
                  pokelarAudio.playClick();
                  setModalZoom(100);
                  setIsMapModalOpen(true);
                }}
                className="group relative w-full h-56 bg-slate-950 rounded-xl border border-cyan-500/40 overflow-hidden cursor-pointer shadow-[inset_0_0_20px_rgba(0,0,0,0.8)] transition-all hover:border-cyan-400"
              >
                {/* Background Image */}
                <img
                  src={activeMapBlobUrl}
                  alt={currentMap?.name || 'Mappa Silph'}
                  className="w-full h-full object-cover select-none transition-transform duration-300 group-hover:scale-105"
                />

                {/* Tactical grid & corner crosshair overlays */}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-slate-950/30 pointer-events-none" />
                <div className="absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-cyan-400 pointer-events-none" />
                <div className="absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-cyan-400 pointer-events-none" />
                <div className="absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-cyan-400 pointer-events-none" />
                <div className="absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-cyan-400 pointer-events-none" />

                {/* Center Hover Action Pill */}
                <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                  <div className="px-3 py-1.5 rounded-full bg-cyan-950/90 border border-cyan-400 text-cyan-200 font-bold text-xs flex items-center gap-1.5 shadow-2xl backdrop-blur-sm">
                    <Maximize2 className="w-4 h-4 text-cyan-400" />
                    <span>Tocca per Ingrandire</span>
                  </div>
                </div>

                {/* Bottom coordinates watermark */}
                <div className="absolute bottom-2 left-3 text-[9px] font-mono text-cyan-300/80 pointer-events-none">
                  SILPH GPS · GRID 37°N 140°E · PROIEZIONE ORTOGONALE
                </div>
              </div>
            </div>
          ) : (
            /* Nessuna mappa disponibile */
            <div className="p-4 bg-slate-950 rounded-xl border border-cyan-500/30 text-center space-y-3">
              {!connected ? (
                <div className="space-y-2 max-w-sm mx-auto">
                  <div className="w-10 h-10 rounded-xl bg-cyan-600/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400 mx-auto">
                    <Lock className="w-5 h-5" />
                  </div>
                  <h4 className="text-xs font-bold text-slate-100">Accesso Google Richiesto</h4>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Accedi per visualizzare le mappe della campagna.
                  </p>
                  {onSignIn && (
                    <button
                      onClick={() => {
                        pokelarAudio.playClick();
                        onSignIn();
                      }}
                      className="px-3.5 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-bold text-xs rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1.5 shadow"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Accedi con Google</span>
                    </button>
                  )}
                </div>
              ) : (isLoadingMaps || media.loading) ? (
                <div className="py-8 space-y-2 font-mono text-xs text-cyan-300">
                  <RefreshCw className="w-6 h-6 animate-spin mx-auto text-cyan-400" />
                  <p>Ricerca file mappa in corso nella cartella Pokelar/MAP...</p>
                </div>
              ) : (
                <div className="py-6 space-y-3 max-w-sm mx-auto">
                  <div className="w-12 h-12 rounded-2xl bg-cyan-950/70 border border-cyan-500/30 flex items-center justify-center text-cyan-400 mx-auto">
                    <MapPin className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wide">
                      {mapError || media.error ? 'Mappa non disponibile' : 'Nessuna mappa presente in Pokelar/MAP'}
                    </h4>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {mapError || media.error || 'Le mappe dei luoghi vengono pubblicate dalla Console Master.'}
                    </p>
                  </div>

                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      onClick={() => {
                        pokelarAudio.playClick();
                        loadMapImages();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-slate-800 text-xs font-mono flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Aggiorna mappe</span>
                    </button>


                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'map' && locations.some((location) => location.loot.some((item) => !Number(item.is_collected))) && <section className="space-y-2 rounded border border-cyan-500/30 p-3">
        <h3 className="text-cyan-300">Oggetti raccoglibili</h3>
        <p className="text-slate-400 text-xs">La raccolta richiede l’approvazione del Master.</p>
        {locations.flatMap((location) => location.loot.filter((item) => !Number(item.is_collected)).map((item) =>
          <p key={item.id} className="block text-slate-200">{location.name} · {item.item_name} ×{item.quantity}</p>
        ))}
      </section>}
      {/* VIEW: SONAR */}
      {activeTab === 'sonar' && hasSonar && (
        <div className="space-y-3">
          {/* Risposta Master */}
          <MasterResponseCard
            moduleId="SONAR"
            accentColor="emerald"
          />
        </div>
      )}

      {/* ENLARGED FULLSCREEN / MAXIMIZED MAP MODAL */}
      {isMapModalOpen && activeMapBlobUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md flex flex-col p-2 sm:p-4 text-left"
          onClick={() => {
            // Close on backdrop if needed, or use close button
          }}
        >
          {/* Modal Header Bar */}
          <div className="flex items-center justify-between p-2 rounded-t-xl bg-slate-900 border border-slate-800 border-b-0 text-xs">
            <div className="flex items-center gap-2 overflow-hidden">
              <div className="w-6 h-6 rounded bg-cyan-500/20 border border-cyan-400/30 flex items-center justify-center text-cyan-400">
                <Compass className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-slate-100 truncate max-w-[240px] sm:max-w-md">
                  {currentMap?.name || 'Mappa Tattica Pokelar'}
                </div>
                <div className="text-[10px] text-cyan-400 font-mono">
                  Silph Cartografia Tattica · {currentMap?.size || 'HQ'}
                </div>
              </div>
            </div>

            {/* Zoom controls & Actions */}
            <div className="flex items-center gap-1 sm:gap-2">
              <div className="flex items-center gap-1 bg-slate-950 px-2 py-1 rounded-lg border border-slate-800 text-[11px] font-mono">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    pokelarAudio.playClick();
                    setModalZoom((z) => Math.max(25, z - 25));
                  }}
                  className="p-1 hover:text-cyan-300 transition-colors"
                  title="Riduci zoom"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="w-12 text-center text-cyan-300 font-bold">{modalZoom}%</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    pokelarAudio.playClick();
                    setModalZoom((z) => Math.min(300, z + 25));
                  }}
                  className="p-1 hover:text-cyan-300 transition-colors"
                  title="Aumenta zoom"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    pokelarAudio.playClick();
                    setModalZoom(100);
                  }}
                  className="p-1 text-slate-400 hover:text-slate-200 transition-colors ml-1 border-l border-slate-800 pl-1.5"
                  title="Ripristina 100%"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>

              {activeMapBlobUrl && (
                <a
                  href={activeMapBlobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-400 transition-colors hidden sm:flex items-center gap-1 text-[11px] font-mono"
                  title="Apri immagine originale"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}

              {/* Pulsante Riduci Mappa ben visibile */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  pokelarAudio.playClick();
                  setIsMapModalOpen(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md transition-all active:scale-95 cursor-pointer"
                title="Riduci mappa (Esc)"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Riduci Mappa</span>
              </button>
            </div>
          </div>

          {/* Modal Map Viewer (Scrollable & Pannable) */}
          <div className="flex-1 bg-slate-950 rounded-b-xl border border-slate-800 overflow-auto relative p-4 flex items-center justify-center">
            {/* Tactical background grid */}
            <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#38bdf8_1px,transparent_1px)] [background-size:24px_24px] pointer-events-none" />

            <div
              style={{
                transform: `scale(${modalZoom / 100})`,
                transformOrigin: 'center center',
                transition: 'transform 0.15s ease-out'
              }}
              className="max-w-none flex items-center justify-center shadow-2xl"
            >
              <img
                src={activeMapBlobUrl}
                alt={currentMap?.name || 'Mappa Ingrandita'}
                className="max-h-[80vh] max-w-[90vw] object-contain rounded-lg border border-cyan-500/30"
              />
            </div>

            {/* Corner Tactical HUD with secondary Riduci Mappa button */}
            <div className="absolute bottom-3 left-4 flex items-center gap-2 z-20">
              <div className="text-[10px] font-mono text-cyan-300 bg-slate-900/90 px-2 py-1 rounded border border-slate-800 shadow">
                MAPPA TATTICA SILPH CO. · ZOOM {modalZoom}%
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  pokelarAudio.playClick();
                  setIsMapModalOpen(false);
                }}
                className="px-2.5 py-1 rounded bg-rose-950/90 hover:bg-rose-900 text-rose-200 border border-rose-500/50 text-[10px] font-mono font-bold flex items-center gap-1 shadow cursor-pointer transition-colors"
                title="Riduci mappa"
              >
                <Minimize2 className="w-3 h-3 text-rose-400" />
                <span>Riduci Mappa</span>
              </button>
            </div>

            {mapImages.length > 1 && (
              <div className="absolute bottom-3 right-4 flex items-center gap-1 bg-slate-900/90 px-2 py-1 rounded border border-slate-800 z-10">
                <button
                  onClick={() => handleSelectMapIndex(selectedMapIndex > 0 ? selectedMapIndex - 1 : mapImages.length - 1)}
                  className="p-1 text-slate-400 hover:text-white"
                  title="Precedente"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="text-[10px] font-mono text-slate-300">
                  {selectedMapIndex + 1}/{mapImages.length}
                </span>
                <button
                  onClick={() => handleSelectMapIndex(selectedMapIndex < mapImages.length - 1 ? selectedMapIndex + 1 : 0)}
                  className="p-1 text-slate-400 hover:text-white"
                  title="Successiva"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
