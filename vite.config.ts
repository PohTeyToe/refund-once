import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // first.html is the opening scene of the new page. index.html stays the old page until that one is whole.
  build: { rollupOptions: { input: ['index.html', 'first.html'] } },
});
