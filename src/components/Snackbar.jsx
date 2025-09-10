import { useEffect } from 'react'

export default function Snackbar({ open, message, actionLabel = 'Undo', onAction, onClose, duration = 5000 }) {
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => onClose?.(), duration)
    return () => clearTimeout(t)
  }, [open, duration, onClose])

  if (!open) return null
  return (
    <div className="fixed bottom-4 left-0 right-0 flex justify-center" role="status" aria-live="polite">
      <div className="max-w-xl w-[90%] bg-slate-900 text-white rounded shadow px-4 py-3 flex items-center justify-between gap-4">
        <div className="text-sm">{message}</div>
        <button onClick={onAction} className="text-sm font-medium underline focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60" aria-label={actionLabel}>{actionLabel}</button>
      </div>
    </div>
  )
}
