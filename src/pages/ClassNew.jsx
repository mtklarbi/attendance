import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { useApi } from '../lib/useApi'

export default function ClassNew() {
  const { post } = useApi()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [year, setYear] = useState(new Date().getFullYear())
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
  const defaultDay = days[(todayIdx + 6) % 7].value // map Sun(0)->index 6, Mon(1)->0, ...
  const [day, setDay] = useState(defaultDay)

  const create = useMutation({
    mutationFn: (payload) => post('/classes', payload),
    onSuccess: (cls) => navigate(`/class/${cls.id}/students`),
  })

  const onSubmit = (e) => {
    e.preventDefault()
    create.mutate({ name, year: Number(year), day_of_week: day })
  }

  return (
    <div className="max-w-md">
      <h2 className="text-xl font-semibold mb-4">New Class</h2>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="block text-sm mb-1">Name</label>
          <input className="w-full border rounded px-3 py-2" value={name} onChange={(e)=>setName(e.target.value)} required />
        </div>
        <div>
          <label className="block text-sm mb-1">Year</label>
          <input type="number" className="w-full border rounded px-3 py-2" value={year} onChange={(e)=>setYear(e.target.value)} required />
        </div>
        <div>
          <label className="block text-sm mb-1">Day of Week</label>
          <select className="w-full border rounded px-3 py-2" value={day} onChange={(e)=>setDay(e.target.value)} required>
            {days.map(d => (
              <option key={d.value} value={d.value}>{d.label}</option>
            ))}
          </select>
        </div>
        {create.isError && <div className="text-red-600 text-sm">{create.error.message}</div>}
        <button className="bg-black text-white rounded px-4 py-2" disabled={create.isPending}>
          {create.isPending ? 'Creating…' : 'Create'}
        </button>
      </form>
    </div>
  )
}
