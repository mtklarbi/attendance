import { execSync } from 'child_process'
import path from 'path'

async function run(cmd: string, cwd: string) {
  execSync(cmd, { stdio: 'inherit', cwd })
}

export default async function globalSetup() {
  const root = path.join(__dirname, '..')
  const apiDir = path.join(root, '..', 'api')
  // Initialize DB and seed; create test user 'admin'/'testpass'
  await run('python -m scripts.db_init', apiDir)
  await run('python -m scripts.seed', apiDir)
  // Create user via inline python to avoid interactive prompt
  const py = [
    "import os,sys",
    "sys.path.insert(0, os.path.dirname(__file__))",
    "from db import get_session",
    "from models import User",
    "from sqlalchemy import select",
    "from werkzeug.security import generate_password_hash",
    "with get_session() as db:",
    "  u = db.scalar(select(User).where(User.username=='admin'))",
    "  pwd = generate_password_hash('testpass')",
    "  if u: u.password_hash = pwd\n  else: db.add(User(username='admin', password_hash=pwd))",
  ].join('\n')
  await run(`python - << 'PY'\n${py}\nPY`, apiDir)
}

