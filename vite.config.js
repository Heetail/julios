import { defineConfig } from 'vite';

export default defineConfig({
  // Relativa sökvägar gör att Electron kan läsa bygget via file://.
  base: './'
});
