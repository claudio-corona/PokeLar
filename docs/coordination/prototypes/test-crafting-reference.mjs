import {readFileSync} from "node:fs";
import {runFixtureChecks} from "./crafting-reference.mjs";
const names=["RICETTE.json","FORAGING_TABLES.json","CATALOGO_RIFERIMENTI.json","POSTAZIONI.json"];
const data=names.map(name=>JSON.parse(readFileSync(new URL("../../crafting-foraging/"+name,import.meta.url),"utf8")));
console.log(JSON.stringify(runFixtureChecks(...data),null,2));
