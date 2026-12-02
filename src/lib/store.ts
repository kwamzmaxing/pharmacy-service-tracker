import { isNative } from "./native"

/**
 * Save a file the page made (an invoice, a back-up, an export). Every download goes through here,
 * so a native app can replace just this function with its own file-saving or share sheet.
 * Installed iPhone apps can't download, so there the file goes to the share sheet instead.
 */
export async function saveFile(filename: string, data: string | Blob) {
  const blob = data instanceof Blob ? data : new Blob([data])
  if (isNative()) return shareNative(filename, blob)
  const standaloneIOS = (navigator as { standalone?: boolean }).standalone === true
  if (standaloneIOS && typeof File !== "undefined" && navigator.canShare) {
    const file = new File([blob], filename, { type: blob.type || "application/octet-stream" })
    if (navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: filename }); return } catch { /* cancelled: fall back to a download */ }
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * iPhone app: the app can't download, so write the file to the app's temporary folder and open the
 * share sheet (Save to Files, Mail, WhatsApp, Print…). Plugins are imported here and used directly
 * (they can't be returned from a promise).
 */
async function shareNative(filename: string, blob: Blob) {
  const { Filesystem, Directory } = await import("@capacitor/filesystem")
  const { Share } = await import("@capacitor/share")
  const name = filename.replace(/[^A-Za-z0-9 ._()-]/g, "-").slice(0, 100) || "file"
  const b64 = await new Promise<string>((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result).split(",")[1] || "")
    r.onerror = () => rej(r.error)
    r.readAsDataURL(blob)
  })
  const { uri } = await Filesystem.writeFile({ path: name, data: b64, directory: Directory.Cache })
  try {
    await Share.share({ title: name, files: [uri] })
  } catch (e) {
    // Closing the share sheet without choosing anything isn't an error
    if (!/cancel/i.test(String((e as { message?: string })?.message || e))) throw e
  }
}
