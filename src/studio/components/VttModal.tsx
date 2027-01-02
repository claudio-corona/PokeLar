import React, { useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Upload, X } from 'lucide-react';
import {
  extractWallSegments,
  serializeVttMap,
  validateVttMap,
  VttMapDocument,
} from '../vtt/schema';

interface VttModalProps {
  map: VttMapDocument;
  onClose: () => void;
  onImportMap: (next: VttMapDocument) => void;
}

export const VttModal: React.FC<VttModalProps> = ({ map, onClose, onImportMap }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const wallSegments = useMemo(() => extractWallSegments(map), [map]);
  const jsonText = useMemo(() => serializeVttMap(map), [map]);
  const previewText = useMemo(() => {
    const lines = jsonText.split('\n');
    return lines.length > 48
      ? `${lines.slice(0, 48).join('\n')}\n  /* ... (${lines.length - 48} righe totali nel file esportato) */`
      : jsonText;
  }, [jsonText]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(jsonText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${map.name.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}.vttmap.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const validated = validateVttMap(parsed);
        if (!validated) {
          setImportError('Il file non rispetta lo schema vttmap 1.0.0.');
          return;
        }
        setImportError(null);
        onImportMap(validated);
        onClose();
      } catch {
        setImportError('Impossibile leggere il JSON selezionato.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vtt-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[#2f3946] bg-[#161a20] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#28303b] px-5 py-3.5">
          <div>
            <h2 id="vtt-modal-title" className="font-display text-base font-semibold text-white">
              Esporta e integra nel VTT
            </h2>
            <p className="text-xs text-[#8c99a8]">
              Include griglia metrica, quote altimetriche, segmenti muro LOS, luci e punto spawn.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1.5 text-[#8c99a8] transition-colors hover:bg-[#232b36] hover:text-white"
            aria-label="Chiudi"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          {/* Riepilogo dati esportabili senza pill decorative */}
          <div className="grid grid-cols-2 gap-4 border-b border-[#28303b] pb-4 text-xs sm:grid-cols-5">
            <div>
              <p className="text-[#8c99a8]">Griglia</p>
              <p className="mt-0.5 font-mono text-sm font-medium text-white tabular-nums">
                {map.grid.cols}×{map.grid.rows}
              </p>
            </div>
            <div>
              <p className="text-[#8c99a8]">Segmenti LOS</p>
              <p className="mt-0.5 font-mono text-sm font-medium text-white tabular-nums">
                {wallSegments.length}
              </p>
            </div>
            <div>
              <p className="text-[#8c99a8]">Oggetti</p>
              <p className="mt-0.5 font-mono text-sm font-medium text-white tabular-nums">
                {map.props.length}
              </p>
            </div>
            <div>
              <p className="text-[#8c99a8]">Pokémon</p>
              <p className="mt-0.5 font-mono text-sm font-medium text-white tabular-nums">
                {(map.pokemon ?? []).length}
              </p>
            </div>
            <div>
              <p className="text-[#8c99a8]">Sorgenti luce</p>
              <p className="mt-0.5 font-mono text-sm font-medium text-white tabular-nums">
                {map.lights.length}
              </p>
            </div>
          </div>

          {/* Anteprima JSON */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#d6dee7]">Anteprima payload JSON</span>
              <span className="font-mono text-[#8c99a8] tabular-nums">
                {(jsonText.length / 1024).toFixed(1)} KB
              </span>
            </div>
            <pre className="max-h-60 overflow-auto rounded-md border border-[#28303b] bg-[#0d1014] p-3 font-mono text-[11px] leading-relaxed text-[#b5c2d1]">
              {previewText}
            </pre>
          </div>

          {importError && (
            <p className="rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {importError}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#28303b] bg-[#13171c] px-5 py-3">
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleFileChange}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 rounded-md border border-[#303a48] bg-[#1a2028] px-3 py-1.5 text-xs font-medium text-[#d6dee7] transition-colors hover:border-[#465468] hover:text-white"
            >
              <Upload className="h-3.5 w-3.5" />
              Importa JSON
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 rounded-md border border-[#303a48] bg-[#1a2028] px-3 py-1.5 text-xs font-medium text-[#d6dee7] transition-colors hover:border-[#465468] hover:text-white"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copiato' : 'Copia JSON'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="flex items-center gap-1.5 rounded-md bg-[#d97706] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#ea8814]"
            >
              <Download className="h-3.5 w-3.5" />
              Scarica .vttmap.json
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
