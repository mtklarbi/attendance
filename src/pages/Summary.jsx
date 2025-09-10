import { useMemo, useState, useEffect } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useApi } from '../lib/useApi'
import { localDb } from '../lib/localDb'
import { saveCsv } from '../lib/saveFile'

function todayLocalYMD() {
  const d = new Date()
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

export default function Summary() {
  const { id } = useParams()
  const classId = Number(id)
  const { get, post, apiUrl } = useApi()
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const initialDate = params.get('date') || todayLocalYMD()
  const [date, setDate] = useState(initialDate)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all') // all | present | absent | late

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

  const rows = useMemo(() => {
    const list = (studentsQuery.data || []).map((s) => ({
      ...s,
      status: byStudent.get(s.id)?.status || '-'
    }))
    const lower = search.trim().toLowerCase()
    let filtered = list
    if (filter !== 'all') filtered = filtered.filter(r => r.status === filter)
    if (lower) filtered = filtered.filter(r => `${r.first_name} ${r.last_name}`.toLowerCase().includes(lower))
    return filtered
  }, [studentsQuery.data, byStudent, filter, search])

  const counts = useMemo(() => {
    const list = (studentsQuery.data || []).map((s) => byStudent.get(s.id)?.status || '-')
    return {
      present: list.filter(s => s === 'present').length,
      absent: list.filter(s => s === 'absent').length,
      late: list.filter(s => s === 'late').length,
      total: list.length,
    }
  }, [studentsQuery.data, byStudent])

  // Inline status change from summary
  const setStatus = useMutation({
    mutationFn: async ({ student_id, status }) => {
      return await post('/attendance', { class_id: classId, student_id, date, status })
    },
    onMutate: async ({ student_id, status }) => {
      await qc.cancelQueries({ queryKey: ['attendance', classId, date] })
      const prev = qc.getQueryData(['attendance', classId, date])
      qc.setQueryData(['attendance', classId, date], (old) => {
        const arr = Array.isArray(old) ? [...old] : []
        const i = arr.findIndex((a) => a.student_id === student_id)
        if (i >= 0) arr[i] = { ...arr[i], status }
        else arr.push({ id: -student_id, class_id: classId, student_id, date, status })
        return arr
      })
      return { prev }
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(['attendance', classId, date], ctx.prev)
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['attendance', classId, date] })
    },
  })

  const Chart = () => {
    const p = counts.present, a = counts.absent, l = counts.late
    const t = Math.max(1, counts.total)
    const pct = (n) => (n / t) * 100
    return (
      <div className="w-full max-w-md" role="img" aria-label={`Summary chart: ${p} present, ${a} absent, ${l} late`}>
        <div className="h-3 w-full rounded bg-slate-200 overflow-hidden">
          <div className="h-3 bg-green-500" style={{ width: pct(p) + '%' }} />
          <div className="h-3 bg-red-500" style={{ width: pct(a) + '%', marginTop: '-0.75rem' }} />
          <div className="h-3 bg-yellow-400" style={{ width: pct(l) + '%', marginTop: '-0.75rem' }} />
        </div>
        <div className="mt-1 text-xs text-slate-600">Green=Present, Red=Absent, Yellow=Late</div>
      </div>
    )
  }

  const onExport = async () => {
    if (apiUrl === 'local') {
      const { filename, csv } = localDb.exportCsv(classId, date)
      await saveCsv(filename, csv)
      return
    }
    const url = `${apiUrl}/attendance/export?class_id=${classId}&date=${date}`
    const res = await fetch(url, { credentials: 'include' })
    if (!res.ok) {
      const txt = await res.text()
      throw new Error(txt || 'Export failed')
    }
    const text = await res.text()
    await saveCsv(`attendance_${classId}_${date}.csv`, text)
  }

  if (studentsQuery.isLoading || attendanceQuery.isLoading) return <p>Loading…</p>
  if (studentsQuery.isError) return <p className="text-red-600">{studentsQuery.error.message}</p>
  if (attendanceQuery.isError) return <p className="text-red-600">{attendanceQuery.error.message}</p>

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-xl font-semibold">Summary</h2>
        <div className="flex items-center gap-3">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="border rounded px-2 py-1" />
          <button onClick={onExport} className="px-3 py-2 rounded bg-slate-900 text-white">Export CSV</button>
        </div>
      </div>
      <div className="flex items-center gap-3 mb-3">
        <div className="text-sm">Counts:</div>
        <span className="text-sm px-2 py-1 rounded bg-green-100 text-green-800">Present {counts.present}</span>
        <span className="text-sm px-2 py-1 rounded bg-red-100 text-red-800">Absent {counts.absent}</span>
        <span className="text-sm px-2 py-1 rounded bg-yellow-100 text-yellow-800">Late {counts.late}</span>
        <span className="text-sm px-2 py-1 rounded bg-slate-100 text-slate-800">Total {counts.total}</span>
      </div>
      <div className="mb-4"><Chart /></div>
      <div className="flex items-center gap-3 mb-4">
        {['all','present','absent','late'].map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1 rounded border ${filter===f? 'bg-black text-white':'bg-white'}`}>{f[0].toUpperCase()+f.slice(1)}</button>
        ))}
        <input placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} className="ml-auto border rounded px-2 py-1" />
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full bg-white border rounded">
          <thead>
            <tr className="bg-slate-100 text-left">
              <th className="px-3 py-2">No.</th>
              <th className="px-3 py-2">Student</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="px-3 py-2">{typeof r.number === 'number' ? r.number : ''}</td>
                <td className="px-3 py-2">{r.last_name}, {r.first_name}</td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs px-2 py-1 rounded bg-slate-100 text-slate-800 min-w-[64px] text-center">
                      {r.status === '-' ? '-' : r.status[0].toUpperCase() + r.status.slice(1)}
                    </span>
                    <div className="flex items-center gap-1">
                      {['present','absent','late'].map((s) => {
                        const active = r.status === s
                        const base = 'text-xs px-2 py-1 rounded border focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1'
                        const color = s === 'present'
                          ? (active ? 'bg-green-600 border-green-700 text-white' : 'bg-white border-green-600 text-green-700 hover:bg-green-50')
                          : s === 'absent'
                            ? (active ? 'bg-red-600 border-red-700 text-white' : 'bg-white border-red-600 text-red-700 hover:bg-red-50')
                            : (active ? 'bg-yellow-500 border-yellow-600 text-white' : 'bg-white border-yellow-500 text-yellow-700 hover:bg-yellow-50')
                        return (
                          <button
                            key={s}
                            onClick={() => setStatus.mutate({ student_id: r.id, status: s })}
                            className={`${base} ${color}`}
                            aria-label={`Set ${r.first_name} ${r.last_name} as ${s}`}
                            disabled={setStatus.isPending}
                          >
                            {s[0].toUpperCase()+s.slice(1)}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
