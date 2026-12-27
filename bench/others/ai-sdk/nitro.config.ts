import { defineConfig } from 'nitro';

export default defineConfig({
  serverDir: './server',
  modules: ['workflow/nitro'],
  plugins: ['./plugins/start-world.ts'],
});
