import { readFile, writeFile } from 'node:fs/promises';

const config = JSON.parse(await readFile(new URL('./wrangler.jsonc', import.meta.url), 'utf8'));
delete config.routes;
config.assets.directory = './public';
config.vars = { DEVELOPMENT: '1' };
await writeFile(new URL('./wrangler.local.json', import.meta.url), JSON.stringify(config));
