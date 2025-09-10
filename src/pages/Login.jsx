import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { useApi } from '../lib/useApi'

export default function Login() {
  const { post } = useApi()
  const { apiUrl } = useApi()
  const navigate = useNavigate()
  const [username, setUsername] = useState('admin')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState('login') // 'login' | 'signup'

  const loginMutation = useMutation({
    mutationFn: (payload) => post('/login', payload),
    onSuccess: () => navigate('/classes'),
  })

  const signupMutation = useMutation({
    mutationFn: (payload) => post('/signup', payload),
    onSuccess: () => navigate('/classes'),
  })

  const onSubmit = (e) => {
    e.preventDefault()
    if (mode === 'login') {
      loginMutation.mutate({ username, password })
    } else {
      signupMutation.mutate({ username, password })
    }
  }

  return (
    <div className="max-w-sm mx-auto">
      <h2 className="text-xl font-semibold mb-4">{mode === 'login' ? 'Login' : 'Create account'}</h2>
      <form onSubmit={onSubmit} className="space-y-3">
        <div>
          <label className="block text-sm mb-1">Username</label>
          <input className="w-full border rounded px-3 py-2" value={username} onChange={e => setUsername(e.target.value)} />
        </div>
        <div>
          <label className="block text-sm mb-1">Password</label>
          <input type="password" className="w-full border rounded px-3 py-2" value={password} onChange={e => setPassword(e.target.value)} />
        </div>
        {(loginMutation.isError || signupMutation.isError) && (
          <div className="text-red-600 text-sm">{loginMutation.error?.message || signupMutation.error?.message || 'Request failed'}</div>
        )}
        {mode === 'login' ? (
          <button disabled={loginMutation.isPending} className="bg-black text-white rounded px-4 py-2">
            {loginMutation.isPending ? 'Signing in…' : 'Sign in'}
          </button>
        ) : (
          <button disabled={signupMutation.isPending} className="bg-black text-white rounded px-4 py-2">
            {signupMutation.isPending ? 'Creating…' : 'Create account'}
          </button>
        )}
      </form>
      <div className="mt-3 text-sm text-slate-600">
        {mode === 'login' ? (
          <button className="underline" onClick={() => { setMode('signup'); setPassword('') }}>Create a new account</button>
        ) : (
          <button className="underline" onClick={() => { setMode('login'); setPassword('') }}>Already have an account? Sign in</button>
        )}
      </div>
      <div className="my-6 flex items-center">
        <div className="flex-1 h-px bg-slate-200" />
        <span className="px-3 text-slate-500 text-sm">or</span>
        <div className="flex-1 h-px bg-slate-200" />
      </div>
      {apiUrl !== 'local' && (
        <a
          href={`${apiUrl}/login/google`}
          className="w-full inline-flex items-center justify-center gap-2 border rounded px-4 py-2 hover:bg-slate-50"
        >
          <img alt="Google" src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" className="w-5 h-5" />
          <span>Continue with Google</span>
        </a>
      )}
    </div>
  )
}
