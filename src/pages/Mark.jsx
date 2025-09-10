import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useApi } from '../lib/useApi'
import SwipeDeck from '../components/SwipeDeck'
import Snackbar from '../components/Snackbar'

function todayLocalYMD() {
  const d = new Date()
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

export default function Mark() {
  const { id } = useParams()
  const classId = Number(id)
  const { get, post } = useApi()
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const initialDate = params.get('date') || todayLocalYMD()
  const [date, setDate] = useState(initialDate)
  useEffect(() => { setParams(p => { const q = new URLSearchParams(p); q.set('date', date); return q }) }, [date, setParams])

  const studentsQuery = useQuery({
    queryKey: ['students', classId],
    queryFn: () => get(`/classes/${classId}/students`),
  })
  const attendanceQuery = useQuery({
    queryKey: ['attendance', classId, date],
    queryFn: () => get(`/attendance?class_id=${classId}&date=${date}`),
  })

  const byStudent = useMemo(() => {
    const map = new Map()
    ;(attendanceQuery.data || []).forEach((a) => map.set(a.student_id, a))
    return map
  }, [attendanceQuery.data])

  const [index, setIndex] = useState(0)
  useEffect(() => { setIndex(0) }, [classId])

  const [snack, setSnack] = useState({ open: false, message: '', cancel: null })

  const applyOptimistic = useCallback((student_id, status) => {
    qc.setQueryData(['attendance', classId, date], (old) => {
      const arr = Array.isArray(old) ? [...old] : []
      const i = arr.findIndex((a) => a.student_id === student_id)
      if (i >= 0) arr[i] = { ...arr[i], status }
      else arr.push({ id: -student_id, class_id: classId, student_id, date, status })
      return arr
    })
  }, [qc, classId, date])

  const revertOptimistic = useCallback((prevAttendance) => {
    qc.setQueryData(['attendance', classId, date], (old) => {
      const arr = Array.isArray(old) ? [...old] : []
      const i = arr.findIndex((a) => a.student_id === prevAttendance?.student_id)
      if (prevAttendance == null) {
        // remove synthetic row
        if (i >= 0) arr.splice(i, 1)
      } else {
        if (i >= 0) arr[i] = prevAttendance
        else arr.push(prevAttendance)
      }
      return arr
    })
  }, [qc, classId, date])

  const commit = useCallback(async (student_id, status) => {
    await post('/attendance', { class_id: classId, student_id, date, status })
    qc.invalidateQueries({ queryKey: ['attendance', classId, date] })
  }, [post, classId, date, qc])

  const mark = useCallback((student_id, status) => {
    const prev = byStudent.get(student_id) || null
    applyOptimistic(student_id, status)
    const timer = setTimeout(() => {
      commit(student_id, status).catch(() => revertOptimistic(prev))
      setSnack({ open: false, message: '', cancel: null })
    }, 5000)
    setSnack({
      open: true,
      message: `Marked ${status} — press Undo to revert`,
      cancel: () => {
        clearTimeout(timer)
        revertOptimistic(prev)
        setSnack({ open: false, message: '', cancel: null })
      }
    })
    setIndex((i) => Math.min(i + 1, (studentsQuery.data?.length || 1) - 1))
  }, [applyOptimistic, commit, revertOptimistic, byStudent, studentsQuery.data])

  useEffect(() => {
    // refetch when date changes
    qc.invalidateQueries({ queryKey: ['attendance', classId, date] })
  }, [date, classId, qc])

  if (studentsQuery.isLoading || attendanceQuery.isLoading) return <p>Loading…</p>
  if (studentsQuery.isError) return <p className="text-red-600">{studentsQuery.error.message}</p>
  if (attendanceQuery.isError) return <p className="text-red-600">{attendanceQuery.error.message}</p>

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-semibold">Mark Attendance</h2>
        <div className="flex items-center gap-3">
          <div className="text-sm text-slate-600">{index + 1} / {studentsQuery.data.length}</div>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="border rounded px-2 py-1" />
        </div>
      </div>
      <div className="mb-3">
        <button
          onClick={() => {
            // Mark all present optimistically, then commit in background
            (studentsQuery.data || []).forEach((s) => {
              applyOptimistic(s.id, 'present')
              commit(s.id, 'present').catch(() => {/* ignore; user can review */})
            })
            setSnack({ open: true, message: 'Marked all present (queued to save)', cancel: () => setSnack({ open: false, message: '', cancel: null }) })
            setIndex((studentsQuery.data || []).length - 1)
          }}
          className="text-sm rounded px-3 py-2 border bg-white hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          aria-label="Mark all students present"
        >
          Mark all present
        </button>
      </div>
      <SwipeDeck
        student={studentsQuery.data[index] || null}
        onAction={(a) => mark(studentsQuery.data[index]?.id, a)}
      />
      <Snackbar
        open={snack.open}
        message={snack.message}
        onAction={snack.cancel}
        onClose={() => setSnack({ open: false, message: '', cancel: null })}
      />
    </div>
  )
}
