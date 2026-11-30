import { useEffect, useState } from "react"
import { FingerprintIcon } from "lucide-react"
import { browserSupportsWebAuthn } from "@simplewebauthn/browser"
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/base"
import { useAuth } from "../hooks/useAuth"
import { PASSKEY_PROMPT_PENDING_KEY } from "../api/authService"
import { safeStorage } from "@/lib/storage"

const DISMISSED_KEY = "sekkha:passkey-prompt-dismissed"

function deviceLabel() {
  const agent = navigator.userAgent
  if (/iPhone|iPad|iPod/i.test(agent)) return "iPhone or iPad"
  if (/Android/i.test(agent)) return "Android device"
  if (/Windows/i.test(agent)) return "Windows device"
  if (/Macintosh|Mac OS/i.test(agent)) return "Mac"
  return "This device"
}

export function PasskeyEnrollDialog() {
  const { authState, listPasskeys, registerPasskey } = useAuth()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (authState.status !== "authenticated" || safeStorage.getItem(PASSKEY_PROMPT_PENDING_KEY) !== "true") return
    if (!browserSupportsWebAuthn() || safeStorage.getItem(DISMISSED_KEY) === "true") {
      safeStorage.removeItem(PASSKEY_PROMPT_PENDING_KEY)
      return
    }
    let active = true
    void listPasskeys().then((passkeys) => {
      if (active && passkeys.length === 0 && safeStorage.getItem(DISMISSED_KEY) !== "true") setOpen(true)
    }).catch(() => {}).finally(() => {
      if (active) safeStorage.removeItem(PASSKEY_PROMPT_PENDING_KEY)
    })
    return () => { active = false }
  }, [authState.status, listPasskeys])

  async function enablePasskey() {
    setLoading(true)
    setError(null)
    try {
      await registerPasskey(deviceLabel())
      setOpen(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add a passkey. Please try again.")
    } finally { setLoading(false) }
  }

  function dismiss() {
    safeStorage.setItem(DISMISSED_KEY, "true")
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) dismiss() }}>
      <DialogContent className="rounded-[24px] border border-hairline bg-canvas p-5 sm:max-w-sm sm:p-6">
        <DialogHeader>
          <div className="mb-2 flex size-11 items-center justify-center rounded-2xl bg-surface-soft text-ink"><FingerprintIcon className="size-5" aria-hidden="true" /></div>
          <DialogTitle>Enable Face ID / Fingerprint?</DialogTitle>
          <DialogDescription>Sign in faster next time using your device biometrics without typing your password.</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="mt-2 flex flex-col gap-2 sm:flex-row-reverse">
          <Button variant="filled" disabled={loading} onClick={() => void enablePasskey()}>{loading ? "Setting up..." : "Enable Now"}</Button>
          <Button variant="outline" disabled={loading} onClick={dismiss}>Maybe Later</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
