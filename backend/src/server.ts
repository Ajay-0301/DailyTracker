import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { env } from './config/env.js';

async function bootstrap() {
  await connectDatabase();
  const app = createApp();
  app.listen(env.port, () => {
    console.log(`[Backend] DailyTracker API running at http://localhost:${env.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('[Backend] Startup failed:', err);
  process.exit(1);
});
