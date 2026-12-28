// https://workflow-sdk.dev/worlds/postgres, step 5: the Postgres World needs starting with the server.
import { definePlugin } from 'nitro';

export default definePlugin(async () => {
  const { getWorld } = await import('workflow/runtime');
  await (await getWorld()).start?.();
});
