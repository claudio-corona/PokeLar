import { pokemonTypes, typeEffectiveness, typeModifier, pokemonTypeMatchups, type PokemonType } from './src/data/typeEffectiveness';
import manual from './manual-types.json';
const types = Object.keys(manual) as PokemonType[];
let n=0;
function check(actual: unknown, expected: unknown, label: string) {n++; if(actual!==expected)throw new Error(`${label}: ${JSON.stringify([actual,expected])}`);}
function expected(a: PokemonType, ds: PokemonType[]) {let v=0;for(const d of ds){const row=manual[d];if((row.immune as string[]).includes(a))return null;v+=Number((row.weak as string[]).includes(a))-Number((row.resist as string[]).includes(a));}return v;}
check(pokemonTypes.length,18,'types');
for(const d of types)for(const a of types)check(typeModifier(a,[d]),expected(a,[d]),`${a}/${d}`);
for(let i=0;i<types.length;i++)for(let j=i+1;j<types.length;j++)for(const a of types)check(typeModifier(a,[types[i],types[j]]),expected(a,[types[i],types[j]]),`${a}/${types[i]}/${types[j]}`);
check(typeEffectiveness.steel.resist.includes('flying'),true,'matrix steel/flying');
check(typeEffectiveness.steel.resist.includes('psychic'),true,'matrix steel/psychic');
check(pokemonTypeMatchups('Coleottero / Volante').veryResisted.includes('Lotta'),true,'Scyther');
check(pokemonTypeMatchups('Acciaio / Psico').veryResisted.includes('Psico'),true,'Metagross');
check(pokemonTypeMatchups('Coleottero Acciaio').weak.includes('Volante'),false,'Scizor');
check(pokemonTypeMatchups('Acciaio Volante').immune.includes('Terra'),true,'Skarmory');
check(pokemonTypeMatchups('Acciaio',{psychic:2}).veryWeak.includes('Psico'),true,'override');
check(pokemonTypeMatchups('Acciaio',{psychic:'immune'}).immune.includes('Psico'),true,'immunity override');
console.log(`TS: ${n} assertions PASS (same helper used by visible matrix and summary)`);
