// Ported from Terminale-Silph 859f63e, theme palette only.
export type TerminalThemeId='corporate'|'scientific'|'industrial'|'security'|'medical'|'damaged'|'experimental'|'ancient';

export interface ThemePalette {
  id: TerminalThemeId;
  label: string;
  bgCanvas: string;
  bgPanel: string;
  border: string;
  accentText: string;
  accentBg: string;
  accentBorder: string;
  accentHex: string;
  headingText: string;
  bodyText: string;
  mutedText: string;
  scanlines?: boolean;
  glitch?: boolean;
}

export const TERMINAL_THEMES: Record<TerminalThemeId, ThemePalette> = {
  corporate: {
    id: 'corporate',
    label: 'Terminale aziendale',
    bgCanvas: 'bg-[#070B14]',
    bgPanel: 'bg-[#0D1424]',
    border: 'border-slate-800',
    accentText: 'text-cyan-400',
    accentBg: 'bg-cyan-500',
    accentBorder: 'border-cyan-500/40',
    accentHex: '#06B6D4',
    headingText: 'text-slate-100',
    bodyText: 'text-slate-200',
    mutedText: 'text-slate-400',
  },
  scientific: {
    id: 'scientific',
    label: 'Laboratorio scientifico',
    bgCanvas: 'bg-[#061018]',
    bgPanel: 'bg-[#0B1926]',
    border: 'border-sky-900/60',
    accentText: 'text-sky-400',
    accentBg: 'bg-sky-500',
    accentBorder: 'border-sky-500/40',
    accentHex: '#38BDF8',
    headingText: 'text-sky-50',
    bodyText: 'text-slate-200',
    mutedText: 'text-slate-400',
  },
  industrial: {
    id: 'industrial',
    label: 'Macchinario industriale',
    bgCanvas: 'bg-[#0B0D11]',
    bgPanel: 'bg-[#151921]',
    border: 'border-zinc-700/80',
    accentText: 'text-amber-400',
    accentBg: 'bg-amber-500',
    accentBorder: 'border-amber-500/40',
    accentHex: '#F59E0B',
    headingText: 'text-zinc-100',
    bodyText: 'text-zinc-200',
    mutedText: 'text-zinc-400',
  },
  security: {
    id: 'security',
    label: 'Sistema di sicurezza',
    bgCanvas: 'bg-[#0A080C]',
    bgPanel: 'bg-[#151018]',
    border: 'border-rose-950',
    accentText: 'text-rose-400',
    accentBg: 'bg-rose-600',
    accentBorder: 'border-rose-500/40',
    accentHex: '#F43F5E',
    headingText: 'text-rose-50',
    bodyText: 'text-slate-200',
    mutedText: 'text-slate-400',
  },
  medical: {
    id: 'medical',
    label: 'Terminale medico',
    bgCanvas: 'bg-[#061317]',
    bgPanel: 'bg-[#0A1F24]',
    border: 'border-emerald-900/60',
    accentText: 'text-emerald-400',
    accentBg: 'bg-emerald-500',
    accentBorder: 'border-emerald-500/40',
    accentHex: '#10B981',
    headingText: 'text-emerald-50',
    bodyText: 'text-slate-200',
    mutedText: 'text-slate-400',
  },
  damaged: {
    id: 'damaged',
    label: 'Terminale danneggiato',
    bgCanvas: 'bg-[#08090C]',
    bgPanel: 'bg-[#12141A]',
    border: 'border-amber-900/60',
    accentText: 'text-amber-300',
    accentBg: 'bg-amber-500',
    accentBorder: 'border-amber-400/50',
    accentHex: '#FBBF24',
    headingText: 'text-slate-100',
    bodyText: 'text-slate-300',
    mutedText: 'text-slate-500',
    scanlines: true,
    glitch: true,
  },
  experimental: {
    id: 'experimental',
    label: 'Apparecchiatura sperimentale',
    bgCanvas: 'bg-[#070816]',
    bgPanel: 'bg-[#10122B]',
    border: 'border-indigo-900/60',
    accentText: 'text-cyan-300',
    accentBg: 'bg-indigo-500',
    accentBorder: 'border-indigo-400/40',
    accentHex: '#818CF8',
    headingText: 'text-indigo-50',
    bodyText: 'text-slate-200',
    mutedText: 'text-slate-400',
  },
  ancient: {
    id: 'ancient',
    label: 'Tecnologia antica',
    bgCanvas: 'bg-[#0E0C09]',
    bgPanel: 'bg-[#191610]',
    border: 'border-stone-700/70',
    accentText: 'text-amber-400',
    accentBg: 'bg-amber-600',
    accentBorder: 'border-amber-500/40',
    accentHex: '#D97706',
    headingText: 'text-stone-100',
    bodyText: 'text-stone-200',
    mutedText: 'text-stone-400',
  },
};

