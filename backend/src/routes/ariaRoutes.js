const express = require('express');
const { authenticate, authorize } = require('../middlewares/authMiddleware');
const { writeLimiter, queryLimiter, workerLimiter } = require('../middlewares/rateLimits');
const { activate, release, charge, getConfig, createVoiceSession, verifyToolToken, hasActiveToolSession } = require('../services/ariaSessionService');
const { runAriaTool, validateAction } = require('../services/ariaToolsService');
const { waitForAriaWorker } = require('../services/ariaWorkerReadiness');

const router = express.Router();

router.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

function worker(req, res, next) {
  const config = getConfig();
  const header = req.headers.authorization;

  try {
    if (!config || typeof header !== 'string' || !header.startsWith('Bearer ')) throw new Error('Unauthorized');
    req.claims = verifyToolToken(header.slice(7), config.toolSecret);
  } catch {
    return res.status(401).json({ message: 'Unauthorized' });
  }
  return next();
}

router.post('/usage', workerLimiter, worker, async (req, res) => {
  const { room } = req.claims;
  const id = room.slice(5);
  const { kind, units } = req.body || {};
  if (kind === 'finish') {
    await release(id);
    return res.sendStatus(204);
  }
  const allowed = kind === 'start' ? await activate(id) : await charge(id, kind, units);
  return res.sendStatus(allowed ? 204 : 429);
});

router.post('/tools', workerLimiter, worker, async (req, res, next) => {
  try {
    if (!await hasActiveToolSession(req.claims)) return res.status(401).json({ message: 'Unauthorized' });
    return next();
  } catch {
    return res.status(503).json({ message: 'Order information is unavailable' });
  }
}, query);
router.use(authenticate, authorize('customer'));
router.post('/query', queryLimiter, query);

router.post('/session', writeLimiter, async (req, res) => {
  const config = getConfig();
  if (!config) return res.status(503).json({ message: 'Voice is unavailable. Use the text options below.' });
  try {
    const ready = await waitForAriaWorker();
    if (res.destroyed) return;
    if (!ready) return res.status(503).json({ message: 'ARIA is still waking up. Try again or use the text options.' });
    const session = await createVoiceSession(req.user.id, config);
    if (!session) return res.status(429).json({ message: 'Voice limit reached or another call is active. Try again later.' });
    return res.json(session);
  } catch {
    return res.status(503).json({ message: 'Voice could not start. Use the text options below.' });
  }
});

async function query(req, res) {
  const { action, orderId } = req.body || {};
  if (!validateAction(action, orderId)) return res.status(400).json({ message: 'Invalid request' });
  try {
    const result = await runAriaTool(req.claims?.sub ?? req.user.id, action, orderId);
    return res.status(result.error ? 404 : 200).json(result);
  } catch {
    return res.status(503).json({ message: 'Order information is unavailable' });
  }
}

module.exports = router;
