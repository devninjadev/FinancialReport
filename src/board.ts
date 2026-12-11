export type QuoteKind = "cash" | "perpetual" | "futures" | "close" | "unavailable"
export type Quote = { name: string; symbol: string; value: string; delta: string; time: string; basis?: string; kind?: QuoteKind }
export type Source = { name: string; detail: string; url: string }
export type RegionId = "asia" | "europe" | "us"
export const regionLabels: Record<RegionId, string> = { asia: "아시아", europe: "유럽", us: "미국" }
export const regionIds: readonly RegionId[] = ["asia", "europe", "us"]
export type Signal = { name: string; value: string; delta: string; time: string }
export type RegionalRisk = {
  id: RegionId; level: number | null; headline: string; body: string; time: string; refs: readonly string[]
}
type Region = { id: RegionId; name: string; english: string; session: string; headline: string; analysis: string; refs: readonly string[]; quotes: readonly Quote[] }
type News = { tag: string; time: string; title: string; fact: string; why: string; refs: readonly string[]; scope?: RegionId | "global" }
type Asset = { id: string; label: string; headline: string; detail: string; refs: readonly string[]; quotes: readonly Quote[] }
type Outlook = { title: string; lead: string; focus: readonly { label: string; title: string; detail: string; refs?: readonly string[] }[]; watch: readonly { label: string; title: string; description: string }[]; us?: { title: string; lead: string } }
type Meta = { asOf: string; updatedAt?: string; session: RegionId | "europe_us" | "closed"; sessionLabel: string; headline: string; lead: string }

export type Board = {
  meta: Meta; signals: readonly Signal[]; risk: readonly RegionalRisk[]; regions: readonly Region[]
  news: readonly News[]; assets: readonly Asset[]; outlook: Outlook; sources: Record<string, Source>
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)
const strings = (value: unknown, fields: readonly string[]) => object(value) && fields.every(k => typeof value[k] === "string")
const nonBlank = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0
const hasConclusion = (v: unknown): v is { title: string; lead: string } =>
  object(v) && nonBlank(v.title) && nonBlank(v.lead)
const isId = (x: unknown): x is RegionId => typeof x === "string" && regionIds.includes(x as RegionId)
const list = (v: unknown, predicate: (x: unknown) => boolean) => Array.isArray(v) && v.every(predicate)
const links = (v: unknown) => list(v, x=>typeof x==="string")
const kinds: readonly string[] = ["cash","perpetual","futures","close","unavailable"]
const rows = (v: unknown) => list(v, x=>strings(x,["name","symbol","value","delta","time"]) && object(x) && (x.basis===undefined || typeof x.basis==="string") && (x.kind===undefined || (typeof x.kind==="string"&&kinds.includes(x.kind))))

function safeUrl(value: unknown) {
  if (typeof value!=="string") return false
  try { const x = new URL(value); return x.protocol==="https:"&&!x.username&&!x.password }
  catch { return false }
}

export function decodeBoard(values: Record<string, unknown>): Board | null {
  const {meta,signals,risk,regions,news,assets,outlook,sources} = values
  if (!object(meta) || !strings(meta,["asOf","sessionLabel","headline","lead"]) ||
    !(isId(meta.session) || meta.session==="europe_us" || meta.session==="closed") || typeof meta.asOf!=="string" ||
    !/(Z|[+-]\d\d:\d\d)$/.test(meta.asOf) || !Number.isFinite(Date.parse(meta.asOf)) ||
    Date.parse(meta.asOf) > Date.now()+300_000 ||
    (meta.updatedAt!==undefined && (typeof meta.updatedAt!=="string" || !/(Z|[+-]\d\d:\d\d)$/.test(meta.updatedAt) || !Number.isFinite(Date.parse(meta.updatedAt)) || Date.parse(meta.updatedAt) > Date.now()+300_000))) return null
  if (!Array.isArray(signals) || signals.length!==4 || !list(signals,x=>strings(x,["name","value","delta","time"]))) return null
  if (!Array.isArray(risk) || risk.length!==3 || new Set(risk.map(x=>x?.id)).size!==3 ||
    !list(risk,x=>object(x)&&isId(x.id)&&strings(x,["headline","body","time"])&&links(x.refs)&&(x.level===null||(typeof x.level==="number"&&Number.isInteger(x.level)&&x.level>=1&&x.level<=5)))) return null
  if (!Array.isArray(regions) || regions.length!==3 || new Set(regions.map(x=>x?.id)).size!==3 ||
    !list(regions,x=>object(x)&&isId(x.id)&&strings(x,["name","english","session","headline","analysis"])&&links(x.refs)&&rows(x.quotes))) return null
  if (!list(news,x=>object(x)&&strings(x,["tag","time","title","fact","why"])&&links(x.refs))) return null
  if (!Array.isArray(assets)||assets.length===0|| !list(assets,x=>object(x)&&strings(x,["id","label","headline","detail"])&&links(x.refs)&&rows(x.quotes))) return null
  if (!object(outlook)||!strings(outlook,["title","lead"])||
    !list(outlook.focus,x=>strings(x,["label","title","detail"])&&object(x)&&(x.refs===undefined||links(x.refs)))||
    (outlook.us!==undefined&&!strings(outlook.us,["title","lead"]))||
    !list(outlook.watch,x=>strings(x,["label","title","description"]))) return null
  if (!object(sources)||!Object.entries(sources).every(([key,x])=>/^[a-zA-Z0-9_-]{1,48}$/.test(key)&&strings(x,["name","detail","url"])&&object(x)&&safeUrl(x.url))) return null
  return values as Board
}

// Use after decodeBoard and before writing a new snapshot, not on live reads.
export function outlookPublishError(board: Board): string | null {
  if (!hasConclusion(board.outlook)) return "outlook.title and outlook.lead are required"
  if (board.meta.session === "europe_us" && !hasConclusion(board.outlook.us)) {
    return "outlook.us.title and outlook.us.lead are required for europe_us"
  }
  return null
}

// A retried data fetch can return a cached edit of the same observation.
export function preferCurrentReport(previous: Board, incoming: Board) {
  const diff = Date.parse(incoming.meta.asOf)-Date.parse(previous.meta.asOf)
  if (diff!==0) return diff>0?incoming:previous
  const revision = (b: Board) => Date.parse(b.meta.updatedAt ?? b.meta.asOf)
  return revision(incoming)>=revision(previous)?incoming:previous
}

const kst = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"})
export function stamp(asOf: string) {
  const [date,time] = kst.format(new Date(asOf)).split(" ")
  return {date:date.replaceAll("-","."),time:time+" KST"}
}

// The scheduling cadence and the editorial handoff are separate. A current 19:15
// joint report can become a US presentation at 20:00 without inventing new quotes.
export function presentBoard(board: Board, now: number): Board {
  if (board.meta.session!=="europe_us") return board
  const date = stamp(board.meta.asOf).date.split(".").map(Number)
  const handoff = Date.UTC(date[0],date[1]-1,date[2],11)
  if (now < handoff) return board
  const us = board.regions.find(x=>x.id==="us")
  const risk = board.risk.find(x=>x.id==="us")
  if (!us || !risk) return board
  const conclusion = hasConclusion(board.outlook.us) ? board.outlook.us : {
    title: "미국 전용 결론 미제공",
    lead: "이 합동판에는 미국 전용 결론이 없습니다. 미국 시세와 위험 카드는 확인할 수 있습니다.",
  }
  const signals: Signal[] = us.quotes.slice(0,4).map(x=>({
    name:x.name,value:x.value,delta:x.delta,
    time:x.time.replace(/^(\d{2}:\d{2})(?! KST)/,"$1 KST")+(x.basis?" · "+x.basis:"")
  }))
  while(signals.length<4) signals.push({name:"미국 추가 지표 "+(signals.length+1),value:"미확인",delta:"—",time:"다음 데이터에서 확인"})
  return {
    ...board,signals,
    meta:{...board.meta,session:"us",sessionLabel:us.session,headline:us.headline,lead:us.analysis},
    news:board.news.filter(x=>x.scope==="us"),
    assets:board.assets.map(x=>x.id==="equity"?{...x,headline:us.headline,detail:"",quotes:us.quotes,refs:us.refs}:x),
    outlook:{...board.outlook,...conclusion},
  }
}
