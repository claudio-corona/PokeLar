export function isFixedHealingPotion(name?: string | null): boolean {
  if (!name) return false;
  const norm = name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
  return (
    norm === 'pozione' ||
    norm === 'potion' ||
    norm === 'pozionepotion' ||
    norm === 'superpozione' ||
    norm === 'superpotion' ||
    norm === 'superpotionsuperpozione' ||
    norm === 'iperpozione' ||
    norm === 'hyperpotion' ||
    norm === 'hyperpotioniperpozione'
  );
}
