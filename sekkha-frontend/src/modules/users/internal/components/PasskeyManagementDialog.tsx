import { useCallback, useEffect, useState } from "react"
import { FingerprintIcon, Trash2Icon } from "lucide-react"
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input } from "@/components/base"
import { useAuth } from "@/modules/auth"
import type { PasskeySummary } from "@/modules/auth"

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  onToast: (message: string, type?: "success" | "error") => void
}

export function PasskeyManagementDialog({ open, onOpenChange, onToast }: Props) {
  const { listPasskeys, registerPasskey, deletePasskey } = useAuth()
  const [passkeys, setPasskeys] = useState<PasskeySummary[]>([])
  const [label, setLabel] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    try { setPasskeys(await listPasskeys()) }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load passkeys.") }
    finally { setLoading(false) }
  }, [listPasskeys])

  useEffect(() => { if (open) void refresh() }, [open, refresh])

  async function addPasskey() {
    setLoading(true)
    setError(null)
    try {
      await registerPasskey(label.trim() || undefined)
      setLabel("")
      await refresh()
      onToast("Passkey added to your account.", "success")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add this passkey.")
    } finally { setLoading(false) }
  }

  async function removePasskey(passkey: PasskeySummary) {
    if (!window.confirm(`Remove ${passkey.label || "this passkey"} from your account?`)) return
    setLoading(true)
    try {
      await deletePasskey(passkey.id)
      await refresh()
      onToast("Passkey removed.", "success")
    } catch (e) { setError(e instanceof Error ? e.message : "Could not remove this passkey.") }
    finally { setLoading(false) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-[24px] border border-hairline bg-canvas p-5 sm:max-w-md sm:p-6">
        <DialogHeader>
          <DialogTitle>Biometric Sign-In</DialogTitle>
          <DialogDescription>Use your device's passkey to sign in. Your device may ask for Face ID, fingerprint, PIN, or another screen-lock method.</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="max-h-56 space-y-2 overflow-y-auto">
          {loading && passkeys.length === 0 ? <p className="text-sm text-text-muted">Loading passkeys...</p> : null}
          {passkeys.map((passkey) => (
            <div key={passkey.id} className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-surface-soft/40 p-3">
              <div className="flex min-w-0 items-center gap-3">
                <FingerprintIcon className="size-5 shrink-0 text-ink" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">{passkey.label || "Passkey"}</p>
                  <p className="text-xs text-text-muted">
                    Added {new Date(passkey.createdAt).toLocaleDateString()}
                    {passkey.lastUsedAt ? ` · Last used ${new Date(passkey.lastUsedAt).toLocaleDateString()}` : " · Never used"}
                  </p>
                </div>
              </div>
              <Button variant="ghost" size="icon" aria-label={`Remove ${passkey.label || "passkey"}`} disabled={loading} onClick={() => void removePasskey(passkey)}>
                <Trash2Icon className="size-4" aria-hidden="true" />
              </Button>
            </div>
          ))}
          {!loading && passkeys.length === 0 && <p className="text-sm text-text-muted">No passkeys added yet.</p>}
        </div>
        <label className="space-y-1.5 text-sm font-medium text-ink">
          Device label <span className="font-normal text-text-muted">(optional)</span>
          <Input value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. My iPhone" aria-label="Device label (optional)" />
        </label>
        <Button variant="filled" disabled={loading} onClick={() => void addPasskey()} className="w-full">Add This Device</Button>
      </DialogContent>
    </Dialog>
  )
}
