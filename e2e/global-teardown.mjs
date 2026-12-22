import fs from 'node:fs';
import path from 'node:path';

const STATE_FILE = path.join(process.cwd(), '.e2e-state.json');

function matarGrupo(pid) {
  if (!pid) return;
  try {
    process.kill(-pid, 'SIGTERM');
  } catch {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // ya terminó
    }
  }
}

function forzarGrupo(pid) {
  if (!pid) return;
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // ya terminó
    }
  }
}

export default async function globalTeardown() {
  if (!fs.existsSync(STATE_FILE)) return;
  let state = null;
  try {
    state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch {
    // ignorar
  }

  if (state) {
    matarGrupo(state.frontPid);
    matarGrupo(state.backPid);
    await new Promise((r) => setTimeout(r, 300));
    forzarGrupo(state.frontPid);
    forzarGrupo(state.backPid);

    if (state.backTempDir && fs.existsSync(state.backTempDir)) {
      fs.rmSync(state.backTempDir, { recursive: true, force: true });
    }
  }

  try {
    fs.unlinkSync(STATE_FILE);
  } catch {
    // ignorar
  }
}
