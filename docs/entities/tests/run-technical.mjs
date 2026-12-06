import {readFileSync} from "node:fs";
import {assert,evaluateSimplePuzzle,evaluateCircuitFixture,checkMachineFixture,documentPolicy,approveOutcome} from "../prototypes/reference.mjs";
function runSuite(catalog,f){
  let passed=0;const checks=[];
  function check(name,condition){assert(condition,name);passed++;checks.push(name)}
  check("catalog-12",catalog.puzzles.length===12&&new Set(catalog.puzzles.map(x=>x.id)).size===12&&!catalog.puzzles.some(x=>x.id==="node_connection"));
  check("catalog-11-components",new Set(catalog.puzzles.map(x=>x.component)).size===11);
  check("catalog-covered",catalog.puzzles.every(p=>[...f.puzzleCases,...f.circuitCases].some(x=>x.kind===p.id)));
  for(const c of f.puzzleCases){const r=evaluateSimplePuzzle(c.kind,c.config,c.submission,f.inventory);check(c.id,r.ok===c.expected&&(!c.feedback||r.exact===c.feedback.exact&&r.partial===c.feedback.partial))}
  for(const c of f.circuitCases)check(c.id,evaluateCircuitFixture(c.grid,c.overrides,f.inventory).ok===c.expected);
  for(const c of f.machineCases)check(c.id,checkMachineFixture(c.config,c.attempt,f.inventory).ok===c.expected);
  for(const c of f.documentCases)check(c.id,JSON.stringify(documentPolicy(c.ctx,c.doc,c.now))===JSON.stringify(c.expected));
  const state={revision:1,power:"off",quantity:2,receipts:{}},req={id:"demo-op",signature:"demo-signature",revision:1,status:"pending",decision:"approve",power:"on",consume:1},ctx={role:"master",authorized:true,revision:1};
  const original=JSON.stringify(state);const denied=approveOutcome(state,req,{...ctx,role:"player"});
  check("master-only",!denied.ok&&JSON.stringify(state)===original);
  const approved=approveOutcome(state,req,ctx);
  check("approved-once",approved.ok&&approved.state.power==="on"&&approved.state.quantity===1&&approved.state.revision===2&&JSON.stringify(state)===original);
  const replay=approveOutcome(approved.state,req,ctx);
  check("replay",replay.ok&&replay.replay===true&&replay.state.quantity===1);
  check("replay-conflict",!approveOutcome(approved.state,{...req,signature:"different"},ctx).ok);
  check("stale",!approveOutcome(approved.state,{...req,id:"another"},ctx).ok);
  check("revoked",!approveOutcome(state,req,{...ctx,authorized:false}).ok);
  check("overconsumption",!approveOutcome(state,{...req,consume:3},ctx).ok);
  const rejected=approveOutcome(state,{...req,decision:"reject"},ctx);
  check("reject-no-effect",rejected.ok&&rejected.state.power==="off"&&rejected.state.quantity===2);
  return {passed,failed:0,checks};
}
const load=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),"utf8"));
console.log(JSON.stringify(runSuite(load("../catalog/Puzzles.json"),load("../fixtures/technical-cases.json")),null,2));
