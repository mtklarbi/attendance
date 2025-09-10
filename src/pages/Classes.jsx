import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useApi } from '../lib/useApi'
import { useMemo, useState } from 'react'

export default function Classes() {
  const { get, post, del, patch, apiUrl } = useApi()
  const queryClient = useQueryClient()
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['classes'],
    queryFn: () => get('/classes'),
  })
  const [backupMsg, setBackupMsg] = useState('')
  const days = [
    { value: 'monday', label: 'Monday' },
    { value: 'tuesday', label: 'Tuesday' },
    { value: 'wednesday', label: 'Wednesday' },
    { value: 'thursday', label: 'Thursday' },
    { value: 'friday', label: 'Friday' },
    { value: 'saturday', label: 'Saturday' },
    { value: 'sunday', label: 'Sunday' },
  ]
  const todayIdx = new Date().getDay() // 0=Sun..6=Sat
  const defaultDay = days[(todayIdx + 6) % 7].value
  const [selectedDay, setSelectedDay] = useState(defaultDay)
  const onBackup = async () => {
    setBackupMsg('')
    try {
      await post('/backup', {})
      setBackupMsg(apiUrl === 'local' ? 'Backup JSON downloaded' : 'Backup created in backups/ (server)')
    } catch (e) {
      setBackupMsg(e.message || 'Backup failed')
    }
  }

  const deleteMutation = useMutation({
    mutationFn: (id) => del(`/classes/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['classes'] }),
  })

  const updateClass = useMutation({
    mutationFn: ({ id, payload }) => patch(`/classes/${id}`, payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['classes'] }),
  })

  const onDelete = async (c) => {
    const ok = window.confirm(`Delete class "${c.name}" (Year ${c.year})? This removes its students and attendance.`)
    if (!ok) return
    try {
      await deleteMutation.mutateAsync(c.id)
    } catch (e) {
      alert(e.message || 'Delete failed')
    }
  }

  const grouped = useMemo(() => {
    const base = { monday: [], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [], sunday: [], unassigned: [] }
    for (const c of (data || [])) {
      const key = c.day_of_week || 'unassigned'
      if (!base[key]) base[key] = []
      base[key].push(c)
    }
    return base
  }, [data])

  if (isLoading) return <p>Loading…</p>
  if (isError) return <p className="text-red-600">Error: {error.message}</p>

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <h2 className="text-xl font-semibold">Classes</h2>
        <div className="ml-auto flex items-center gap-2 overflow-x-auto">
          {[{value:'all',label:'All'}, ...days].map(d => (
            <button
              key={d.value}
              onClick={() => setSelectedDay(d.value)}
              className={`px-3 py-1 rounded border whitespace-nowrap ${selectedDay===d.value? 'bg-black text-white':'bg-white'}`}
            >{d.label}</button>
          ))}
        </div>
      </div>
      <div className="mb-3 flex items-center gap-4">
        <Link to="/classes/new" className="text-sm text-blue-600 hover:underline">+ New Class</Link>
        <button onClick={onBackup} className="text-sm text-blue-600 hover:underline">Backup DB</button>
        {backupMsg && <span className="text-sm text-slate-600">{backupMsg}</span>}
      </div>
      {(!data || data.length === 0) && (
        <div className="space-y-3 text-slate-700">
          <p>No classes</p>
          {apiUrl === 'local' && (
            <button
              className="text-sm inline-flex items-center gap-2 px-3 py-2 border rounded bg-white hover:bg-slate-50"
              onClick={async ()=>{ await post('/local/seed', {}); queryClient.invalidateQueries({ queryKey: ['classes'] }) }}
            >
              Load sample data
            </button>
          )}
        </div>
      )}
      {selectedDay === 'all' ? (
        <div className="space-y-6">
          {days.map(d => (
            grouped[d.value].length > 0 && (
              <div key={d.value}>
                <h3 className="font-semibold mb-2">{d.label}</h3>
                <ul className="divide-y border rounded bg-white">
                  {grouped[d.value].map(c => (
                    <li key={c.id} className="p-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{c.name}</div>
                        <div className="text-sm text-slate-600">Year: {c.year}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <Link to={`/class/${c.id}/mark`} className="text-sm text-blue-600 hover:underline">Mark</Link>
                        <Link to={`/class/${c.id}/students`} className="text-sm text-blue-600 hover:underline">Students</Link>
                        <Link to={`/class/${c.id}/summary`} className="text-sm text-blue-600 hover:underline">Summary</Link>
                        <button onClick={() => onDelete(c)} className="text-sm text-red-600 hover:underline">Delete</button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )
          ))}
          {grouped.unassigned.length > 0 && (
            <div>
              <h3 className="font-semibold mb-2">Unassigned</h3>
              <ul className="divide-y border rounded bg-white">
                {grouped.unassigned.map(c => (
                  <li key={c.id} className="p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{c.name}</div>
                      <div className="text-sm text-slate-600">Year: {c.year}</div>
                    </div>
                    <div className="flex items-center gap-3">
                      <select
                        className="text-sm border rounded px-2 py-1"
                        defaultValue=""
                        onChange={async (e)=>{
                          const v = e.target.value
                          if (!v) return
                          try { await updateClass.mutateAsync({ id: c.id, payload: { day_of_week: v } }) } catch (err) { alert(err.message || 'Update failed') }
                        }}
                      >
                        <option value="" disabled>Set day…</option>
                        {days.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                      </select>
                      <Link to={`/class/${c.id}/students`} className="text-sm text-blue-600 hover:underline">Students</Link>
                      <button onClick={() => onDelete(c)} className="text-sm text-red-600 hover:underline">Delete</button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <ul className="divide-y border rounded bg-white">
          {grouped[selectedDay]?.map((c) => (
            <li key={c.id} className="p-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-medium truncate">{c.name}</div>
                <div className="text-sm text-slate-600 flex items-center gap-2">
                  <span>Year: {c.year}</span>
                  {c.day_of_week && (
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 capitalize">{c.day_of_week}</span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Link to={`/class/${c.id}/mark`} className="text-sm text-blue-600 hover:underline">Mark</Link>
                <Link to={`/class/${c.id}/students`} className="text-sm text-blue-600 hover:underline">Students</Link>
                <Link to={`/class/${c.id}/summary`} className="text-sm text-blue-600 hover:underline">Summary</Link>
                <button onClick={() => onDelete(c)} className="text-sm text-red-600 hover:underline">Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
