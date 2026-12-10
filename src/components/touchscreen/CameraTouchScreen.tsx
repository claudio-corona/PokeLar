import {DeviceHeaderButton} from '../DeviceHeader';
import type {BoundCampaignClient} from '../../services/campaignSession';
import { useState, useEffect, useRef } from 'react';
import { useLocationMedia } from './useLocationMedia';
import {
  Camera,
  Aperture,
  ZoomIn,
  ZoomOut,
  Dices,
  Image as ImageIcon,
  Sparkles,
  Maximize2,
  ArrowLeft,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  AlertCircle,
  ExternalLink,
  Lock,
  Focus
} from 'lucide-react';
import { pokelarAudio } from '../../utils/audio';
import { MasterResponseCard } from './MasterResponseCard';
import { fetchPublishedLocationsFromDb } from '../../services/cloudDbClient';
import { getBackendSessionToken } from '../../services/googleAuth';

interface LocationImage { id: string; name: string; url: string; webViewLink?: string; assetId?:number;locationId?:number; }

interface CameraTouchScreenProps {
  campaignClient?:BoundCampaignClient;
  onLaunchTest?: (moduleId: string) => void;
  onLaunchCustomDice?: (actionName: string, diceCount: number, moduleId?: string) => void;
  onBack: () => void;
  onSignIn?: () => void;
}

export function CameraTouchScreen({
  campaignClient,
  onBack,
  onSignIn
}: CameraTouchScreenProps) {
  const [zoomLevel, setZoomLevel] = useState<'1x' | '2x' | '5x' | '14x'>('1x');
  const [filterMode, setFilterMode] = useState<'standard' | 'night' | 'thermal' | 'macro'>('standard');
  const [isFlashing, setIsFlashing] = useState(false);

  // Stato immagini della fotocamera
  const [storedCameraImages, setCameraImages] = useState<LocationImage[]>([]);
  const [selectedImageIndex, setSelectedImageIndex] = useState<number>(0);
  const [mediaRevision,setMediaRevision] = useState(0);
  const listGeneration = useRef(0);
  const [loadedSession,setLoadedSession] = useState<string|null>(null);
  const [isLoadingPhotos, setIsLoadingPhotos] = useState<boolean>(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [captureBusy,setCaptureBusy]=useState(false);
  const captureRequest=useRef<{stamp:string;key:string}|null>(null);
  const [capturedPhotos, setCapturedPhotos] = useState<Array<{
    id: number;
    time: string;
    zoom: string;
    filter: string;
    imageName?: string;
  }>>([]);

  const session = getBackendSessionToken();
  const connected = Boolean(session);
  const cameraImages = connected && loadedSession === session ? storedCameraImages : [];
  const loadCameraImages = async () => {
    const generation = ++listGeneration.current;
    setLoadedSession(null);
    if (!connected) {
      setCameraImages([]);
      setIsLoadingPhotos(false);
      setMediaRevision(value=>value+1);
      return;
    }

    setIsLoadingPhotos(true);
    setPhotoError(null);
    setCameraImages([]);

    try {
      let images:LocationImage[];
      if(campaignClient){
        const {image}=await campaignClient.scoped<{image:{name:string;assetId:number;locationId:number;path:string}|null}>('/api/camera/current');
        images=image?[{id:String(image.assetId),name:image.name,url:image.path,assetId:image.assetId,locationId:image.locationId}]:[];
      }else{
        const locations=await fetchPublishedLocationsFromDb();
        images=locations.flatMap(location=>location.camera_image_url?[{id:String(location.id),name:location.name,url:location.camera_image_url}]:[]);
      }
      if(generation!==listGeneration.current||session!==getBackendSessionToken())return;
      setCameraImages(images);
      const index = selectedImageIndex < images.length ? selectedImageIndex : 0;
      setSelectedImageIndex(index);
      setLoadedSession(session);
      setMediaRevision(value=>value+1);
    } catch (err: any) {
      if (generation !== listGeneration.current || session !== getBackendSessionToken()) return;
      console.warn('Error loading camera images:', err);
      setPhotoError(err.message || 'Errore durante la lettura delle immagini della campagna');
    } finally {
      if(generation === listGeneration.current) setIsLoadingPhotos(false);
    }
  };

  const lastCameraSession = useRef(session);
  useEffect(() => {
    if (lastCameraSession.current !== session) {setCapturedPhotos([]);lastCameraSession.current = session;}
    loadCameraImages();
    return () => {++listGeneration.current;};
  }, [session]);

  // When selected image changes, download blob URL
  const handleSelectImageIndex = async (index: number) => {
    if (index < 0 || index >= cameraImages.length || !connected) return;
    pokelarAudio.playClick();
    setSelectedImageIndex(index);
  };

  const currentImage = cameraImages[selectedImageIndex] || null;
  const media = useLocationMedia(!isLoadingPhotos ? currentImage?.url ?? null : null,session,mediaRevision);
  const activeImageBlobUrl = media.url;

  const handleCapturePhoto = async () => {
    if(captureBusy||!currentImage||!activeImageBlobUrl||!campaignClient)return;
    const stamp=currentImage.locationId+':'+currentImage.assetId;
    if(captureRequest.current?.stamp!==stamp)captureRequest.current={stamp,key:crypto.randomUUID()};
    setCaptureBusy(true);setPhotoError(null);
    let docId:number;
    try{
      const result=await campaignClient.scoped<{documentId:number}>('/api/camera/current','POST',{locationId:currentImage.locationId,assetId:currentImage.assetId,requestKey:captureRequest.current.key});
      docId=result.documentId;captureRequest.current=null;
    }catch(e){setPhotoError(String(e));return;}finally{setCaptureBusy(false);}
    if(session!==getBackendSessionToken())return;
    pokelarAudio.playCameraShutter();
    setIsFlashing(true);
    setTimeout(() => setIsFlashing(false), 200);

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

    setCapturedPhotos((prev) => [
      {
        id: docId,
        time: timeStr,
        zoom: zoomLevel,
        filter: filterMode,
        imageName: currentImage ? currentImage.name : `FRAME_${timeStr.replace(/:/g, '')}`
      },
      ...prev.slice(0, 5)
    ]);
  };

  // Zoom scale classes
  const getZoomScaleClass = () => {
    switch (zoomLevel) {
      case '2x': return 'scale-125';
      case '5x': return 'scale-150';
      case '14x': return 'scale-200';
      case '1x':
      default: return 'scale-100';
    }
  };

  // Filter visual styles
  const getFilterStyle = (): React.CSSProperties => {
    switch (filterMode) {
      case 'night':
        return {
          filter: 'hue-rotate(85deg) brightness(1.25) contrast(1.35) saturate(1.4)',
        };
      case 'thermal':
        return {
          filter: 'contrast(2) saturate(2.2) hue-rotate(185deg) invert(0.15)',
        };
      case 'macro':
        return {
          filter: 'contrast(1.25) saturate(1.2) brightness(1.05)',
        };
      case 'standard':
      default:
        return {};
    }
  };

  return (
    <div className="space-y-3 text-left">
      {/* Top Header Bar */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-full bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400">
            <Camera className="w-3.5 h-3.5" />
          </div>
          <div>
            <span className="text-xs font-bold text-slate-100 uppercase tracking-wider">Modulo CAMERA</span>
            <span className="text-[10px] text-blue-400 font-mono ml-2">Sensore Ottico 4K</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {connected && (
            <DeviceHeaderButton kind="refresh"
              onClick={() => {
                pokelarAudio.playClick();
                loadCameraImages();
              }}
              disabled={isLoadingPhotos}
              className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-cyan-300 border border-slate-800 text-[10px] flex items-center gap-1 font-mono transition-colors cursor-pointer disabled:opacity-50"
              title="Ricarica immagini dei luoghi"
            >
              <RefreshCw className={`w-3 h-3 ${isLoadingPhotos ? 'animate-spin text-cyan-400' : ''}`} />
              <span className="hidden sm:inline">Aggiorna immagini</span>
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

      {/* Risposta Master */}
      <MasterResponseCard
        moduleId="CAMERA"
        accentColor="blue"
      />

      {/* 4K Viewfinder Screen */}
      <div className="relative w-full h-56 bg-slate-950 rounded-xl border border-blue-500/40 overflow-hidden flex items-center justify-center shadow-[inset_0_0_20px_rgba(0,0,0,0.8)]">
        {/* Shutter flash effect */}
        {isFlashing && (
          <div className="absolute inset-0 bg-white z-50 pointer-events-none transition-opacity duration-200" />
        )}

        {/* Immagine del soggetto */}
        {activeImageBlobUrl ? (
          <div className="absolute inset-0 overflow-hidden flex items-center justify-center">
            <img
              src={activeImageBlobUrl}
              alt={currentImage?.name || 'Feed ottico'}
              style={getFilterStyle()}
              className={`w-full h-full object-cover transition-transform duration-300 pointer-events-none select-none ${getZoomScaleClass()}`}
            />
            {/* Filter tinted overlay for night/thermal */}
            {filterMode === 'night' && (
              <div className="absolute inset-0 bg-emerald-950/25 mix-blend-color pointer-events-none" />
            )}
            {filterMode === 'thermal' && (
              <div className="absolute inset-0 bg-gradient-to-tr from-rose-950/30 via-amber-950/20 to-blue-950/30 mix-blend-overlay pointer-events-none" />
            )}
          </div>
        ) : (
          /* Empty state / Fallback simulated optical noise */
          <div className={`absolute inset-0 transition-colors duration-300 ${
            filterMode === 'night'
              ? 'bg-emerald-950/40'
              : filterMode === 'thermal'
              ? 'bg-gradient-to-tr from-rose-950/50 via-amber-950/30 to-blue-950/40'
              : filterMode === 'macro'
              ? 'bg-blue-950/30'
              : 'bg-slate-950'
          }`}>
            <div className="w-full h-full opacity-20 bg-[radial-gradient(#38bdf8_1px,transparent_1px)] [background-size:16px_16px]" />

            {/* Notice inside the viewfinder when no image is in the folder */}
            <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center z-10 pointer-events-auto">
              {!connected ? (
                <div className="space-y-2 max-w-xs bg-slate-950/85 p-3 rounded-lg border border-slate-800">
                  <div className="flex items-center justify-center gap-1.5 text-amber-400 text-xs font-bold">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Accesso Google Richiesto</span>
                  </div>
                  <p className="text-[10px] text-slate-400 font-mono">
                    Accedi per visualizzare le immagini dei luoghi.
                  </p>
                  {onSignIn && (
                    <button
                      onClick={() => {
                        pokelarAudio.playClick();
                        onSignIn();
                      }}
                      className="px-3 py-1 bg-blue-600 hover:bg-blue-500 text-slate-950 font-bold text-[10px] rounded-md transition-colors inline-block"
                    >
                      Connetti Google
                    </button>
                  )}
                </div>
              ) : (isLoadingPhotos || media.loading) ? (
                <div className="space-y-1.5 bg-slate-950/85 p-3 rounded-lg border border-cyan-500/30 font-mono text-[10px]">
                  <RefreshCw className="w-4 h-4 text-cyan-400 animate-spin mx-auto" />
                  <span className="text-cyan-300">Ricerca immagini in Pokelar/CAMERA...</span>
                </div>
              ) : (
                <div className="space-y-1.5 max-w-xs bg-slate-950/85 p-2.5 rounded-lg border border-blue-500/30 font-mono text-[10px]">
                  <div className="text-cyan-400 font-bold flex items-center justify-center gap-1">
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>{photoError || media.error ? 'Immagine non disponibile' : 'Nessuna foto in Pokelar/CAMERA'}</span>
                  </div>
                  <p className="text-slate-400 text-[9px] leading-tight">
                    {photoError || media.error || 'Le immagini dei luoghi vengono pubblicate dalla Console Master.'}
                  </p>

                </div>
              )}
            </div>
          </div>
        )}

        {/* Optical framing brackets and crosshair */}
        <div className="relative z-20 w-32 h-32 border border-blue-400/40 rounded-lg flex items-center justify-center pointer-events-none">
          <div className="w-2 h-2 rounded-full border border-blue-300 flex items-center justify-center">
            <span className="w-0.5 h-0.5 bg-blue-400 rounded-full" />
          </div>
          <div className="absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-cyan-400" />
          <div className="absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-cyan-400" />
          <div className="absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-cyan-400" />
          <div className="absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-cyan-400" />

          {/* Golden ratio grid lines */}
          <div className="absolute inset-x-0 top-1/3 h-[1px] bg-cyan-400/15 pointer-events-none" />
          <div className="absolute inset-x-0 bottom-1/3 h-[1px] bg-cyan-400/15 pointer-events-none" />
          <div className="absolute inset-y-0 left-1/3 w-[1px] bg-cyan-400/15 pointer-events-none" />
          <div className="absolute inset-y-0 right-1/3 w-[1px] bg-cyan-400/15 pointer-events-none" />
        </div>

        {/* Live Exposure Telemetry HUD overlay */}
        <div className="absolute top-2 left-2 text-[9px] font-mono text-cyan-300 bg-slate-900/90 px-2 py-0.5 rounded border border-slate-800 z-20 shadow">
          RAW 4K · 60 FPS · ISO 400 · f/2.0
        </div>

        <div className="absolute top-2 right-2 text-[9px] font-mono text-cyan-300 bg-slate-900/90 px-2 py-0.5 rounded border border-slate-800 z-20 shadow flex items-center gap-1.5">
          <span>ZOOM: {zoomLevel}</span>
          {cameraImages.length > 1 && (
            <span className="text-[8px] text-amber-300 font-bold bg-amber-950/80 px-1 rounded border border-amber-500/30">
              {selectedImageIndex + 1}/{cameraImages.length}
            </span>
          )}
        </div>

        {/* Target lock indicator */}
        <div className="absolute bottom-2 left-2 text-[9px] font-mono text-emerald-400 bg-slate-900/90 px-2 py-0.5 rounded border border-emerald-500/30 flex items-center gap-1 z-20 shadow">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
          <span>AF: BLOCCATO</span>
          {currentImage && (
            <span className="text-slate-400 max-w-[120px] truncate hidden sm:inline" title={currentImage.name}>
              · {currentImage.name}
            </span>
          )}
        </div>

        {/* Filter Indicator */}
        <div className="absolute bottom-2 right-2 text-[9px] font-mono text-slate-300 bg-slate-900/90 px-2 py-0.5 rounded border border-slate-800 uppercase z-20 shadow">
          FILTRO: {filterMode}
        </div>
      </div>

      {/* Multiple Image Selector Toolbar (if user uploaded multiple photos to Pokelar/CAMERA) */}
      {cameraImages.length > 1 && (
        <div className="p-1.5 bg-slate-900 rounded-lg border border-slate-800 flex items-center justify-between text-xs font-mono">
          <button
            onClick={() => handleSelectImageIndex(selectedImageIndex > 0 ? selectedImageIndex - 1 : cameraImages.length - 1)}
            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
            title="Soggetto precedente"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <div className="flex items-center gap-1.5 overflow-hidden text-[10px] text-slate-300">
            <ImageIcon className="w-3 h-3 text-cyan-400 shrink-0" />
            <span className="font-bold text-cyan-300 shrink-0">
              [{selectedImageIndex + 1}/{cameraImages.length}]
            </span>
            <span className="truncate max-w-[200px]" title={currentImage?.name}>
              {currentImage?.name}
            </span>
          </div>

          <button
            onClick={() => handleSelectImageIndex(selectedImageIndex < cameraImages.length - 1 ? selectedImageIndex + 1 : 0)}
            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
            title="Soggetto successivo"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Optical Controls: Zoom & Filter Toggles */}
      <div className="grid grid-cols-2 gap-2 text-xs">
        {/* Zoom Selector */}
        <div className="p-2 bg-slate-900 rounded-lg border border-slate-800 space-y-1">
          <span className="text-[10px] text-slate-400 font-mono block">Zoom Ottico Silph:</span>
          <div className="flex gap-1">
            {(['1x', '2x', '5x', '14x'] as const).map((z) => (
              <button
                key={z}
                onClick={() => {
                  pokelarAudio.playClick();
                  setZoomLevel(z);
                }}
                className={`flex-1 py-1 rounded text-[10px] font-mono font-bold transition-all ${
                  zoomLevel === z
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200'
                }`}
              >
                {z}
              </button>
            ))}
          </div>
        </div>

        {/* Filter Selector */}
        <div className="p-2 bg-slate-900 rounded-lg border border-slate-800 space-y-1">
          <span className="text-[10px] text-slate-400 font-mono block">Filtro Sensore:</span>
          <div className="flex gap-1">
            {[
              { id: 'standard', label: 'STD' },
              { id: 'night', label: 'IR' },
              { id: 'thermal', label: 'TERM' },
              { id: 'macro', label: 'MAC' }
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => {
                  pokelarAudio.playClick();
                  setFilterMode(f.id as any);
                }}
                className={`flex-1 py-1 rounded text-[10px] font-mono font-bold transition-all ${
                  filterMode === f.id
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Shutter Capture Button */}
      <div className="flex gap-2">
        <button
          disabled={captureBusy||!currentImage||!activeImageBlobUrl||!campaignClient}
          onClick={()=>void handleCapturePhoto()}
          className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-slate-950 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-md transition-all active:scale-95 cursor-pointer"
        >
          <Camera className="w-4 h-4" />
          <span>📸 SCATTA FOTO / REGISTRA FRAME 4K</span>
        </button>
      </div>

      {/* Captured Frames Mini-Gallery */}
      <div className="p-2 bg-slate-950 rounded-lg border border-slate-850 font-mono text-[10px] space-y-1">
        <div className="flex items-center justify-between text-slate-400 border-b border-slate-850 pb-1">
          <span className="flex items-center gap-1">
            <ImageIcon className="w-3 h-3 text-blue-400" />
            Registro Acquisizioni Recenti ({capturedPhotos.length})
          </span>
          <span className="text-cyan-400">Archivio foto Silph</span>
        </div>
        <div className="flex gap-2 overflow-x-auto py-1">
          {capturedPhotos.map((photo) => (
            <div
              key={photo.id}
              className="px-2 py-1.5 bg-slate-900 rounded border border-slate-800 text-[9px] shrink-0 space-y-0.5 min-w-[110px]"
            >
              <div className="text-slate-200 font-bold truncate max-w-[130px]" title={photo.imageName}>
                {photo.imageName || `FRAME_${photo.time.replace(/:/g, '')}`}
              </div>
              <div className="text-slate-500">{photo.time} · {photo.zoom} ({photo.filter})</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
