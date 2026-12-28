import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { pageData } from './src/page-data.ts';

const json = (f: string) => JSON.parse(readFileSync(new URL(`data/${f}`, import.meta.url), 'utf8'));

export default defineConfig({
  plugins: [
    {
      name: 'page-data',
      resolveId: (id) => (id === 'virtual:page-data' ? `\0${id}` : null),
      load: (id) =>
        id === '\0virtual:page-data' ? `export default ${JSON.stringify(pageData(json('frameworks/results.json'), json('frameworks/cases.json'), json('replayed-runs.json')))}` : null,
    },
  ],
});
