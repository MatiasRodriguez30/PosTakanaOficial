import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const FRONT_DIR = process.cwd();
const BACK_ORIGEN =
  process.env.E2E_BACK_DIR ||
  (fs.existsSync(path.resolve(FRONT_DIR, '..', 'back', 'lugares.py'))
    ? path.resolve(FRONT_DIR, '..', 'back')
    : '/srv/datos/takana-dev/claude/back');
const PYTHON_VENV = fs.existsSync(path.join(BACK_ORIGEN, '.venv', 'bin', 'python'))
  ? path.join(BACK_ORIGEN, '.venv', 'bin', 'python')
  : '/srv/datos/takana-dev/claude/back/.venv/bin/python';
const STATE_FILE = path.join(FRONT_DIR, '.e2e-state.json');
const API_URL = 'http://127.0.0.1:18071';
const FRONT_URL = 'http://127.0.0.1:3179';

const EXCLUIDOS = new Set([
  '.git',
  '.venv',
  '__pycache__',
  '.pytest_cache',
  'tests',
  'takana_mascota.db',
  '.env',
]);

function copiarBackendSoloLectura(origen, destino) {
  fs.mkdirSync(destino, { recursive: true });
  for (const entrada of fs.readdirSync(origen, { withFileTypes: true })) {
    if (EXCLUIDOS.has(entrada.name) || entrada.name.endsWith('.db')) continue;
    const src = path.join(origen, entrada.name);
    const dst = path.join(destino, entrada.name);
    if (entrada.isDirectory()) {
      copiarBackendSoloLectura(src, dst);
    } else if (entrada.isFile()) {
      fs.copyFileSync(src, dst);
    }
  }
}

async function esperarHttp(url, timeoutMs = 25_000) {
  const limite = Date.now() + timeoutMs;
  let ultimoError = null;
  while (Date.now() < limite) {
    try {
      const resp = await fetch(url);
      if (resp.ok) return;
      ultimoError = new Error(`HTTP ${resp.status}`);
    } catch (e) {
      ultimoError = e;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`No respondió ${url} en ${timeoutMs} ms (${ultimoError?.message || 'sin respuesta'})`);
}

export default async function globalSetup() {
  // Si quedó una corrida previa abortada, limpiar primero
  if (fs.existsSync(STATE_FILE)) {
    const { default: teardownPrev } = await import('./global-teardown.mjs');
    await teardownPrev();
  }

  // 1. Copiar backend (sin tocar /srv/datos/takana-dev/claude/back) a un directorio temporal
  const backTempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'takana-e2e-back-'));
  copiarBackendSoloLectura(BACK_ORIGEN, backTempDir);
  fs.mkdirSync(path.join(backTempDir, 'static', 'uploads'), { recursive: true });

  const dbPath = path.join(backTempDir, 'e2e.db');
  const backEnv = {
    ...process.env,
    DATABASE_URL: `sqlite:///${dbPath}`,
    SECRET_KEY: 'clave_e2e_takana_2026',
    GEMINI_API_KEY: '',
    MODELO_DIR: path.join(backTempDir, 'sin_modelo'),
    ALLOWED_ORIGINS: '*',
  };

  // 2. Sembrar la base aislada
  const seedScript = path.join(FRONT_DIR, 'e2e', 'seed_back.py');
  execFileSync(PYTHON_VENV, [seedScript], {
    cwd: backTempDir,
    env: backEnv,
    stdio: 'pipe',
  });

  // 3. Levantar API aislada en 127.0.0.1:18071
  const backProc = spawn(
    PYTHON_VENV,
    ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', '18071'],
    {
      cwd: backTempDir,
      env: backEnv,
      stdio: 'ignore',
      detached: true,
    }
  );
  backProc.unref();

  // 4. Compilar producción con VITE_API_URL apuntando a 127.0.0.1:18071 y servir con vite preview
  const viteBin = path.join(FRONT_DIR, 'node_modules', '.bin', 'vite');
  execFileSync(viteBin, ['build'], {
    cwd: FRONT_DIR,
    env: { ...process.env, VITE_API_URL: API_URL },
    stdio: 'pipe',
  });

  const frontProc = spawn(
    viteBin,
    ['preview', '--host', '127.0.0.1', '--port', '3179', '--strictPort'],
    {
      cwd: FRONT_DIR,
      env: { ...process.env, VITE_API_URL: API_URL },
      stdio: 'ignore',
      detached: true,
    }
  );
  frontProc.unref();

  fs.writeFileSync(
    STATE_FILE,
    JSON.stringify({ backPid: backProc.pid, frontPid: frontProc.pid, backTempDir }),
    'utf8'
  );

  try {
    await Promise.all([
      esperarHttp(`${API_URL}/api/productos`),
      esperarHttp(FRONT_URL),
    ]);
  } catch (err) {
    // Si algo falla al arrancar, limpiar procesos y carpeta temporal
    const { default: teardown } = await import('./global-teardown.mjs');
    await teardown();
    throw err;
  }
}
