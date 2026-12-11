// Whether the device has a connection right now (the browser's own online/offline events).
import { useSyncExternalStore } from "react"

const subscribe = (fn: () => void) => {
  window.addEventListener("online", fn)
  window.addEventListener("offline", fn)
  return () => { window.removeEventListener("online", fn); window.removeEventListener("offline", fn) }
}
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine, () => true)
