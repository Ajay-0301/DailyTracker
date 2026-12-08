import cors from 'cors';
import express from 'express';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { aiRouter } from './routes/ai.js';
import { authRouter } from './routes/auth.js';
import { goalsRouter } from './routes/goals.js';
import { notificationsRouter } from './routes/notifications.js';
import { squadsRouter } from './routes/squads.js';
import { streakRouter } from './routes/streak.js';
import { tasksRouter } from './routes/tasks.js';
import { trackerRouter } from './routes/tracker.js';
import { waterRouter } from './routes/water.js';

export function createApp() {
  const app = express();

  const allowedOrigins = env.corsOrigin
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: allowedOrigins.length > 0 ? allowedOrigins : true,
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/tracker', trackerRouter);
  app.use('/api/tasks', tasksRouter);
  app.use('/api/goals', goalsRouter);
  app.use('/api/water', waterRouter);
  app.use('/api/streak', streakRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/squads', squadsRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Route not found.' });
  });

  app.use(errorHandler);
  return app;
}
