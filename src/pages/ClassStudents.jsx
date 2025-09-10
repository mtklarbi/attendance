import { useCallback, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useApi } from '../lib/useApi'

const REQUIRED_COLUMNS = ['class_name','year','first_name','last_name','number']

export default function ClassStudents() {
  const { id } = useParams()
  const classId = Number(id)
  const { get, post, del, apiUrl } = useApi()
  const qc = useQueryClient()

  const studentsQuery = useQuery({
    queryKey: ['students', classId],
    queryFn: () => get(`/classes/${classId}/students`),
  })

  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const [number, setNumber] = useState('')

  const addStudent = useMutation({
    mutationFn: (payload) => post(`/classes/${classId}/students`, payload),
    onSuccess: () => { setFirst(''); setLast(''); setNumber(''); qc.invalidateQueries({ queryKey: ['students', classId] }) },
  })

  const removeStudent = useMutation({
    mutationFn: async (studentId) => {
      return await del(`/classes/${classId}/students/${studentId}`)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['students', classId] })
  })

  const updateNotes = useMutation({
    mutationFn: async ({ studentId, notes }) => {
      if (apiUrl === 'local') {
        return await post(`/classes/${classId}/students/${studentId}`, { notes })
      }
      const res = await fetch(`${apiUrl}/classes/${classId}/students/${studentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ notes }),
      })
      if (!res.ok) {
        const t = await res.text(); throw new Error(t || 'Update failed')
      }
      return res.json()
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['students', classId] })
  })

  const updateStudent = useMutation({
    mutationFn: async ({ studentId, first_name, last_name, number }) => {
      const payload = { first_name, last_name, number }
      if (apiUrl === 'local') {
        return await post(`/classes/${classId}/students/${studentId}`, payload)
      }
      const res = await fetch(`${apiUrl}/classes/${classId}/students/${studentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      })
      if (!res.ok) { const t = await res.text(); throw new Error(t || 'Update failed') }
      return res.json()
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['students', classId] })
  })

  // CSV import UI
  const [csvText, setCsvText] = useState('')
  const [csvError, setCsvError] = useState('')
  const [preview, setPreview] = useState([])

  const parseCsv = useCallback((text) => {
    setCsvError('')
    try {
      const lines = text.split(/\r?\n/).filter(Boolean)
      if (lines.length === 0) throw new Error('Empty CSV')
      const headers = lines[0].split(',').map(s=>s.trim())
      const missing = REQUIRED_COLUMNS.filter(c => !headers.includes(c))
      const extra = headers.filter(h => !REQUIRED_COLUMNS.includes(h))
      if (missing.length || extra.length) {
        const parts = []
        if (missing.length) parts.push(`missing: ${missing.join(', ')}`)
        if (extra.length) parts.push(`unexpected: ${extra.join(', ')}`)
        throw new Error(`Bad columns (${parts.join('; ')}). Expected: ${REQUIRED_COLUMNS.join(', ')}`)
      }
      const rows = lines.slice(1).map(line => {
        const cols = line.split(',')
        const obj = {}
        headers.forEach((h, i) => { obj[h] = (cols[i] ?? '').trim() })
        return obj
      }).filter(r => Object.values(r).some(Boolean))
      setPreview(rows.slice(0, 20))
    } catch (e) {
      setPreview([])
      setCsvError(e.message)
    }
  }, [])

  const onDrop = useCallback((e) => {
    e.preventDefault()
    const file = e.dataTransfer.files?.[0]
    if (file) {
      file.text().then((t) => { setCsvText(t); parseCsv(t) })
    }
  }, [parseCsv])
  const onSelect = useCallback((e) => {
    const file = e.target.files?.[0]
    if (file) file.text().then((t)=>{ setCsvText(t); parseCsv(t) })
  }, [parseCsv])

  const importMutation = useMutation({
    mutationFn: (payload) => post('/roster/import', payload),
    onSuccess: () => { setCsvText(''); setPreview([]); qc.invalidateQueries({ queryKey: ['students', classId] }) },
    onError: (err) => setCsvError(err.message)
  })

  const confirmImport = () => {
    if (!csvText) return
    importMutation.mutate({ csv_text: csvText })
  }

  return (
    <div>
      <h2 className="text-xl font-semibold mb-4">Manage Students</h2>
      <div className="grid md:grid-cols-2 gap-6">
        <div>
          <h3 className="font-medium mb-2">Add student</h3>
          <form onSubmit={(e)=>{ e.preventDefault(); addStudent.mutate({ first_name:first, last_name:last, number: Number(number) }) }} className="space-y-2">
            <input placeholder="First name" className="w-full border rounded px-3 py-2" value={first} onChange={e=>setFirst(e.target.value)} required />
            <input placeholder="Last name" className="w-full border rounded px-3 py-2" value={last} onChange={e=>setLast(e.target.value)} required />
            <input placeholder="Student number" type="number" className="w-full border rounded px-3 py-2" value={number} onChange={e=>setNumber(e.target.value)} required />
            {addStudent.isError && <div className="text-red-600 text-sm">{addStudent.error.message}</div>}
            <button className="bg-black text-white rounded px-4 py-2" disabled={addStudent.isPending}>{addStudent.isPending?'Adding…':'Add'}</button>
          </form>
          <div className="mt-6">
            <h3 className="font-medium mb-2">Students</h3>
            {studentsQuery.isLoading ? <p>Loading…</p> : (
              <ul className="divide-y border rounded bg-white">
                {(studentsQuery.data||[]).map(s => (
                  <li key={s.id} className="p-3 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{s.last_name}, {s.first_name} {typeof s.number === 'number' ? `(No. ${s.number})` : ''}</div>
                      </div>
                      <button onClick={()=>removeStudent.mutate(s.id)} className="text-sm text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400" aria-label={`Remove ${s.first_name} ${s.last_name}`}>Remove</button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-end">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1" htmlFor={`first-${s.id}`}>First name</label>
                        <input id={`first-${s.id}`} defaultValue={s.first_name} className="w-full border rounded px-2 py-2 text-sm" />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1" htmlFor={`last-${s.id}`}>Last name</label>
                        <input id={`last-${s.id}`} defaultValue={s.last_name} className="w-full border rounded px-2 py-2 text-sm" />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1" htmlFor={`num-${s.id}`}>Number</label>
                        <input id={`num-${s.id}`} type="number" defaultValue={s.number ?? ''} className="w-full border rounded px-2 py-2 text-sm" />
                      </div>
                      <div className="mt-2 md:mt-0">
                        <button onClick={() => {
                          const f = document.getElementById(`first-${s.id}`)
                          const l = document.getElementById(`last-${s.id}`)
                          const n = document.getElementById(`num-${s.id}`)
                          const first_name = f && 'value' in f ? f.value : s.first_name
                          const last_name = l && 'value' in l ? l.value : s.last_name
                          const numVal = n && 'value' in n ? n.value : ''
                          const num = String(numVal).trim() === '' ? null : Number(numVal)
                          updateStudent.mutate({ studentId: s.id, first_name, last_name, number: num })
                        }} className="text-sm rounded px-3 py-2 border bg-white hover:bg-slate-50 w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" aria-label={`Save ${s.first_name} ${s.last_name}`}>Save</button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 mb-1" htmlFor={`notes-${s.id}`}>Notes</label>
                      <div className="flex items-start gap-2">
                        <textarea id={`notes-${s.id}`} defaultValue={s.notes || ''} className="w-full border rounded px-2 py-2 text-sm" rows={2} />
                        <button onClick={() => {
                          const el = document.getElementById(`notes-${s.id}`)
                          const val = el && 'value' in el ? el.value : ''
                          updateNotes.mutate({ studentId: s.id, notes: val })
                        }} className="text-sm rounded px-3 py-2 border bg-white hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" aria-label={`Save notes for ${s.first_name} ${s.last_name}`}>Save</button>
                      </div>
                    </div>
                    {(updateStudent.isError || addStudent.isError || updateNotes.isError) && (
                      <div className="text-red-600 text-sm">{updateStudent.error?.message || addStudent.error?.message || updateNotes.error?.message}</div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div>
          <h3 className="font-medium mb-2">CSV import</h3>
          <div
            onDragOver={(e)=>{ e.preventDefault() }}
            onDrop={onDrop}
            className="border-2 border-dashed rounded p-6 text-center bg-white"
          >
            <p className="text-sm text-slate-600">Drop CSV here, or choose a file.</p>
            <input type="file" accept=".csv,text/csv" onChange={onSelect} className="mt-3" />
          </div>
          {csvError && <div className="mt-3 text-red-600 text-sm">{csvError}</div>}
          {preview.length>0 && (
            <div className="mt-4">
              <div className="text-sm text-slate-600 mb-2">Preview (first {preview.length} rows)</div>
              <div className="overflow-x-auto max-h-64">
                <table className="min-w-full bg-white border rounded text-sm">
                  <thead>
                    <tr className="bg-slate-100 text-left">
                      {REQUIRED_COLUMNS.map(c => <th key={c} className="px-2 py-1">{c}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.map((r, i) => (
                      <tr key={i} className="border-t">
                        {REQUIRED_COLUMNS.map(c => <td key={c} className="px-2 py-1">{r[c]}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button onClick={confirmImport} className="mt-3 bg-slate-900 text-white rounded px-4 py-2" disabled={importMutation.isPending}>
                {importMutation.isPending ? 'Importing…' : 'Confirm import'}
              </button>
              {importMutation.isSuccess && (
                <div className="text-green-700 text-sm mt-2">Imported: {importMutation.data.classes_created} classes, {importMutation.data.students_created} students.</div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
