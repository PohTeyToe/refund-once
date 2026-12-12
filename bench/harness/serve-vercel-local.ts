// Serves the VercelDeployer output locally, to check the deploy build before it ships.
// It imports the function's web handlers (GET, POST, ...) and feeds them Node requests.
//   npx mastra build --dir src/vercel && tsx harness/serve-vercel-local.ts 7140
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const port = Number(process.argv[2] ?? 7140);
const fn = await import(pathToFileURL(resolve('.vercel/output/functions/index.func/index.mjs')).href);

createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const handler = fn[req.method ?? 'GET'];
  const request = new Request(`http://localhost:${port}${req.url}`, {
    method: req.method,
    headers: req.headers as Record<string, string>,
    body: ['GET', 'HEAD'].includes(req.method ?? 'GET') ? undefined : Buffer.concat(chunks),
  });
  const response: Response = await handler(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  if (response.body) for await (const c of response.body as any) res.write(c);
  res.end();
}).listen(port, () => console.log(`vercel function on ${port}`));
