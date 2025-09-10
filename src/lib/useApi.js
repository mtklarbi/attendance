import { Capacitor } from '@capacitor/core'
import { localDb } from './localDb'
import { sqliteDb } from './sqliteDb'

let API_URL = 'http://localhost:5002';
try {
  const override = typeof localStorage !== 'undefined' ? localStorage.getItem('apiUrlOverride') : null;
  API_URL = override || import.meta.env.VITE_API_URL || 'http://localhost:5002';
} catch (_) {
  API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5002';
}

async function handleResponse(res) {
  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const body = isJson ? await res.json().catch(() => ({})) : await res.text().catch(() => '');
  if (!res.ok) {
    const message = isJson ? (body?.error?.message || JSON.stringify(body)) : (body || res.statusText);
    const error = new Error(message || `Request failed: ${res.status}`);
    error.status = res.status;
    error.body = body;
    throw error;
  }
  return body;
}

function hasSQLitePlugin() {
  return Capacitor.isNativePlatform() && !!(Capacitor?.Plugins?.CapacitorSQLite)
}

function isLocalMode() {
  // Enable via env or when running as native without explicit API
  const envUrl = import.meta.env.VITE_API_URL
  const flag = import.meta.env.VITE_LOCAL_MODE === '1'
  if (flag) return true
  if (Capacitor.isNativePlatform() && (!envUrl || envUrl === '')) return true
  return false
}

// Minimal router to local DB for offline mode
async function localGet(path) {
  const u = new URL(path, 'http://local')
  if (u.pathname === '/classes') return localDb.listClasses()
  if (u.pathname === '/attendance') {
    const classId = Number(u.searchParams.get('class_id'))
    const date = String(u.searchParams.get('date') || '')
    if (!classId || !date) throw new Error('Missing required query params: class_id, date')
    return localDb.listAttendance(classId, date)
  }
  if (/^\/classes\/\d+\/students$/.test(u.pathname)) {
    const m = u.pathname.match(/^\/classes\/(\d+)\/students$/)
    return localDb.listStudents(Number(m[1]))
  }
  throw new Error(`Not implemented (GET ${u.pathname}) in local mode`)
}

async function localPost(path, data) {
  if (path === '/login') return localDb.login(String(data?.username||''), String(data?.password||''))
  if (path === '/signup') return localDb.signup(String(data?.username||''), String(data?.password||''))
  if (path === '/logout') return localDb.logout()
  if (path === '/backup') {
    const { filename, json } = localDb.backupJson()
    const blob = new Blob([json], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    return { ok: true, filename }
  }
  if (path === '/local/seed') {
    return localDb.seedSample()
  }
  if (path === '/roster/import') {
    const csv = String(data?.csv_text || '')
    return localDb.importRoster(csv)
  }
  if (path === '/classes') return localDb.createClass(String(data?.name||''), Number(data?.year), data?.day_of_week)
  if (path === '/attendance') return localDb.upsertAttendance(data || {})
  const mAdd = path.match(/^\/classes\/(\d+)\/students$/)
  if (mAdd) return localDb.addStudent(Number(mAdd[1]), String(data?.first_name||''), String(data?.last_name||''), Number(data?.number))
  const mPatch = path.match(/^\/classes\/(\d+)\/students\/(\d+)$/)
  if (mPatch && data && Object.keys(data).length > 0) return localDb.updateStudent(Number(mPatch[1]), Number(mPatch[2]), data)
  throw new Error(`Not implemented (POST ${path}) in local mode`)
}

async function localPatch(path, data) {
  const m = path.match(/^\/classes\/(\d+)$/)
  if (m) return localDb.updateClass(Number(m[1]), data || {})
  throw new Error(`Not implemented (PATCH ${path}) in local mode`)
}

async function localDel(path) {
  const mDel = path.match(/^\/classes\/(\d+)$/)
  if (mDel) return localDb.deleteClass(Number(mDel[1]))
  const mStu = path.match(/^\/classes\/(\d+)\/students\/(\d+)$/)
  if (mStu) return localDb.deleteStudent(Number(mStu[1]), Number(mStu[2]))
  throw new Error(`Not implemented (DELETE ${path}) in local mode`)
}

export function useApi() {
  const preferSQLite = (import.meta.env.VITE_SQLITE_MODE || '1') === '1'
  if (preferSQLite && hasSQLitePlugin()) {
    // SQLite-backed local API
    const get = async (path) => {
      const u = new URL(path, 'http://local')
      if (u.pathname === '/classes') return sqliteDb.listClasses()
      if (u.pathname === '/attendance') {
        const classId = Number(u.searchParams.get('class_id'))
        const date = String(u.searchParams.get('date') || '')
        if (!classId || !date) throw new Error('Missing required query params: class_id, date')
        return sqliteDb.listAttendance(classId, date)
      }
      if (/^\/classes\/\d+\/students$/.test(u.pathname)) {
        const m = u.pathname.match(/^\/classes\/(\d+)\/students$/)
        return sqliteDb.listStudents(Number(m[1]))
      }
      throw new Error(`Not implemented (GET ${u.pathname}) in sqlite mode`)
    }
    const post = async (path, data) => {
      if (path === '/login') return sqliteDb.login(String(data?.username||''), String(data?.password||''))
      if (path === '/signup') return sqliteDb.signup(String(data?.username||''), String(data?.password||''))
      if (path === '/logout') return sqliteDb.logout()
      if (path === '/backup') { const { filename, json } = await sqliteDb.backupJson(); const blob = new Blob([json], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove(); return { ok: true, filename } }
      if (path === '/roster/import') return sqliteDb.importRoster(String(data?.csv_text||''))
      if (path === '/classes') return sqliteDb.createClass(String(data?.name||''), Number(data?.year))
      if (path === '/attendance') return sqliteDb.upsertAttendance(data || {})
      const mAdd = path.match(/^\/classes\/(\d+)\/students$/)
      if (mAdd) return sqliteDb.addStudent(Number(mAdd[1]), String(data?.first_name||''), String(data?.last_name||''), Number(data?.number))
      const mPatch = path.match(/^\/classes\/(\d+)\/students\/(\d+)$/)
      if (mPatch && data && Object.keys(data).length > 0) return sqliteDb.updateStudent(Number(mPatch[1]), Number(mPatch[2]), data)
      if (path === '/local/seed') return sqliteDb.seedSample()
      throw new Error(`Not implemented (POST ${path}) in sqlite mode`)
    }
    const del = async (path) => {
      const mDel = path.match(/^\/classes\/(\d+)$/)
      if (mDel) return sqliteDb.deleteClass(Number(mDel[1]))
      const mStu = path.match(/^\/classes\/(\d+)\/students\/(\d+)$/)
      if (mStu) return sqliteDb.deleteStudent(Number(mStu[1]), Number(mStu[2]))
      throw new Error(`Not implemented (DELETE ${path}) in sqlite mode`)
    }
    const patch = async (path, data) => {
      if (path.match(/^\/classes\/(\d+)$/)) {
        // Optional: implement when sqlite mode supports class updates
        throw new Error('PATCH /classes/:id not implemented in sqlite mode')
      }
      throw new Error(`Not implemented (PATCH ${path}) in sqlite mode`)
    }
    return { apiUrl: 'local', get, post, del, patch }
  }
  if (isLocalMode()) {
    return {
      apiUrl: 'local',
      get: localGet,
      post: localPost,
      del: localDel,
      patch: localPatch,
    }
  }
  const get = async (path) => {
    const res = await fetch(`${API_URL}${path}`, {
      method: 'GET',
      credentials: 'include',
    });
    return handleResponse(res);
  };

  const post = async (path, data) => {
    const url = `${API_URL}${path}`;
    const body = data ?? {};
    const doFetch = async () => {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      return handleResponse(res);
    };
    // Offline-first queue for attendance mutations
    if (!navigator.onLine && path.startsWith('/attendance')) {
      if (navigator.serviceWorker?.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'queue-attendance', url, body });
      }
      return { queued: true };
    }
    try {
      return await doFetch();
    } catch (e) {
      if (path.startsWith('/attendance')) {
        if (navigator.serviceWorker?.controller) {
          navigator.serviceWorker.controller.postMessage({ type: 'queue-attendance', url, body });
          return { queued: true };
        }
      }
      throw e;
    }
  };

  const del = async (path) => {
    const res = await fetch(`${API_URL}${path}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    return handleResponse(res);
  };

  const patch = async (path, data) => {
    const res = await fetch(`${API_URL}${path}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(data || {}),
    });
    return handleResponse(res);
  };

  return { apiUrl: API_URL, get, post, del, patch };
}
