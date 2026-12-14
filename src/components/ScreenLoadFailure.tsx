import {silphSecondary} from './silphTheme';

// A tab may still reference an old chunk after a deploy. Never reload an active session automatically.
export function screenLoadFailure() {
  return {default: ScreenLoadFailure};
}

function ScreenLoadFailure() {
  return <div role="alert" className="fixed inset-0 z-[9999] grid place-content-center gap-3 bg-slate-950/95 p-4 text-slate-100">
    <p>Schermata non disponibile. Verifica la connessione e ricarica PokéLar.</p>
    <button className={silphSecondary} onClick={() => window.location.reload()}>Ricarica PokéLar</button>
  </div>;
}
