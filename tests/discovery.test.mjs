import { test } from "node:test";
import assert from "node:assert/strict";
import { findCommunities, findEvents, listFilters, QueryError } from "../api/_discovery.js";
import { eventRegistration, tools } from "../api/mcp.js";
import { municipality, provinceOf } from "../api/_municipalities.js";
import { build, dedupe, normalize } from "../scripts/events.mjs";
import { coverage } from "../scripts/coverage.mjs";

const env = { now:new Date("2026-12-21T12:00:00Z") };
const sample = (source_id,fields = {}) => ({ source_id, source:"example", url:"https://example.org/" + source_id,
  title:"Cloud meetup", organizer:"Cloud Group", start:"2027-01-29", city:"Urduliz", trusted:true, ...fields });
const index = rows => ({ events:rows.map(e => normalize(e)), generated_at:env.now.toISOString() });

test("MCP advertises the same geography for groups and events", () => {
  const schema = name => tools().find(t => t.name === name).inputSchema.properties;
  for (const name of ["find_events","find_communities"]) {
    assert.equal(schema(name).radius_km.type, "string");
    assert.equal(schema(name).province.type, "string");
  }
  assert.deepEqual(schema("find_events").view.enum,["full","summary"]);
  assert.deepEqual(schema("find_events").series.enum,["all","next"]);
  assert.ok(schema("find_events").type.enum.includes("competition"));
  assert.equal(schema("find_communities").series,undefined);
});

test("distance uses municipalities, with accents, bilingual names, aliases and unambiguous INE codes", () => {
  const a = index([sample("u"), sample("remote",{online:true}), sample("a",{city:"Alicante"})]);
  const near = findEvents(a,{city:"Bilbo",radius_km:"20"},env);
  assert.equal(near.area.center,"Bilbao");
  assert.equal(near.total,1);
  assert.equal(near.events[0].nearest_city,"Urduliz");
  assert.ok(near.events[0].distance_km > 11 && near.events[0].distance_km < 14);
  // The same answer, but for what each says it understood.
  const byCode = findEvents(a,{city:"48020",radius_km:"20"},env);
  assert.deepEqual({...byCode,understood:null},{...near,understood:null});
  assert.equal(findEvents(a,{city:"Bilbao",radius_km:"2,5"},env).total,0);
  assert.equal(findEvents(a,{province:"Vizcaya"},env).total,1);
  assert.equal(findEvents(a,{province:"Alacant"},env).total,1);
  assert.equal(provinceOf("Alicante"),"Alacant");
  assert.equal(municipality("Pozuelo de Alarcón").province,"Madrid");
  assert.equal(municipality("Pozuelo","CM").province,"Albacete");
  assert.equal(municipality("Mieres","AS").province,"Asturias");
  assert.equal(municipality("Mieres","CT").province,"Girona");
  assert.equal(municipality("Donostia").code,municipality("San Sebastián").code);
  assert.equal(municipality("Las Palmas").province,"Las Palmas");
  assert.equal(municipality("Tenerife"),null);
  for (const args of [{province:"Portugal"},{radius_km:"20"},{city:"Barcelona",radius_km:"-1"},
      {city:"Bilbao",radius_km:"20",online:"true"},{city:"Mieres",radius_km:"100"},{city:"Atlantis",radius_km:"10"}])
    assert.throws(() => findEvents(a,args,env),QueryError);
  assert.doesNotThrow(() => findEvents(a,{city:"Mieres",province:"Asturias",radius_km:"10"},env));
});

test("multiple venues are counted once. Radius and province must match the same physical venue", () => {
  const a = index([sample("cities",{city:null,cities:["Cáceres","Mérida"],region_hint:"EX"})]);
  const f = listFilters(a,env);
  assert.deepEqual(f.provinces,{"Cáceres":1,Badajoz:1});
  assert.equal(f.total,1);
  const arg = {city:"Merida",radius_km:"5"};
  assert.equal(findEvents(a,arg,env).events[0].distance_km,0);
  assert.equal(findEvents(a,{...arg,province:"Caceres"},env).total,0);
  assert.equal(findEvents(a,{city:"Merida",province:"Caceres"},env).total,0);
  a.communities = [{id:"one",name:"One",format:"hybrid",cities:["Cáceres","Mérida"]},
    {id:"two",name:"Two",format:"online",cities:["Mérida"]}];
  const groups = findCommunities(a,arg,env);
  assert.equal(groups.total,1);
  assert.equal(groups.communities[0].nearest_city,"Mérida");
  assert.deepEqual(listFilters(a,env).communities.provinces,f.provinces);
  const stats = coverage(a,env.now);
  assert.equal(stats.provinces,2);
  assert.equal(stats.missing.length,48);
  assert.equal(stats.localities,2);
});

test("series group after date, price and exclusion filters, before pagination, without merging venues or hosts", () => {
  const a = index([1,2,3,4,5,6].map(day => sample(day,{start:"2027-02-0" + day, free:day !== 1, description:"long text"}))
    .concat(sample("host",{organizer:"Another",start:"2027-02-08"}),sample("venue",{venue:"Another",start:"2027-02-09"})));
  const args = {series:"next",limit:"1",view:"summary"};
  const compact = findEvents(a,args,env);
  assert.deepEqual([compact.total,compact.total_occurrences,compact.next_offset],[3,8,1]);
  assert.equal(listFilters(a,env).distinct_series,3);
  assert.equal(compact.events[0].series.matching_dates,6);
  assert.equal(compact.events[0].series.following.length,3);
  assert.equal(compact.events[0].description,undefined);
  assert.equal(compact.events[0].free,false);
  assert.equal(findEvents(a,{id:compact.events[0].id},env).events[0].description,"long text");
  assert.equal(findEvents(a,{...args,offset:"1"},env).events[0].organizer,"Another");
  const next = findEvents(a,{...args,free:"true",exclude:[a.events[1].id],to:"2027-02-04"},env);
  assert.deepEqual([next.total,next.total_occurrences,next.events[0].start],[1,2,"2027-02-03"]);
  assert.equal(findEvents(a,{...args,from:"2027-02-05"},env).events[0].series.matching_dates,2);
  assert.deepEqual([{},{series:"next"},{series:"all"},{community_id:"none"}].map(args => findEvents(a,args,env).total),[3,3,8,0]);
  // A group's agenda is every date. What a search without results counts and suggests is each event once.
  const group = {...a,events:a.events.map(e => ({...e,community_id:"cloud"}))};
  assert.deepEqual([findEvents(group,{community_id:"cloud"},env).total,findEvents(group,{community_id:"cloud",series:"next"},env).total],[8,2]);
  const missed = findEvents(a,{query:"cloud",city:"Vigo"},env).no_match;
  assert.deepEqual([missed.without.city,missed.nearest[0].events,missed.suggestions.length],[3,3,3]);
  assert.throws(() => findEvents(a,{view:"wrong"},env), QueryError);
  assert.throws(() => findEvents(a,{series:"wrong"},env), QueryError);
});

test("the jam organiser corrects the venue without replacing a primary citation or merging local sites", () => {
  const jam = "https://globalgamejam.org/jam-sites/2027/site";
  const a = index([sample("a",{source:"sarao",title:"GGJ27 Bilbao",city:"Bilbao",lat:43,register_url:jam}),
    sample("b",{source:"globalgamejam",city:"Urduliz",title:"GGJ27 42 Urduliz",url:jam,
      fallback_type:"hackathon",register_url:"https://example.org/ticket",venue:"42 Urduliz"}),
    sample("c",{source:"globalgamejam",title:"GGJ27 Other",fallback_type:"hackathon"})]);
  a.events = dedupe(a.events);
  const e = a.events[0];
  assert.deepEqual([a.events.length,e.source,e.city,e.lat,e.venue], [2,"sarao","Urduliz",null,"42 Urduliz"]);
  assert.equal(e.url,"https://example.org/a");
  assert.equal(e.register_url,"https://example.org/ticket");
  assert.ok(e.also.includes(jam));
  assert.equal(findEvents(a,{source:"globalgamejam"},env).total,2);
  const b = index([sample(1,{source:"sarao",title:"Gamejam Alicante 2027",city:"Alicante"}),
    sample(2,{source:"globalgamejam",title:"GGJ27 GameJam Alicante",city:"Sant Vicent del Raspeig"})]);
  assert.equal(dedupe(b.events).length,1);
  assert.equal(b.events[0].city,"Sant Vicent del Raspeig");
});

test("a jam venue survives a secondary feed outage only for the same occurrence", async () => {
  const site = "https://globalgamejam.org/jam-sites/2027/site";
  const listing = sample("a",{source:"sarao",title:"GGJ27 Bilbao",fallback_type:"hackathon",
    city:"Bilbao",lat:43,register_url:site});
  const official = sample("b",{source:"globalgamejam",city:"Urduliz",title:"GGJ27 42 Urduliz",url:site,
    fallback_type:"hackathon",register_url:"https://example.org/old",venue:"42 Urduliz"});
  const run = (previous,row,day,crawl = () => { throw new Error("blocked"); }) =>
    build({now:new Date("2026-12-" + day + "T12:00Z"),directory:[],previous,
      sources:{sarao:{crawl:() => [row]},globalgamejam:{crawl}}});
  const fresh = await run(null,listing,21,() => [official]);
  const updated = {...listing,register_url:"https://example.org/new",price_min:12,spots_left:2};
  const outage = await run(fresh,updated,22);
  const partial = await run(outage,updated,23,() => ({records:[],warning:"partial"}));
  for (const a of [outage,partial]) {
    const [e] = findEvents(a,{source:"globalgamejam"},env).events;
    assert.deepEqual([e.city,e.venue,e.lat,e.venue_last_seen,e.source_stale],
      ["Urduliz","42 Urduliz",undefined,"2026-12-21",true]);
    assert.ok(e.also.includes(site));
    assert.deepEqual([e.register_url,e.price_min,e.spots_left],[updated.register_url,12,2]);
  }
  const recovered = await run(partial,listing,24,() => [{...official,venue:"New venue"}]);
  assert.equal(recovered.events[0].venue,"New venue");
  assert.equal(recovered.events[0].venue_last_seen,undefined);
  for (const change of [{start:"2027-01-30"},{register_url:site + "-other"},{online:true}]) {
    const different = await run(outage,{...listing,...change},23);
    assert.equal(different.events[0].city,"Bilbao");
    assert.equal(different.events[0].venue_last_seen,undefined);
  }
});

test("existing bookmarks, sign-up and exclusions survive consolidating duplicate announcements", async () => {
  const rows = [sample(1,{source:"original",title:"Mobile World Congress 2027",city:"Barcelona"}),
    sample(2,{source:"one",title:"MWC Barcelona 2027",city:"Barcelona"})];
  const previous = index(rows);
  const old = previous.events[1].id;
  const options = { ...env, directory:[],sources:{original:{crawl:() => [rows[0]]},one:{crawl:() => [rows[1]]}} };
  const once = await build({...options,previous});
  const twice = await build({...options,previous:once});
  const switched = await build({...options,previous:twice,sources:{...options.sources,
    original:{crawl:() => { throw new Error("blocked"); }}}});
  assert.equal(switched.events[0].source,"one");
  for (const a of [once,twice,switched]) {
    assert.equal(a.events.length,1);
    assert.equal(findEvents(a,{id:old},env).events[0].id,previous.events[0].id);
    assert.equal(findEvents(a,{exclude:[old]},env).total,0);
    assert.equal((await eventRegistration(a,{id:old},env)).event.id,previous.events[0].id);
    assert.equal(findEvents(a,{query:"MWC",source:"one"},env).total,1);
  }
});
