// Shows one compliance wallet file (a photo or a PDF) in a dialog, for the person or the admin.
import { useEffect, useState } from "react"
import { Download } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import type { WalletFile } from "@/lib/wallet"

async function toBlobUrl(dataUrl: string) {
  const r = await fetch(dataUrl)
  return URL.createObjectURL(await r.blob())
}

export function FileViewer({ uid, file, read, onClose }: { uid: string; file: WalletFile; read: (uid: string, f: WalletFile) => Promise<string>; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    let gone = false, made = ""
    read(uid, file).then(toBlobUrl).then((u) => { made = u; if (!gone) setUrl(u) }).catch(() => !gone && setErr(true))
    return () => { gone = true; if (made) URL.revokeObjectURL(made) }
  }, [uid, file, read])
  const pdf = file.type === "application/pdf"
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] max-w-3xl overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="truncate pr-6 font-display">{file.name}</DialogTitle>
          <DialogDescription className="text-[12.5px]">Added {new Date(file.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</DialogDescription>
        </DialogHeader>
        {err ? <p className="py-8 text-center text-[13px] text-muted-foreground">Couldn’t open this file. Check your connection and try again.</p>
          : !url ? <p className="py-8 text-center text-[13px] text-muted-foreground">Opening…</p>
          : pdf ? <iframe title={file.name} src={url} className="h-[70vh] w-full rounded-lg border bg-white" />
          : <img src={url} alt={file.name} className="mx-auto max-h-[70vh] w-auto rounded-lg" />}
        {url && (
          <div className="flex justify-end">
            <Button variant="outline" size="sm" asChild><a href={url} download={file.name}><Download />Download</a></Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
