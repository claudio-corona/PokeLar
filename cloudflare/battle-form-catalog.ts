// The empty key identifies the base form. A missing key is never a base form.
export async function resolveBattleForm(db:D1Database,sourceId:number,form:string){
  const {results}=await db.prepare(`SELECT dst.id, f.form_key, t.template
    FROM species src JOIN species dst ON dst.dex=src.dex
    JOIN battle_form_keys f ON f.species=dst.id
    LEFT JOIN pokemon_templates t ON t.species=dst.id
    WHERE src.id=? AND src.dex<>'' AND f.form_key=? LIMIT 2`)
    .bind(sourceId,form).all<{id:number;form_key:string;template:string|null}>();
  if(results.length!==1||!results[0].template)return null;
  const row=results[0];
  return {speciesId:row.id,slug:row.form_key,template:JSON.parse(results[0].template) as Record<string,unknown>};
}
