// Pure TypeScript port of pure helpers from public/api/pokemon_mega.php and public/api/battle_mega.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

function slugText(raw:string):string{
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-+|-+$/g,'');
}

export function isMegaSpecies(species:{
  catalog_form_key?:string|null;
  name?:string|null;
  form_name?:string|null;
}):boolean{
  const combined=[species.catalog_form_key??'',species.name??'',species.form_name??''].join(' ');
  return /(?:^|-)mega(?:-|$)/.test(slugText(combined));
}

export function isMegaItemCategory(category:string):boolean{
  const slug=slugText(category);
  return ['megapietra','megapietre','mega-stone','mega-stones'].includes(slug);
}

export function isMegaDeviceName(name:string):boolean{
  const slug=slugText(name);
  return ['pietrachiave','key-stone','megabracciale','mega-bracelet'].includes(slug);
}

export function stripMegaPreviewCard<T extends Record<string,unknown>>(card:T):Record<string,unknown>{
  const allowed=[
    'name',
    'species',
    'dexNumber',
    'spriteUrl',
    'types',
    'stats',
    'socialStats',
    'skills',
    'hpMax',
    'willMax',
    'abilities',
    'moves',
  ];
  const out:Record<string,unknown>={};
  for(const key of allowed){
    if(Object.prototype.hasOwnProperty.call(card,key)) out[key]=card[key];
  }
  return out;
}

export function hasBattleMega(
  state:{battleForms?:Readonly<Record<string,{mega?:unknown}>>},
  pokemonId:number
):boolean{
  return Boolean(state.battleForms?.[String(pokemonId)]?.mega);
}

export function checkMegaStateReasons(opts:{
  active:boolean;
  isTurnOwner:boolean;
  trainerAlreadyUsedMega:boolean;
  hasActiveTransformation:boolean;
  hasPendingActions:boolean;
  isCharging:boolean;
  rechargeDue:number;
  hpCurrent:number|null;
  willCurrent:number|null;
  speciesMatchesBase:boolean;
  hasValidMegaDevice:boolean;
  hasLinkedMegaStone:boolean;
}):string[]{
  const reasons:string[]=[];
  if(!opts.active) reasons.push('Il Pokémon non è schierato.');
  if(!opts.isTurnOwner) reasons.push('Attendi il turno del Pokémon.');
  if(opts.trainerAlreadyUsedMega) reasons.push('L’Allenatore ha già usato la Megaevoluzione.');
  if(opts.hasActiveTransformation) reasons.push('È già attiva una trasformazione.');
  if(opts.hasPendingActions) reasons.push('Risolvi le azioni in attesa.');
  if(opts.isCharging) reasons.push('Il Pokémon è in carica.');
  if(opts.rechargeDue>0) reasons.push('Il Pokémon deve ricaricare.');
  if(opts.hpCurrent===null||opts.hpCurrent<=0) reasons.push('Il Pokémon è svenuto o non disponibile.');
  if(opts.willCurrent!==null&&opts.willCurrent<1) reasons.push('Serve almeno 1 punto Volontà.');
  if(!opts.speciesMatchesBase) reasons.push('La forma attuale è incompatibile.');
  if(!opts.hasValidMegaDevice) reasons.push('Il dispositivo Mega equipaggiato non è valido.');
  if(!opts.hasLinkedMegaStone) reasons.push('La Megapietra deve essere collegata a uno strumento disponibile nell’inventario.');
  return reasons;
}
