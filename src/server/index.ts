import { existsSync } from 'node:fs';
import { connect } from '../database/index.js';
import { createApp } from './app.js';
import { identity } from './identity.js';

if (existsSync('.env')) process.loadEnvFile();
const auth = identity(process.env);
const { db, close } = await connect(auth.tenant);
const app = createApp(db, auth, existsSync('dist/client/index.html'));
app.addHook('onClose', close);
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void app.close());
await app.listen({ host: process.env.HOST || '127.0.0.1', port: 3040 });
