import { buildApp } from './app';
import { readConfig } from './config';

const config = readConfig(process.env);
const app = await buildApp({ webOrigins: config.WEB_ORIGINS, logger: true });
await app.listen({ host: config.API_HOST, port: config.API_PORT });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}
