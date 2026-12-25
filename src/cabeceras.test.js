import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const cabeceras = Object.fromEntries(
  JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0].headers.map(({ key, value }) => [key, value])
);
const csp = Object.fromEntries(
  cabeceras['Content-Security-Policy'].split(';').map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v])
);

describe('cabeceras de seguridad (vercel.json)', () => {
  it('sólo corre código propio', () => {
    expect(csp['script-src']).toEqual(["'self'"]);
    expect(csp['object-src']).toEqual(["'none'"]);
    expect(csp['frame-ancestors']).toEqual(["'none'"]);
  });

  it('deja hablar con la API y mostrar sus fotos', () => {
    const api = readFileSync('.env.example', 'utf8').match(/VITE_API_URL=(\S+)/)[1];
    expect(csp['connect-src']).toContain(api);
    expect(csp['img-src']).toContain(api);
  });

  it('no rompe el escáner ni el dictado', () => {
    expect(cabeceras['Permissions-Policy']).toContain('camera=(self)');
    expect(cabeceras['Permissions-Policy']).toContain('microphone=(self)');
  });

  it('index.html no tiene código escrito adentro: la política lo bloquearía', () => {
    const scripts = readFileSync('index.html', 'utf8').match(/<script\b[^>]*>[\s\S]*?<\/script>/g);
    expect(scripts.length).toBeGreaterThan(0);
    for (const s of scripts) expect(s).toMatch(/^<script\b[^>]*\bsrc="[^"]+"[^>]*><\/script>$/);
  });
});
