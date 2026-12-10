import { useEffect, useState } from "react"
import { decodeBoard, presentBoard, type Board } from "./board"
import seed from "./seed.json"

const endpoint = "https://raw.githubusercontent.com/devninjadev/FinancialReport/market-data/latest.json"
const checked = decodeBoard(seed)
if (!checked) throw new Error("Invalid bundled market snapshot")
const initial: Board = checked

export function useBoard() {
  const [board, setBoard] = useState(initial)
  const [loaded, setLoaded] = useState(false)
  const [status, setStatus] = useState<"loading"|"success"|"error">("loading")
  const [now, setNow] = useState(Date.now)

  useEffect(()=>{
    let canceled = false
    let request: AbortController | undefined
    async function refresh() {
      if (request || document.hidden) return
      const controller = new AbortController()
      request = controller
      const timeout = window.setTimeout(()=>controller.abort(),10000)
      try {
        const URL = endpoint+"?window="+Math.floor(Date.now()/180000)
        const res = await fetch(URL,{cache:"no-store",credentials:"omit",signal:controller.signal})
        if (!res.ok) throw Error("Feed unavailable")
        const value = await res.json()
        if (!value || typeof value!=="object") throw Error("Invalid snapshot")
        const data = decodeBoard(value)
        if (!data) throw Error("Invalid snapshot")
        if (canceled) return
        setBoard(previous=>Date.parse(data.meta.asOf)>=Date.parse(previous.meta.asOf)?data:previous)
        setLoaded(true)
        setStatus("success")
      } catch {
        if (!canceled) setStatus("error")
      } finally {
        clearTimeout(timeout)
        request = undefined
      }
    }
    function visible() {
      setNow(Date.now())
      void refresh()
    }
    void refresh()
    const dataTimer = window.setInterval(()=>void refresh(),180000)
    const clock = window.setInterval(()=>setNow(Date.now()),1000*15)
    document.addEventListener("visibilitychange",visible)
    return ()=>{
      canceled = true
      request?.abort()
      clearInterval(dataTimer)
      clearInterval(clock)
      document.removeEventListener("visibilitychange",visible)
    }
  },[])

  return {board:presentBoard(board,now),loaded,status,now}
}
