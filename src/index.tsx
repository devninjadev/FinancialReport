import { useState, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { regionIds, regionLabels, stamp, type Quote, type Source, type RegionId, type RegionalRisk } from "./board"
import { useBoard } from "./live"
import "./index.css"

const nav = [
  ["risk", "위험 수준"], ["news", "주도 뉴스"], ["regions", "지역별"],
  ["assets", "자산군별"], ["cross", "비주식 포커스"], ["conclusion", "결론"],
] as const

const trend = (x: string) => x.startsWith("+") ? "up" : x.startsWith("−") ? "down" : "flat"

const quoteKind = { cash:"현물", perpetual:"무기한 · 대체", futures:"선물 · 대체", close:"마지막 종가", unavailable:"미확인" } as const
function QuoteList({ quotes }: { quotes: readonly Quote[] }) {
  return <ul className="quote-list">
    {quotes.map((q) => <li className="quote" key={q.symbol}>
      <div><strong>{q.name}</strong><small className="symbol">{q.kind && <span className={`quote-kind ${q.kind}`}>{quoteKind[q.kind]}</span>}{q.symbol}</small></div>
      <div className="quote-level"><strong>{q.value}</strong><small>{q.time.replace(/^(\d{2}:\d{2})/, '$1 KST')}{q.basis && <> · {q.basis}</>}</small></div>
      <span className={`quote-delta ${trend(q.delta)}`}>{q.delta}</span>
    </li>)}
  </ul>
}

function Section({ id, n, label, title, children }: { id: string; n: string; label: string; title: string; children: ReactNode }) {
  return <section id={id} tabIndex={-1} className="section" aria-labelledby={id+"-title"}>
    <div className="section-head"><span className="section-num">{n}</span><div>
      <div className="eyebrow">{label}</div><h2 id={id+"-title"}>{title}</h2>
    </div></div>
    {children}
  </section>
}

function References({ items, sources }: { items: readonly string[]; sources: Record<string,Source> }) {
  items = items.filter(k => Object.hasOwn(sources,k))
  const [openSource, setOpenSource] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const chooseSource = (key: string) => {
    setOpenSource(openSource === key ? null : key)
    setCopied(null)
  }
  const copy = async (key: string) => {
    try {
      await navigator.clipboard.writeText(sources[key].url)
      setCopied(key)
    } catch {
      document.querySelector<HTMLInputElement>(`input[data-source="${key}"]:focus`)?.select()
      setCopied(key + "-manual")
    }
  }
    const selected = openSource && items.includes(openSource) ? openSource : null
    return <div className="references">
      <div className="refs">
        {items.map((key) => <button key={key} type="button" aria-expanded={selected === key} className="ref-chip" onClick={() => chooseSource(key)}>
          {sources[key].name}<span aria-hidden="true"> ↗</span>
        </button>)}
      </div>
      {selected && <div className="source-inline" role="region" aria-label={sources[selected].name}>
        <span>{sources[selected].detail}</span>
        <div className="source-control">
          <input className="source-url" aria-label="출처 원문 주소" data-source={selected} readOnly value={sources[selected].url} onFocus={e=>e.target.select()}/>
          <a className="source-open" href={sources[selected].url} target="_blank" rel="noopener noreferrer">원문</a>
          <button type="button" onClick={() => { document.querySelector<HTMLInputElement>(`input[data-source="${selected}"]`)?.focus(); void copy(selected) }}>
            {copied === selected ? "복사됨" : "주소 복사"}
          </button>
        </div>
        {copied === selected+"-manual" && <small role="status">주소를 선택했습니다. 복사 단축키를 사용하세요.</small>}
      </div>}
    </div>
}

function RiskCard({ risk, sources }: { risk: RegionalRisk; sources: Record<string,Source> }) {
  const label = risk.level===null?"미확인":(["안정","주의","경계","높음","매우 높음"][risk.level-1])
  return <article className="risk-card" aria-label={regionLabels[risk.id]+" 위험 평가"}>
    <div className="meter-side">
      <div className="warm-art" aria-hidden="true"/>
      <div className="meter-label">{regionLabels[risk.id]} · 편집 판단 <span>{risk.level===null?"—":risk.level+" / 5"}</span></div>
      <strong className="risk-label">{label}</strong>
      <div className="meter" role="img" aria-label={risk.level===null?"등급을 확인하지 못함":`5단계 중 ${risk.level}단계 ${label}`}>
        {[1,2,3,4,5].map(i=><i key={i} className={i<=(risk.level??0)?"filled":""}/>)}
      </div>
      <div className="meter-ends"><span>낮음</span><span>높음</span></div>
    </div>
    <div className="risk-copy">
      <div className="meta">{risk.time}</div><h3>{risk.headline}</h3><p>{risk.body}</p>
      <References items={risk.refs} sources={sources}/>
    </div>
  </article>
}

function App() {
  const {board,loaded,status,now} = useBoard()
  const {meta,sources} = board
  const {date,time} = stamp(meta.asOf)
  const [region, setRegion] = useState<RegionId | null>(null)
  const [riskRegion, setRiskRegion] = useState<RegionId | null>(null)
  const [asset, setAsset] = useState<string | null>(null)
  const [showMethods, setShowMethods] = useState(false)
  const overlap = meta.session==="europe_us"
  const usOnly = meta.session==="us"
  const sessionRegion: RegionId = meta.session==="europe_us" ? "europe" : meta.session==="closed" ? "asia" : meta.session
  const selectedIds: readonly RegionId[] = overlap ? ["europe","us"] : usOnly ? ["us"] : regionIds
  const visibleRegions = regionIds.map(id=>board.regions.find(r=>r.id===id)!)
  const activeRegion = visibleRegions.find(r=>r.id===(region??sessionRegion)) ?? visibleRegions[0]
  const activeRisk = board.risk.find(r=>r.id===(usOnly?"us":riskRegion??sessionRegion)) ?? board.risk[0]
  const riskPanels = overlap ? selectedIds.map(id=>board.risk.find(r=>r.id===id)!) : [activeRisk]
  const activeAsset = board.assets.find(a=>a.id===asset) ?? board.assets[0]
  const stale = now-Date.parse(meta.asOf)>3*3_600_000
  const visit = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    target.scrollIntoView({ block:"start", behavior:"instant" });
    target.focus({ preventScroll:true });
  }
  return <main className="brief" aria-labelledby="market-title">
    <header className="hero">
      <div className="masthead">
        <div className="brand"><span className="brand-mark" aria-hidden="true"><i/><i/><i/></span><span>NINJAASSIST<small>MARKET DESK</small></span></div>
        <span className="edition">{meta.sessionLabel} <span aria-hidden="true">/</span> {date}</span>
      </div>
      <div className="hero-copy">
        <h1 id="market-title">글로벌 시황 분석</h1>
        <span className="snapshot">{time} 기준</span>
      </div>
      <div className="feature">
        <div className="cold-art" aria-hidden="true"/>
        <div className="feature-inner">
          <h2>{meta.headline}</h2>
          {meta.lead.trim() && <p>{meta.lead}</p>}
        </div>
      </div>
      {(!loaded||stale) && <p className="feed-note" role="status">{!loaded?(status==="loading"?"시황 데이터를 불러오는 중 · 초기 스냅샷 표시":"갱신 데이터를 읽지 못해 저장된 스냅샷을 표시합니다."):"새 스냅샷 대기 중 · 마지막 확인값을 표시합니다."}</p>}
      <div className="signals" aria-label="핵심 지표">
        {board.signals.map(q=><div className="signal" key={q.name}><div className="signal-name">{q.name}</div>
          <div className="signal-value">{q.value}</div><small>{q.delta} · {q.time}</small></div>)}
      </div>
    </header>

    <nav className="nav" aria-label="보고서 바로가기">
      {nav.filter(([id])=>id!=="cross"||board.outlook.focus.length>0).map(([id,label])=><button type="button" key={id} onClick={()=>visit(id)}>{label}</button>)}
    </nav>

    <div className="body">
      <Section id="risk" n="01" label="RISK LEVEL" title="시장 위험 수준">
        {!overlap && !usOnly && <div className="asset-selector" aria-label="위험 수준 지역 선택">
          {regionIds.map(id=><button key={id} type="button" aria-pressed={activeRisk.id===id} aria-label={regionLabels[id]+" 위험 수준"} onClick={()=>setRiskRegion(id)}>{regionLabels[id]}</button>)}
        </div>}
        <div className={overlap?"risk-pair":undefined} aria-label={overlap?"유럽과 미국 위험 수준 동시 비교":undefined} aria-live="polite">
          {riskPanels.map(risk=><RiskCard key={risk.id} risk={risk} sources={sources}/>)}
        </div>
      </Section>

      <Section id="news" n="02" label="MARKET DRIVERS" title="시장을 움직인 뉴스">
        <div className="news-list">{board.news.length===0&&<p className="news-empty">이번 회차에 별도로 확인한 주요 새 뉴스가 없습니다.</p>}{board.news.map((item,index)=><article className="news-card" key={item.title}>
          <span className="news-index" aria-hidden="true">0{index+1}</span>
          <div><div className="meta"><span className="tag">{item.tag}</span><span>{item.time}</span></div>
          <h3>{item.title}</h3><p>{item.fact}</p><p className="why"><span>왜 중요한가</span> {item.why}</p>
          <References items={item.refs} sources={sources}/></div>
        </article>)}</div>
      </Section>

      <Section id="regions" n="03" label="REGIONAL MARKETS" title="아시아 · 유럽 · 미국">
        <div className="region-selector" aria-label="지역 선택">
          {visibleRegions.map(r=><button key={r.id} type="button" aria-pressed={activeRegion.id===r.id} onClick={()=>setRegion(r.id)}>
            <span>{r.english}</span><strong>{r.name}</strong><small>{r.session}</small>
          </button>)}
        </div>
        <article className="analysis-card" aria-live="polite">
          <div className="meta"><span className="tag">{activeRegion.session}</span></div>
          <h3>{activeRegion.headline}</h3>{activeRegion.analysis.trim() && activeRegion.analysis.trim()!==meta.lead.trim() && <p>{activeRegion.analysis}</p>}
          <QuoteList quotes={activeRegion.quotes}/><References items={activeRegion.refs} sources={sources}/>
        </article>
      </Section>

      <Section id="assets" n="04" label="CROSS-ASSET BOARD" title="자산군별 분석">
        <div className="asset-selector" aria-label="자산군 선택">
          {board.assets.map(a=><button key={a.id} type="button" aria-pressed={activeAsset.id===a.id} onClick={()=>setAsset(a.id)}>{a.label}</button>)}
        </div>
        <article className="analysis-card" aria-live="polite">
          <h3>{activeAsset.headline}</h3>{activeAsset.detail.trim() && <p>{activeAsset.detail}</p>}
          <QuoteList quotes={activeAsset.quotes}/><References items={activeAsset.refs} sources={sources}/>
        </article>
      </Section>

      {board.outlook.focus.length>0 && <Section id="cross" n="05" label="NON-EQUITY FOCUS" title="주식 밖에서 볼 신호">
        <div className="focus-grid">{board.outlook.focus.map(x=>
          <article className="focus-card" key={x.title}><span className="tag">{x.label}</span><h3>{x.title}</h3>{x.detail.trim()&&<p>{x.detail}</p>}{x.refs?.length ? <References items={x.refs} sources={sources}/> : null}</article>
        )}</div>
      </Section>}

      <Section id="conclusion" n="06" label="THE TAKEAWAY" title="결론 및 다음 체크포인트">
        <div className="takeaway"><div className="takeaway-kicker">DESK VIEW <span>·</span> {time}</div>
          <h3>{board.outlook.title}</h3>
          {board.outlook.lead.trim() && <p>{board.outlook.lead}</p>}
          <ol>{board.outlook.watch.map(x=><li key={x.title}><small>{x.label}</small><strong>{x.title}</strong><span>{x.description}</span></li>)}</ol>
        </div>
      </Section>

      <footer className="footer">
        <button type="button" className="methods-toggle" aria-expanded={showMethods} onClick={()=>setShowMethods(!showMethods)}>데이터 기준 및 출처 <span aria-hidden="true">{showMethods?"−":"+"}</span></button>
        {showMethods && <div className="methods">
          <p>스냅샷 기준 {date} {time}. 시각은 달리 명시하지 않는 한 한국시간입니다. 지역 탭은 시장이 닫혀도 유지합니다. 대체 시세는 현물 지수가 아니며 거래소·기초자산·비교 기준을 각 행에 적습니다.</p>
          <p>위험 등급은 각 지역의 가격·변동성·시장 폭·금리·신용 중 확인된 범위에 근거한 편집 판단입니다. 근거가 모자라면 등급을 매기지 않습니다. 실시간 스트리밍이나 매매 신호가 아닙니다.</p>
          <References items={Object.keys(sources)} sources={sources}/>
        </div>}
        <div className="foot-line"><span>NINJAASSIST <b>MARKET DESK</b></span><span>{date} · {time}</span><a className="footer-repo" href="https://github.com/devninjadev/FinancialReport" target="_blank" rel="noopener noreferrer">GitHub ↗</a></div>
      </footer>
    </div>
  </main>
}

const root = document.getElementById("root")
if (!root) throw new Error("Missing #root element")
const renderer = createRoot(root)
renderer.render(<App />)
