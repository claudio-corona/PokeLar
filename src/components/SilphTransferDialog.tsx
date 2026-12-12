import { RefreshCw, X, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode, type KeyboardEvent, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { pokelarAudio } from '../utils/audio';
import { silphAction, silphClose, silphDialogSurface, silphHeader, silphMasterAction, silphTransferNotice } from './silphTheme';

export function SilphDialogHeader({ icon: Icon, title, titleId, subtitle, busy, master, actions, onClose }: {
  icon: LucideIcon;
  title: string;
  titleId?: string;
  subtitle?: string;
  busy?: boolean;
  master?: boolean;
  actions?: ReactNode;
  onClose: () => void;
}) {
  return <header className={`${silphHeader} flex items-center justify-between gap-2 p-3.5`}>
    <div className="flex min-w-0 items-center gap-2">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/15 text-cyan-400"><Icon className="h-4 w-4" /></span>
      <div className="min-w-0">
        <h3 id={titleId} className="font-display text-xs font-bold uppercase tracking-wider text-slate-100">{title}</h3>
        {subtitle && <p className="font-mono text-[10px] text-slate-400">{subtitle}</p>}
      </div>
    </div>
    <div className="flex shrink-0 items-center gap-2">{actions}<button type="button" aria-label="Chiudi" disabled={busy} onClick={onClose}
      className={master ? silphMasterAction : silphClose}>
      <X className="h-4 w-4" />
    </button></div>
  </header>;
}

type SilphDialogProps = {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  bodyClassName?: string;
  editor?: boolean;
};

type Confirmation = {
  confirmLabel: string;
  busyLabel: string;
  busy: boolean;
  canConfirm: boolean;
  onConfirm: () => void | Promise<void>;
};

export function SilphTransferDialog({ icon, title, subtitle, onClose, summary, children, ...confirmation }:
  SilphDialogProps & Confirmation & {summary?: ReactNode}) {
  return <SilphDialog icon={icon} title={title} subtitle={subtitle} onClose={onClose} summary={summary} confirmation={confirmation}>
    {children}
  </SilphDialog>;
}

// Header, body, footer and focus behavior shared by Silph dialogs.
export function SilphDialog({ icon: Icon, title, subtitle, onClose, summary, children, confirmation, wide = false, bodyClassName = '', editor = false }:
  SilphDialogProps & {summary?: ReactNode; confirmation?: Confirmation}) {
  const busy = confirmation?.busy ?? false;
  const titleId = useId();
  const form = useRef<HTMLElement | null>(null);
  const Surface = editor ? 'div' : 'form';
  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    form.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  const close = () => {
    pokelarAudio.playClick();
    onClose();
  };
  return createPortal(<div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
    <Surface ref={(element:HTMLElement|null)=>{form.current=element;}} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
      className={`${silphDialogSurface} flex w-full ${wide ? "max-w-5xl max-h-[calc(100dvh-1.5rem)]" : "max-w-md max-h-full"} flex-col text-left outline-none`}
      onKeyDown={(event:KeyboardEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.target as Node)) return;
        if (event.key === 'Escape' && !busy) {
          event.stopPropagation();
          close();
        }
        if (event.key === 'Tab') {
          const focusable = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]')].filter(el=>el.tabIndex>=0&&!el.closest('[hidden], [inert]')&&el.getClientRects().length>0);
          const first = focusable[0];
          const last = focusable.at(-1);
          if (!first || !last) { event.preventDefault(); return; }
          const active = document.activeElement;
          if ((!event.shiftKey && active === last) || (event.shiftKey && (active === first || active === event.currentTarget))) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
          }
        }
      }}
      onSubmit={editor?undefined:(event:FormEvent<HTMLElement>) => { event.preventDefault(); if (confirmation?.canConfirm && !busy) void confirmation.onConfirm(); }}>
      <SilphDialogHeader icon={Icon} title={title} titleId={titleId} subtitle={subtitle} busy={busy} onClose={close} />
      <div className={'min-h-0 space-y-3.5 overflow-y-auto p-4 '+bodyClassName}>{children}</div>
      {summary && <div className={`${silphTransferNotice} mx-4 mb-4 shrink-0`}>{summary}</div>}
      {confirmation && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-800 bg-slate-950 p-3.5">
        <button type="button" disabled={busy} onClick={close}
          className="cursor-pointer rounded-lg bg-slate-800 px-3.5 py-2 font-mono text-xs font-bold text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-50">
          Annulla
        </button>
        <button type="submit" disabled={busy || !confirmation.canConfirm} className={silphAction}>
          {busy ? <RefreshCw className="size-3.5 animate-spin" /> : <Icon className="size-3.5" />}
          {busy ? confirmation.busyLabel : confirmation.confirmLabel}
        </button>
      </footer>}
    </Surface>
  </div>, document.body);
}

export function SilphTransferChoice({ group, value, selected, onSelect, name, description, icon: Icon, imageUrl, badge, warehouse, disabled }: {
  group: string;
  value: string;
  selected: boolean;
  onSelect: () => void;
  name: string;
  description?: string;
  icon?: LucideIcon;
  imageUrl?: string;
  badge?: string;
  warehouse?: boolean;
  disabled?: boolean;
}) {
  return <label className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border p-2.5 text-left transition-all
    focus-within:ring-2 focus-within:ring-cyan-500/60 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50
    ${warehouse ? selected ? 'border-emerald-400 bg-emerald-950/60 text-slate-100 shadow-sm' : 'border-emerald-500/30 bg-slate-950/80 text-slate-200 hover:border-emerald-500/60'
    : selected ? 'border-cyan-400 bg-cyan-950/60 text-slate-100 shadow-sm' : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'}`}>
    <input className="sr-only" type="radio" name={group} value={value} checked={selected} disabled={disabled} onChange={onSelect} />
    <div className="flex min-w-0 items-center gap-2.5">
      {imageUrl && <img src={imageUrl} alt="" className="size-7 shrink-0 rounded-lg bg-slate-900 object-contain" />}
      {Icon && <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${warehouse ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400' : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-400'}`}><Icon className="h-3.5 w-3.5" /></span>}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
          <span>{name}</span>
          {badge && <span className="rounded border border-emerald-500/40 bg-emerald-950 px-1.5 font-mono text-[9px] text-emerald-300">{badge}</span>}
        </div>
        {description && <div className="mt-0.5 truncate font-mono text-[10px] text-slate-400">{description}</div>}
      </div>
    </div>
    <span aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 rounded-full border ${selected ? warehouse ? 'border-emerald-300 bg-emerald-400' : 'border-cyan-300 bg-cyan-400' : 'border-slate-600'}`} />
  </label>;
}
