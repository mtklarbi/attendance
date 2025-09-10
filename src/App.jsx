import { Routes, Route, Link, Navigate, useNavigate } from 'react-router-dom'
import Login from './pages/Login.jsx'
import Classes from './pages/Classes.jsx'
import Mark from './pages/Mark.jsx'
import Summary from './pages/Summary.jsx'
import ClassNew from './pages/ClassNew.jsx'
import ClassStudents from './pages/ClassStudents.jsx'
import { useApi } from './lib/useApi'

export default function App() {
  const navigate = useNavigate()
  const { post } = useApi()
  const onLogout = async () => {
    try { await post('/logout', {}) } catch (_) {}
    navigate('/login')
  }
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white shadow">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link to="/classes" className="text-lg font-semibold">attendance-local</Link>
          <nav className="flex items-center gap-3 text-sm">
            <Link className="text-slate-700 hover:text-black" to="/classes">Classes</Link>
            <Link className="text-slate-700 hover:text-black" to="/login">Login</Link>
            <button onClick={onLogout} className="text-slate-500 hover:text-black">Logout</button>
          </nav>
        </div>
      </header>
      <main className="max-w-4xl mx-auto px-4 py-6">
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/classes" element={<Classes />} />
          <Route path="/classes/new" element={<ClassNew />} />
          <Route path="/class/:id/mark" element={<Mark />} />
          <Route path="/class/:id/summary" element={<Summary />} />
          <Route path="/class/:id/students" element={<ClassStudents />} />
          <Route path="*" element={<Navigate to="/classes" replace />} />
        </Routes>
      </main>
    </div>
  )
}
