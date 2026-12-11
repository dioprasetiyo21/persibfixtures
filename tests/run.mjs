import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = mkdtempSync(path.join(tmpdir(), 'persib-highlights-tests-'))
const aliasDir = path.join(out, 'node_modules', '@')

function cleanup() {
  try {
    unlinkSync(aliasDir)
  } catch {
    // Junction may already be gone.
  }
  rmSync(out, { recursive: true, force: true })
}

try {
  execFileSync(
    process.execPath,
    [
      path.join(root, 'node_modules', 'typescript', 'bin', 'tsc'),
      '-p',
      path.join(root, 'tsconfig.tests.json'),
      '--outDir',
      out,
      '--pretty',
      'false',
    ],
    { cwd: root, stdio: 'inherit' },
  )

  cpSync(path.join(root, 'data'), path.join(out, 'data'), { recursive: true })

  // Player portrait tests inspect the real filenames, not a hard-coded list.
  const playerPortraits = path.join(root, 'public', 'players')
  if (existsSync(playerPortraits)) {
    mkdirSync(path.join(out, 'public'), { recursive: true })
    cpSync(playerPortraits, path.join(out, 'public', 'players'), { recursive: true })
  }

  mkdirSync(path.join(out, 'node_modules'), { recursive: true })
  mkdirSync(path.join(out, 'app'), { recursive: true })
  cpSync(path.join(root, 'app', 'globals.css'), path.join(out, 'app', 'globals.css'))
  symlinkSync(out, aliasDir, process.platform === 'win32' ? 'junction' : 'dir')

  // Compiled UI tests run from %TEMP%, where a parent directory can contain a
  // different React copy. Pin the renderer packages to this project so React
  // and React DOM always come from the same instance.
  for (const name of ['react', 'react-dom', 'lucide-react']) {
    symlinkSync(
      path.join(root, 'node_modules', name),
      path.join(out, 'node_modules', name),
      process.platform === 'win32' ? 'junction' : 'dir',
    )
  }

  execFileSync(process.execPath, ['--test', path.join(out, 'tests')], {
    cwd: out,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_PATH: path.join(root, 'node_modules'),
      SYNC_SIGNING_SECRET: 'test-only-signing-secret',
      SYNC_ADMIN_PASSWORD: randomBytes(24).toString('hex'),
      SYNC_ADMIN_SESSION_SECRET: randomBytes(32).toString('hex'),
      NODE_ENV: 'test',
    },
  })
} finally {
  cleanup()
}
