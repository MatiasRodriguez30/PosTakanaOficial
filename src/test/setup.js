import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// Limpieza del DOM y localStorage después de cada test para evitar fugas de estado.
afterEach(() => {
  cleanup();
  localStorage.clear();
});
