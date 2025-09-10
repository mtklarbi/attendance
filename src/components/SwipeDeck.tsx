import React, { useEffect, useRef, useState } from 'react'

type Action = 'present' | 'absent' | 'late'

type Student = {
  id: number
  first_name: string
  last_name: string
}

type Props = {
  student: Student | null
  onAction: (action: Action) => void
}

export default function SwipeDeck({ student, onAction }: Props) {
  const cardRef = useRef<HTMLDivElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false })

  // Keyboard controls
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault(); onAction('present')
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault(); onAction('absent')
      } else if (e.key === 'ArrowUp') {
        e.preventDefault(); onAction('late')
      }
    }
    el.addEventListener('keydown', onKey)
    return () => el.removeEventListener('keydown', onKey)
  }, [onAction])

  // Pointer/touch swipe handling
  useEffect(() => {
    const card = cardRef.current
    if (!card) return
    let startX = 0
    let startY = 0
    let dragging = false

    const onPointerDown = (e: PointerEvent) => {
      dragging = true
      startX = e.clientX
      startY = e.clientY
      setDrag({ x: 0, y: 0, active: true })
      ;(e.target as Element).setPointerCapture?.(e.pointerId)
    }
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return
      const dx = e.clientX - startX
      const dy = e.clientY - startY
      setDrag((d) => ({ ...d, x: dx, y: dy }))
    }
    const onPointerUp = (_e: PointerEvent) => {
      if (!dragging) return
      dragging = false
      const threshold = 80 // px
      const { x, y } = { x: drag.x, y: drag.y }
      setDrag({ x: 0, y: 0, active: false })
      if (Math.abs(x) > Math.abs(y)) {
        if (x > threshold) return onAction('present')
        if (x < -threshold) return onAction('absent')
      } else {
        if (y < -threshold) return onAction('late')
      }
      // snap back otherwise
    }

    card.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    return () => {
      card.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
    }
  }, [drag.x, drag.y, onAction])

  const rotation = Math.max(-15, Math.min(15, drag.x / 10))
  const transform = `translate(${drag.x}px, ${drag.y}px) rotate(${rotation}deg)`

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      className="outline-none"
      aria-label="Swipe deck"
    >
      <div className="flex justify-center mb-4">
        <div
          ref={cardRef}
          className="w-full max-w-md bg-white shadow-lg rounded-2xl p-6 select-none touch-none"
          style={{ transform, transition: drag.active ? 'none' as const : 'transform 0.2s ease' }}
        >
          {student ? (
            <div className="text-center">
              <div className="text-sm text-slate-500 mb-1">Use ← → ↑ keys or swipe</div>
              <div className="text-2xl font-semibold">{student.last_name}, {student.first_name}</div>
            </div>
          ) : (
            <div className="text-center text-slate-600">No student</div>
          )}
        </div>
      </div>
      <div className="flex items-center justify-center gap-3">
        <button onClick={() => onAction('absent')} className="px-4 py-2 rounded border bg-white hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" aria-label="Mark absent (Left arrow)">← Absent</button>
        <button onClick={() => onAction('present')} className="px-4 py-2 rounded bg-green-600 text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-green-300" aria-label="Mark present (Right arrow)">→ Present</button>
        <button onClick={() => onAction('late')} className="px-4 py-2 rounded border bg-white hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-500" aria-label="Mark late (Up arrow)">↑ Late</button>
      </div>
    </div>
  )
}
