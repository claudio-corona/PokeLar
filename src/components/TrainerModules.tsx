import type { ModuleDefinitionEntry, PokelarConfig } from '../types/pokelar';
import { CompactTable, FieldGroup, masterField as field, NumberStepper } from './MasterRecordFields';

export const canonicalModuleId = (id: string) => id.toUpperCase() === 'NERO' ? 'ROCKET' : id.toUpperCase();

export function TrainerModules({ config, definitions, onChange }: {
  config: PokelarConfig; definitions: ModuleDefinitionEntry[]; onChange: (config: PokelarConfig) => void;
}) {
  // The player's device still uses the legacy alias NERO for the hardware slot.
  const slots = (config.installedSlots ?? ['', '', '']).map(canonicalModuleId) as NonNullable<PokelarConfig['installedSlots']>;
  const moduleIds = [...new Set([...definitions.map((entry) => entry.moduleId), ...config.installableModuleIds,
    ...slots, ...(config.hasBlackModule ? ['ROCKET'] : [])].map(canonicalModuleId))].filter(id=>Boolean(id)&&id!=='ACCESS');
  const isUnlocked = (id: string) => id === 'ROCKET' ? Boolean(config.hasBlackModule) : config.installableModuleIds.includes(id);
  const level = (id: string) => id === 'ROCKET' ? config.blackModuleLevel : id === 'DEX' ? config.dexLevel : config.moduleLevels[id];
  return <div className="space-y-3">
    {config.accessLevel!=null&&<FieldGroup title="ACCESS · Permanente, fuori slot"><NumberStepper label="Livello ACCESS" value={config.accessLevel} min={1} max={3} onChange={value=>onChange({...config,accessLevel:value??1})}/></FieldGroup>}
    <FieldGroup title="Slot attivi">
      <div className="grid gap-2 sm:grid-cols-3">
        {slots.map((active, index) => <label key={index} className="text-sm">Slot {index + 1}
          <select className={field} value={active} onChange={(event) => onChange({ ...config,
            installedSlots: slots.map((id, slot) => slot === index ? event.target.value : id) as PokelarConfig['installedSlots'],
          })}>
            <option value="">Vuoto</option>
            {moduleIds.filter((id) => id === active || (isUnlocked(id) && !slots.includes(id))).map((id) =>
              <option key={id} value={id}>{id}</option>)}
          </select>
        </label>)}
      </div>
    </FieldGroup>
    <CompactTable headings={['ID modulo', 'Sbloccato', 'Livello']}>
      {moduleIds.map((id) => <tr key={id}>
        <td className="px-3 py-2 font-mono font-medium text-cyan-200">{id}</td>
        <td className="px-3 py-2"><input type="checkbox" aria-label={`Sblocca ${id}`} checked={isUnlocked(id)} onChange={(event) => {
          const checked = event.target.checked;
          onChange({ ...config,
            ...(id === 'ROCKET' ? { hasBlackModule: checked } : { installableModuleIds: checked
              ? [...config.installableModuleIds, id]
              : config.installableModuleIds.filter((value) => value !== id) }),
            installedSlots: checked ? slots : slots.map((value) => value === id ? '' : value) as PokelarConfig['installedSlots'],
          });
        }} /></td>
        <td className="w-40 px-3 py-2">{isUnlocked(id) && <NumberStepper label={`Livello ${id}`} value={level(id) ?? 1} min={1} max={3}
          onChange={(value) => onChange({ ...config, ...(id === 'ROCKET' ? { blackModuleLevel: value ?? 1 } : id === 'DEX'
            ? { dexLevel: value ?? 1 } : { moduleLevels: { ...config.moduleLevels, [id]: value ?? 1 } }) })} />}</td>
      </tr>)}
    </CompactTable>
  </div>;
}
