// SQLite-backed storage for native (Capacitor) using @capacitor-community/sqlite
// No direct import to avoid bundling issues if plugin not installed.
import { Capacitor } from '@capacitor/core'

const DB = 'attendance_local'

function getPlugin() {
  const p = Capacitor?.Plugins?.CapacitorSQLite
  if (!p) throw new Error('SQLite plugin not available')
  return p
}

let initialized = false
async function init() {
  if (initialized) return
  const sqlite = getPlugin()
  try {
    if (sqlite.createConnection) {
      await sqlite.createConnection({ database: DB, version: 1, encrypted: false, mode: 'no-encryption' })
      await sqlite.open({ database: DB })
    } else {
      // Older API (v3)
      await sqlite.open({ database: DB, encrypted: false, mode: 'no-encryption' })
    }
  } catch (_) {
    // ignore if already open
  }
  const schema = `
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS classes (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    year INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    class_id INTEGER NOT NULL,
    number INTEGER,
    notes TEXT,
    FOREIGN KEY(class_id) REFERENCES classes(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS attendance (
    id INTEGER PRIMARY KEY,
    class_id INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    status TEXT NOT NULL,
    marked_by TEXT,
    created_at TEXT,
    updated_at TEXT,
    FOREIGN KEY(class_id) REFERENCES classes(id) ON DELETE CASCADE,
    FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE CASCADE
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_att_unique ON attendance(class_id, student_id, date);
  CREATE INDEX IF NOT EXISTS idx_students_class ON students(class_id);
  CREATE UNIQUE INDEX IF NOT EXISTS uq_students_class_number ON students(class_id, number);
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS session (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    user_id INTEGER,
    username TEXT
  );
  `
  await getPlugin().execute({ database: DB, statements: schema })
  initialized = true
}

async function query(statement, values = []) {
  await init()
  const res = await getPlugin().query({ database: DB, statement, values })
  return res.values || []
}
async function run(statement, values = []) {
  await init()
  const res = await getPlugin().run({ database: DB, statement, values })
  return res?.changes || { changes: 0, lastId: 0 }
}

function nowIso() { return new Date().toISOString() }

export const sqliteDb = {
  // Auth/session
  async signup(username, password) {
    if (!username || !password) throw new Error('username and password are required')
    const ins = await run('INSERT INTO users (username, password) VALUES (?, ?)', [username, password])
    const uid = ins.lastId
    await run('DELETE FROM session WHERE id = 1')
    await run('INSERT INTO session (id, user_id, username) VALUES (1, ?, ?)', [uid, username])
    return { message: 'signed_up', username }
  },
  async login(username, password) {
    const rows = await query('SELECT id, username FROM users WHERE username = ? AND password = ?', [username, password])
    if (rows.length === 0) throw new Error('Invalid credentials')
    await run('DELETE FROM session WHERE id = 1')
    await run('INSERT INTO session (id, user_id, username) VALUES (1, ?, ?)', [rows[0].id, rows[0].username])
    return { message: 'logged_in', username: rows[0].username }
  },
  async logout() {
    await run('DELETE FROM session WHERE id = 1')
    return { message: 'logged_out' }
  },

  // Classes
  async listClasses() {
    return await query('SELECT id, name, year FROM classes ORDER BY year DESC, name ASC')
  },
  async createClass(name, year) {
    if (!name || !Number.isInteger(year)) throw new Error('name (string) and year (int) are required')
    const res = await run('INSERT INTO classes (name, year) VALUES (?, ?)', [String(name), Number(year)])
    return { id: res.lastId, name: String(name), year: Number(year) }
  },
  async deleteClass(classId) {
    const res = await run('DELETE FROM classes WHERE id = ?', [classId])
    if (!res.changes) throw new Error(`Class ${classId} not found`)
    return { deleted: true, id: classId }
  },

  // Students
  async listStudents(classId) {
    const cls = await query('SELECT id FROM classes WHERE id = ?', [classId])
    if (cls.length === 0) throw new Error(`Class ${classId} not found`)
    return await query('SELECT id, first_name, last_name, class_id, number, COALESCE(notes, NULL) AS notes FROM students WHERE class_id = ? ORDER BY CASE WHEN number IS NULL THEN 1 ELSE 0 END, number ASC, last_name ASC, first_name ASC', [classId])
  },
  async addStudent(classId, first, last, number) {
    if (!first || !last) throw new Error('first_name and last_name are required')
    if (!Number.isInteger(number)) throw new Error('number (int) is required')
    const cls = await query('SELECT id FROM classes WHERE id = ?', [classId])
    if (cls.length === 0) throw new Error(`Class ${classId} not found`)
    const dup = await query('SELECT id FROM students WHERE class_id = ? AND number = ?', [classId, Number(number)])
    if (dup.length) throw new Error(`number ${number} already in use for this class`)
    const res = await run('INSERT INTO students (first_name, last_name, class_id, number) VALUES (?, ?, ?, ?)', [String(first), String(last), classId, Number(number)])
    return { id: res.lastId, first_name: String(first), last_name: String(last), class_id: classId, number: Number(number), notes: null }
  },
  async deleteStudent(classId, studentId) {
    const row = await query('SELECT class_id FROM students WHERE id = ?', [studentId])
    if (row.length === 0) throw new Error(`Student ${studentId} not found`)
    if (row[0].class_id !== classId) throw new Error('student_id does not belong to class_id')
    await run('DELETE FROM students WHERE id = ?', [studentId])
    return { deleted: true }
  },
  async updateStudent(classId, studentId, patch) {
    const s = await query('SELECT id, first_name, last_name, class_id, number, notes FROM students WHERE id = ?', [studentId])
    if (s.length === 0) throw new Error(`Student ${studentId} not found`)
    if (s[0].class_id !== classId) throw new Error('student_id does not belong to class_id')
    const upd = { ...s[0] }
    if (patch.first_name !== undefined) { const v = String(patch.first_name || '').trim(); if (!v) throw new Error('first_name cannot be empty'); upd.first_name = v }
    if (patch.last_name !== undefined) { const v = String(patch.last_name || '').trim(); if (!v) throw new Error('last_name cannot be empty'); upd.last_name = v }
    if (patch.number !== undefined) {
      const num = patch.number
      if (num !== null && !Number.isInteger(num)) throw new Error('number must be an integer or null')
      if (num !== null) {
        const dup = await query('SELECT id FROM students WHERE class_id = ? AND id != ? AND number = ?', [classId, studentId, Number(num)])
        if (dup.length) throw new Error(`number ${num} already in use for this class`)
        upd.number = Number(num)
      } else {
        upd.number = null
      }
    }
    if (patch.notes !== undefined) { if (patch.notes !== null && typeof patch.notes !== 'string') throw new Error('notes must be a string or null'); upd.notes = patch.notes }
    await run('UPDATE students SET first_name = ?, last_name = ?, number = ?, notes = ? WHERE id = ?', [upd.first_name, upd.last_name, upd.number ?? null, upd.notes ?? null, studentId])
    return upd
  },

  // Attendance
  async listAttendance(classId, date) {
    const cls = await query('SELECT id FROM classes WHERE id = ?', [classId])
    if (cls.length === 0) throw new Error(`Class ${classId} not found`)
    return await query('SELECT id, class_id, student_id, date, status, marked_by, created_at, updated_at FROM attendance WHERE class_id = ? AND date = ?', [classId, String(date)])
  },
  async upsertAttendance({ class_id, student_id, date, status, marked_by }) {
    const allowed = ['present', 'absent', 'late']
    const s = String(status || '').toLowerCase().trim()
    if (!allowed.includes(s)) throw new Error(`status must be one of ${allowed.join(', ')}`)
    const stu = await query('SELECT class_id FROM students WHERE id = ?', [student_id])
    if (stu.length === 0) throw new Error(`Student ${student_id} not found`)
    if (stu[0].class_id !== class_id) throw new Error('student_id does not belong to class_id')
    const ts = nowIso()
    const upd = await run('UPDATE attendance SET status = ?, marked_by = ?, updated_at = ? WHERE class_id = ? AND student_id = ? AND date = ?', [s, marked_by ?? null, ts, class_id, student_id, String(date)])
    if (!upd.changes) {
      const ins = await run('INSERT INTO attendance (class_id, student_id, date, status, marked_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [class_id, student_id, String(date), s, marked_by ?? null, ts, ts])
      return { id: ins.lastId, class_id, student_id, date: String(date), status: s, marked_by: marked_by ?? null, created_at: ts, updated_at: ts }
    }
    const row = await query('SELECT id, class_id, student_id, date, status, marked_by, created_at, updated_at FROM attendance WHERE class_id = ? AND student_id = ? AND date = ?', [class_id, student_id, String(date)])
    return row[0]
  },

  // Roster import/export/backup
  async importRoster(csvText) {
    const REQUIRED = ['class_name','year','first_name','last_name','number']
    const lines = csvText.split(/\r?\n/).filter(Boolean)
    if (lines.length === 0) throw new Error('Empty CSV')
    const headers = lines[0].split(',').map(h => h.trim())
    const missing = REQUIRED.filter(c => !headers.includes(c))
    const extra = headers.filter(h => !REQUIRED.includes(h))
    if (missing.length || extra.length) {
      const parts = []
      if (missing.length) parts.push(`missing: ${missing.join(', ')}`)
      if (extra.length) parts.push(`unexpected: ${extra.join(', ')}`)
      throw new Error(`Invalid CSV columns (${parts.join('; ')}). Expected: ${REQUIRED.join(', ')}`)
    }
    let created_classes = 0, created_students = 0
    for (const line of lines.slice(1)) {
      if (!line.trim()) continue
      const cols = line.split(',')
      const obj = {}; headers.forEach((h,i)=>obj[h]=(cols[i]??'').trim())
      const class_name = String(obj.class_name || '')
      const year = Number(obj.year)
      const first = String(obj.first_name || '')
      const last = String(obj.last_name || '')
      const rawNum = String(obj.number || '').trim()
      const num = Number(rawNum)
      if (!rawNum || !Number.isFinite(num)) throw new Error(`Invalid number for row: ${JSON.stringify(obj)}`)
      if (!class_name || !first || !last || !Number.isFinite(year)) throw new Error(`Invalid row: ${JSON.stringify(obj)}`)
      let cls = await query('SELECT id FROM classes WHERE name = ? AND year = ?', [class_name, year])
      let class_id
      if (cls.length === 0) { const r = await run('INSERT INTO classes (name, year) VALUES (?, ?)', [class_name, year]); class_id = r.lastId; created_classes++ } else { class_id = cls[0].id }
      const exists = await query('SELECT id, number FROM students WHERE class_id = ? AND first_name = ? AND last_name = ?', [class_id, first, last])
      if (exists.length) {
        const dup = await query('SELECT id FROM students WHERE class_id = ? AND id != ? AND number = ?', [class_id, exists[0].id, num])
        if (dup.length) throw new Error(`number ${num} already in use for class '${class_name}' (${year})`)
        await run('UPDATE students SET number = ? WHERE id = ?', [num, exists[0].id])
        continue
      }
      const dup = await query('SELECT id FROM students WHERE class_id = ? AND number = ?', [class_id, num])
      if (dup.length) throw new Error(`number ${num} already in use for class '${class_name}' (${year})`)
      await run('INSERT INTO students (first_name, last_name, class_id, number) VALUES (?, ?, ?, ?)', [first, last, class_id, num]); created_students++
    }
    return { classes_created: created_classes, students_created: created_students }
  },
  async exportCsv(classId, date) {
    const cls = await query('SELECT name, year FROM classes WHERE id = ?', [classId])
    if (cls.length === 0) throw new Error(`Class ${classId} not found`)
    const class_name = cls[0].name, class_year = cls[0].year
    const students = await query('SELECT id, first_name, last_name FROM students WHERE class_id = ? ORDER BY last_name, first_name', [classId])
    const rows = []
    for (const s of students) {
      const a = await query('SELECT status, marked_by FROM attendance WHERE class_id = ? AND student_id = ? AND date = ?', [classId, s.id, String(date)])
      rows.push([class_name, class_year, String(date), s.first_name, s.last_name, a[0]?.status || '', a[0]?.marked_by || ''])
    }
    const header = ['class_name','year','date','first_name','last_name','status','marked_by']
    const csv = [header.join(','), ...rows.map(r => r.map(v => String(v ?? '')).join(','))].join('\n')
    return { filename: `attendance_${class_name.replace(/\s+/g,'_')}_${date}.csv`, csv }
  },
  async backupJson() {
    const classes = await query('SELECT id,name,year FROM classes')
    const students = await query('SELECT id,first_name,last_name,class_id,notes FROM students')
    const attendance = await query('SELECT id,class_id,student_id,date,status,marked_by,created_at,updated_at FROM attendance')
    const users = await query('SELECT id,username FROM users')
    const payload = { _seq: {}, classes, students, attendance, users }
    const json = JSON.stringify(payload)
    return { filename: `attendance_local_backup_${new Date().toISOString().replace(/[:.]/g,'-')}.json`, json }
  },

  async seedSample() {
    // no-op if already seeded
    const any = await query('SELECT COUNT(1) AS c FROM classes')
    if ((any[0]?.c || 0) > 0) return { seeded: false }
    const year = new Date().getFullYear()
    const a = await run('INSERT INTO classes (name, year) VALUES (?, ?)', ['Class A', year])
    const b = await run('INSERT INTO classes (name, year) VALUES (?, ?)', ['Class B', year])
    const addStu = async (cid, first, last) => { await run('INSERT INTO students (first_name,last_name,class_id) VALUES (?,?,?)', [first,last,cid]) }
    for (const n of ['Alice','Bob','Charlie','Dina','Evan','Fiona','George','Hana']) await addStu(a.lastId, n, 'Student')
    for (const n of ['Ivy','Jack','Kara','Liam','Mona','Nate','Olga','Pete']) await addStu(b.lastId, n, 'Student')
    const u = await run('INSERT INTO users (username,password) VALUES (?,?)', ['admin','admin123'])
    await run('DELETE FROM session WHERE id = 1')
    await run('INSERT INTO session (id,user_id,username) VALUES (1, ?, ?)', [u.lastId, 'admin'])
    return { seeded: true, classes: 2, students: 16, username: 'admin', password: 'admin123' }
  }
}
