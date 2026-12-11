import { readFileSync } from "node:fs"
import assert from "node:assert/strict"
import test from "node:test"
import {decodeBoard, presentBoard, preferCurrentReport, outlookPublishError} from "../src/board.ts"
const seed = JSON.parse(readFileSync(new URL("../src/seed.json",import.meta.url),"utf-8"))

test("seed remains safe and complete and has both genuine Asia substitutes",()=>{
  assert.ok(decodeBoard(seed))
  assert.deepEqual(seed.regions.map(x=>x.id),["asia","europe","us"])
  assert.deepEqual(seed.regions[0].quotes.filter(x=>x.kind==="perpetual").map(x=>x.symbol),["BYBIT:EWYUSDT.P","BYBIT:EWJUSDT.P"])
  assert.ok(seed.regions[0].quotes.filter(x=>x.kind==="perpetual").every(q=>q.value.endsWith(" USDT")))
})
test("20:00 KST display handoff is separate from the edition timestamp",()=>{
  const before=presentBoard(seed,Date.parse("2026-12-10T19:59:59+09:00"))
  const after=presentBoard(seed,Date.parse("2026-12-10T20:00:00+09:00"))
  assert.equal(before.meta.session,"europe_us")
  assert.equal(after.meta.session,"us")
  assert.equal(after.meta.asOf,seed.meta.asOf)
  assert.equal(after.signals.length,4)
  assert.deepEqual(after.signals.map(x=>x.name),seed.regions.find(x=>x.id==="us").quotes.map(x=>x.name))
  assert.deepEqual(after.regions.map(x=>x.id),["asia","europe","us"])
  assert.ok(after.news.every(x=>x.scope==="us"))
})
test("closed market stays closed and malformed output is rejected",()=>{
  const weekend={...seed,meta:{...seed.meta,session:"closed"}}
  assert.equal(presentBoard(weekend,Date.parse("2026-12-12T20:00:00+09:00")).meta.session,"closed")
  assert.equal(decodeBoard({...seed,signals:seed.signals.slice(1)}),null)
  assert.equal(decodeBoard({...seed,sources:{unsafe:{name:"unsafe",detail:"",url:"javascript:alert(1)"}}}),null)
})

test("US handoff shows the independently written conclusion, not the risk text",()=>{
  const after=presentBoard(seed,Date.parse("2026-12-10T20:01:00+09:00"))
  assert.equal(after.outlook.title,seed.outlook.us.title)
  assert.equal(after.outlook.lead,seed.outlook.us.lead)
  assert.notEqual(after.outlook.lead,seed.risk.find(x=>x.id==="us").body)
  assert.equal(after.assets.find(x=>x.id==="equity").detail,"")
  assert.ok(after.outlook.focus[0].refs.every(k=>Object.hasOwn(after.sources,k)))
  assert.equal(decodeBoard({...seed,outlook:{...seed.outlook,us:{title:"missing lead"}}}),null)
})

test("a cached payload cannot overwrite a newer editorial revision at the same observation time",()=>{
  const {updatedAt,...olderMeta} = seed.meta
  const cached = {...seed,meta:{...olderMeta,headline:"Older cached copy"}}
  assert.equal(preferCurrentReport(seed,cached),seed)
  assert.equal(preferCurrentReport(cached,seed),seed)
  const later={...cached,meta:{...cached.meta,asOf:"2026-12-10T19:45:00+09:00"}}
  assert.equal(preferCurrentReport(seed,later),later)
})

const {us: _us, ...withoutUS} = seed.outlook
const beforeHandoff = Date.parse("2026-12-10T19:59:59+09:00")
const atHandoff = Date.parse("2026-12-10T20:00:00+09:00")

test("blank optional commentary is valid and only joint editions require a US conclusion",()=>{
  for (const session of ["asia", "us", "closed", "europe_us"]) {
    const joint = session === "europe_us"
    const board = decodeBoard({
      ...seed, meta:{...seed.meta,session,lead:""},
      regions:seed.regions.map(x=>({...x,analysis:""})),
      assets:seed.assets.map(x=>({...x,detail:""})),
      news:[], outlook:{...(joint ? seed.outlook : withoutUS),focus:[]},
    })
    assert.ok(board)
    assert.equal(outlookPublishError(board),null)
    if (!joint) assert.equal(presentBoard(board,atHandoff),board)
  }
})

test("publication rejects blank required titles and leads",()=>{
  for (const field of ["title","lead"]) {
    const overall = decodeBoard({...seed,outlook:{...seed.outlook,[field]:" \t "}})
    assert.ok(overall)
    assert.match(outlookPublishError(overall),/outlook\.title/)

    const us = {...seed.outlook.us,[field]:" \t "}
    const joint = decodeBoard({...seed,outlook:{...seed.outlook,us}})
    assert.ok(joint)
    assert.match(outlookPublishError(joint),/outlook\.us\.title/)
  }
})

test("old joint snapshots with missing or blank US conclusions keep quotes and show an explicit status",()=>{
  for (const outlook of [withoutUS,{...seed.outlook,us:{title:"  ",lead:"  "}}]) {
    const joint = decodeBoard({...seed,outlook})
    assert.ok(joint)
    assert.match(outlookPublishError(joint),/outlook\.us\.title/)
    assert.equal(presentBoard(joint,beforeHandoff),joint)
    const after = presentBoard(joint,atHandoff)
    assert.equal(after.meta.session,"us")
    assert.equal(after.meta.asOf,joint.meta.asOf)
    assert.equal(after.outlook.title,"미국 전용 결론 미제공")
    assert.ok(after.outlook.lead.includes("미국 전용 결론이 없습니다"))
    assert.notEqual(after.outlook.lead,joint.outlook.lead)
    assert.notEqual(after.outlook.lead,joint.risk.find(x=>x.id==="us").body)
  }
})
