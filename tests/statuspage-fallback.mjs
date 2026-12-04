/* Statuspage API regression tests: run with node --experimental-default-type=module tests/statuspage-fallback.mjs */
import assert from "node:assert/strict";
import {runSource} from "../assets/core/source-engine.js?v=106.0.0";
import {render as renderCard} from "../assets/ui/card-template.js?v=106.0.0";
import {STATUS_LABELS,isActiveEvent} from "../assets/core/events.js?v=106.0.0";

globalThis.window={CloudStatusServiceParsers:{}};
const source={type:"statuspage",url:"https://status.openai.com/api/v2/incidents.json",label:"官方 API"};
const service={id:"openai",page:"https://status.openai.com",name:"OpenAI",desc:"ChatGPT",category:"ai"};
const history={incidents:[
  {id:"current",name:"Delayed Costs data in the Compliance API",status:"identified",created_at:"2026-10-14T17:00:44Z"},
  {id:"history1",name:"Resolved image issue",status:"resolved",created_at:"2026-10-14T10:18:07Z",resolved_at:"2026-10-14T10:58:07Z"},
  {id:"history2",name:"Resolved Codex issue",status:"resolved",created_at:"2026-10-14T07:05:44Z"},
  {id:"history3",name:"Resolved earlier event",status:"resolved",created_at:"2026-10-13T08:10:00Z"},
  {id:"unknown",name:"Status missing",created_at:"2026-10-12T00:00:00Z"}
]};

function fakeFetch(unresolved, incidents) {
  globalThis.fetch=async url => {
    if(url.endsWith("/incidents/unresolved.json")) {
      if(unresolved===null) return {ok:false,status:404};
      if(unresolved==="error") throw new Error("Network error");
      return {ok:true,json:async()=>({incidents:unresolved})};
    }
    if(url.endsWith("/incidents.json")) {
      if(incidents===null) return {ok:false,status:500};
      return {ok:true,json:async()=>incidents};
    }
    throw new Error("Unexpected URL "+url);
  };
}

// OpenAI regression: unresolved endpoint 404, but incidents.json has identified incident.
fakeFetch(null,history);
let result=await runSource(source,service);
assert.equal(result.activeEvents.length,1);
assert.equal(result.activeEvents[0].title,"Delayed Costs data in the Compliance API");
assert.equal(result.activeEvents[0].status,"identified");
assert.equal(result.activeEvents[0].url,"https://status.openai.com/incidents/current");
assert.equal(result.recentEvents.length,3);
assert.equal(result.health,"incident");
assert.equal(result.events.length,4);
const esc=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;");
const html=renderCard({...service,...result,loading:false},{
  escapeHtml:esc,statusLabels:STATUS_LABELS,isActiveEvent,
  formatRange:()=>"",formatReadTime:()=>"",lastRefresh:null
});
assert(html.indexOf("目前事件")>=0 && html.indexOf("最近 3 筆事件")>=0);
assert(html.indexOf("目前事件")<html.indexOf("最近 3 筆事件"));
assert(html.includes("Delayed Costs data in the Compliance API"));
assert(html.includes("已確認"));

// Both API endpoints work: unresolved remains primary, history is resolved-only.
fakeFetch([history.incidents[0]],history);
result=await runSource(source,service);
assert.equal(result.activeEvents.length,1);
assert.equal(result.recentEvents.length,3);

// Healthy: successful unresolved API with no active incidents.
fakeFetch([],{incidents:history.incidents.slice(1)});
result=await runSource(source,service);
assert.equal(result.activeEvents.length,0);
assert.equal(result.health,"normal");

// No unresolved endpoint and no explicit active status: do NOT infer normal.
fakeFetch(null,{incidents:history.incidents.slice(1)});
result=await runSource(source,service);
assert.equal(result.activeEvents.length,0);
assert.equal(result.health,null);

// Both fail: must propagate source failure rather than quietly treating as healthy.
fakeFetch(null,null);
await assert.rejects(()=>runSource(source,service),/Status API unavailable/);
console.log("Statuspage fallback regression: 5 cases passed");
