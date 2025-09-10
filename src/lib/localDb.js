// Simple local storage database for offline mode
// Data model:
// - classes: { id, name, year, day_of_week? }
// - students: { id, first_name, last_name, class_id, number?, notes }
// - attendance: { id, class_id, student_id, date(YYYY-MM-DD), status, marked_by?, created_at?, updated_at? }
// - users: { id, username, password }
// - session: { user_id, username }

const KEY = 'attendanceLocal.db.v1'

function nowIso() {
  return new Date().toISOString()
}

export function loadDB() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw)
  } catch (_) {}
  // initialize empty db
  const db = {
    _seq: { classes: 0, students: 0, attendance: 0, users: 0 },
    classes: [],
    students: [],
    attendance: [],
    users: [],
    session: null,
  }
  saveDB(db)
  return db
}

export function saveDB(db) {
  localStorage.setItem(KEY, JSON.stringify(db))
}

function nextId(db, table) {
  db._seq[table] = (db._seq[table] || 0) + 1
  return db._seq[table]
}

export const localDb = {
  seedSample() {
    const db = loadDB()
    if (db.classes.length > 0 || db.students.length > 0) {
      return { seeded: false }
    }
    const year = new Date().getFullYear()
    const classA = { id: nextId(db, 'classes'), name: 'Class A', year }
    const classB = { id: nextId(db, 'classes'), name: 'Class B', year }
    db.classes.push(classA, classB)
    const addStu = (cls, first, last) => {
      db.students.push({ id: nextId(db, 'students'), first_name: first, last_name: last, class_id: cls.id, notes: null })
    }
    ;['Alice','Bob','Charlie','Dina','Evan','Fiona','George','Hana'].forEach((n,i)=>addStu(classA, n, 'Student'))
    ;['Ivy','Jack','Kara','Liam','Mona','Nate','Olga','Pete'].forEach((n,i)=>addStu(classB, n, 'Student'))
    // Default user for convenience
    const uid = nextId(db, 'users')
    db.users.push({ id: uid, username: 'admin', password: 'admin123' })
    db.session = { user_id: uid, username: 'admin' }
    saveDB(db)
    return { seeded: true, classes: 2, students: 16, username: 'admin', password: 'admin123' }
  },
  // Auth
  signup(username, password) {
    const db = loadDB()
    const exists = db.users.find(u => u.username === username)
    if (exists) throw new Error('username already taken')
    const id = nextId(db, 'users')
    db.users.push({ id, username, password })
    db.session = { user_id: id, username }
    saveDB(db)
    return { message: 'signed_up', username }
  },
  login(username, password) {
    const db = loadDB()
    const u = db.users.find(u => u.username === username && u.password === password)
    if (!u) throw new Error('Invalid credentials')
    db.session = { user_id: u.id, username: u.username }
    saveDB(db)
    return { message: 'logged_in', username: u.username }
  },
  logout() {
    const db = loadDB()
    db.session = null
    saveDB(db)
    return { message: 'logged_out' }
  },

  // Classes
  listClasses() {
    const db = loadDB()
    return db.classes.slice().sort((a, b) => (b.year - a.year) || a.name.localeCompare(b.name))
  },
  createClass(name, year, day_of_week) {
    if (!name || !Number.isInteger(year)) throw new Error('name (string) and year (int) are required')
    const db = loadDB()
    const dow = typeof day_of_week === 'string' && day_of_week.trim() ? day_of_week.trim().toLowerCase() : null
    const cls = { id: nextId(db, 'classes'), name: String(name), year: Number(year), day_of_week: dow }
    db.classes.push(cls)
    saveDB(db)
    return cls
  },
  updateClass(classId, patch) {
    const db = loadDB()
    const cls = db.classes.find(c => c.id === classId)
    if (!cls) throw new Error(`Class ${classId} not found`)
    if (patch.name !== undefined) {
      const v = String(patch.name || '').trim(); if (!v) throw new Error('name cannot be empty'); cls.name = v
    }
    if (patch.year !== undefined) {
      const y = patch.year; if (!Number.isInteger(y)) throw new Error('year must be an integer'); cls.year = Number(y)
    }
    if (patch.day_of_week !== undefined) {
      const val = patch.day_of_week
      if (val === null || val === '') cls.day_of_week = null
      else if (typeof val === 'string') cls.day_of_week = val.trim().toLowerCase() || null
      else throw new Error('day_of_week must be a string or null')
    }
    saveDB(db)
    return cls
  },
  deleteClass(classId) {
    const db = loadDB()
    const idx = db.classes.findIndex(c => c.id === classId)
    if (idx === -1) throw new Error(`Class ${classId} not found`)
    db.classes.splice(idx, 1)
    // cascade
    db.students = db.students.filter(s => s.class_id !== classId)
    db.attendance = db.attendance.filter(a => a.class_id !== classId)
    saveDB(db)
    return { deleted: true, id: classId }
  },

  // Students
  listStudents(classId) {
    const db = loadDB()
    const cls = db.classes.find(c => c.id === classId)
    if (!cls) throw new Error(`Class ${classId} not found`)
    return db.students
      .filter(s => s.class_id === classId)
      .slice()
      .sort((a, b) => {
        const an = a.number ?? Infinity
        const bn = b.number ?? Infinity
        if (an !== bn) return an - bn
        return a.last_name.localeCompare(b.last_name) || a.first_name.localeCompare(b.first_name)
      })
  },
  addStudent(classId, first, last, number) {
    if (!first || !last) throw new Error('first_name and last_name are required')
    if (!Number.isInteger(number)) throw new Error('number (int) is required')
    const db = loadDB()
    const cls = db.classes.find(c => c.id === classId)
    if (!cls) throw new Error(`Class ${classId} not found`)
    const dup = db.students.find(s => s.class_id === classId && s.number === number)
    if (dup) throw new Error(`number ${number} already in use for this class`)
    const stu = { id: nextId(db, 'students'), first_name: String(first), last_name: String(last), class_id: classId, number: Number(number), notes: null }
    db.students.push(stu)
    saveDB(db)
    return stu
  },
  deleteStudent(classId, studentId) {
    const db = loadDB()
    const s = db.students.find(s => s.id === studentId)
    if (!s) throw new Error(`Student ${studentId} not found`)
    if (s.class_id !== classId) throw new Error('student_id does not belong to class_id')
    db.students = db.students.filter(x => x.id !== studentId)
    db.attendance = db.attendance.filter(a => a.student_id !== studentId)
    saveDB(db)
    return { deleted: true }
  },
  updateStudent(classId, studentId, patch) {
    const db = loadDB()
    const s = db.students.find(s => s.id === studentId)
    if (!s) throw new Error(`Student ${studentId} not found`)
    if (s.class_id !== classId) throw new Error('student_id does not belong to class_id')
    if (patch.first_name !== undefined) {
      const v = String(patch.first_name || '').trim(); if (!v) throw new Error('first_name cannot be empty'); s.first_name = v
    }
    if (patch.last_name !== undefined) {
      const v = String(patch.last_name || '').trim(); if (!v) throw new Error('last_name cannot be empty'); s.last_name = v
    }
    if (patch.number !== undefined) {
      const num = patch.number
      if (num !== null && !Number.isInteger(num)) throw new Error('number must be an integer or null')
      if (num !== null) {
        const dup = db.students.find(x => x.class_id === classId && x.id !== studentId && x.number === num)
        if (dup) throw new Error(`number ${num} already in use for this class`)
        s.number = Number(num)
      } else {
        s.number = null
      }
    }
    if (patch.notes !== undefined) {
      if (patch.notes !== null && typeof patch.notes !== 'string') throw new Error('notes must be a string or null')
      s.notes = patch.notes
    }
    saveDB(db)
    return s
  },

  // Attendance
  listAttendance(classId, date) {
    const db = loadDB()
    const cls = db.classes.find(c => c.id === classId)
    if (!cls) throw new Error(`Class ${classId} not found`)
    return db.attendance.filter(a => a.class_id === classId && a.date === date)
  },
  upsertAttendance({ class_id, student_id, date, status, marked_by }) {
    const allowed = ['present', 'absent', 'late']
    const s = String(status || '').toLowerCase().trim()
    if (!allowed.includes(s)) throw new Error(`status must be one of ${allowed.join(', ')}`)
    const db = loadDB()
    const cls = db.classes.find(c => c.id === class_id)
    if (!cls) throw new Error(`Class ${class_id} not found`)
    const stu = db.students.find(x => x.id === student_id)
    if (!stu) throw new Error(`Student ${student_id} not found`)
    if (stu.class_id !== class_id) throw new Error('student_id does not belong to class_id')
    let att = db.attendance.find(a => a.class_id === class_id && a.student_id === student_id && a.date === date)
    const ts = nowIso()
    if (att) {
      att.status = s
      att.marked_by = marked_by
      att.updated_at = ts
    } else {
      att = { id: nextId(db, 'attendance'), class_id, student_id, date, status: s, marked_by: marked_by || null, created_at: ts, updated_at: ts }
      db.attendance.push(att)
    }
    saveDB(db)
    return att
  },

  importRoster(csvText) {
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
    const rows = lines.slice(1).map(line => {
      const cols = line.split(',')
      const obj = {}
      headers.forEach((h, i) => { obj[h] = (cols[i] ?? '').trim() })
      return obj
    }).filter(r => Object.values(r).some(Boolean))

    const db = loadDB()
    let created_classes = 0, created_students = 0
    for (const row of rows) {
      const class_name = String(row.class_name || '').trim()
      const year = Number(row.year)
      const first = String(row.first_name || '').trim()
      const last = String(row.last_name || '').trim()
      const rawNum = String(row.number || '').trim()
      const num = Number(rawNum)
      if (!rawNum || !Number.isFinite(num)) throw new Error(`Invalid number for row: ${JSON.stringify(row)}`)
      if (!class_name || !first || !last || !Number.isFinite(year)) throw new Error(`Invalid row: ${JSON.stringify(row)}`)
      let cls = db.classes.find(c => c.name === class_name && c.year === year)
      if (!cls) { cls = { id: nextId(db, 'classes'), name: class_name, year }; db.classes.push(cls); created_classes++ }
      const exists = db.students.find(s => s.class_id === cls.id && s.first_name === first && s.last_name === last)
      if (exists) {
        const dup = db.students.find(s => s.class_id === cls.id && s.id !== exists.id && s.number === num)
        if (dup) throw new Error(`number ${num} already in use for class '${class_name}' (${year})`)
        exists.number = num
        continue
      }
      const dup = db.students.find(s => s.class_id === cls.id && s.number === num)
      if (dup) throw new Error(`number ${num} already in use for class '${class_name}' (${year})`)
      db.students.push({ id: nextId(db, 'students'), first_name: first, last_name: last, class_id: cls.id, number: num, notes: null }); created_students++
    }
    saveDB(db)
    return { classes_created: created_classes, students_created: created_students }
  },

  exportCsv(classId, date) {
    const db = loadDB()
    const cls = db.classes.find(c => c.id === classId)
    if (!cls) throw new Error(`Class ${classId} not found`)
    const class_name = cls.name
    const class_year = cls.year
    const students = db.students.filter(s => s.class_id === classId)
    const byId = new Map(students.map(s => [s.id, s]))
    const rows = students.map(s => {
      const a = db.attendance.find(x => x.class_id === classId && x.student_id === s.id && x.date === date)
      return [class_name, class_year, date, s.first_name, s.last_name, a?.status || '', a?.marked_by || '']
    })
    const header = ['class_name','year','date','first_name','last_name','status','marked_by']
    const csv = [header.join(','), ...rows.map(r => r.map(v => String(v ?? '')).join(','))].join('\n')
    return { filename: `attendance_${class_name.replace(/\s+/g,'_')}_${date}.csv`, csv }
  },

  backupJson() {
    const db = loadDB()
    const { _seq, classes, students, attendance, users } = db
    const payload = { _seq, classes, students, attendance, users }
    const json = JSON.stringify(payload)
    return { filename: `attendance_local_backup_${new Date().toISOString().replace(/[:.]/g,'-')}.json`, json }
  }
}
