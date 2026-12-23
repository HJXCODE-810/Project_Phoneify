const assert = require('node:assert/strict');
const { test } = require('node:test');
const mongoose = require('mongoose');
const { explainValuation } = require('../src/services/ariaValuationService');
const { isObjectId, validateAction, runAriaTool } = require('../src/services/ariaToolsService');
const { LIMITS, getConfig, reserveUsage, signToolToken, verifyToolToken, hasActiveToolSession } = require('../src/services/ariaSessionService');
const { evaluateAria } = require('../src/services/ariaEvaluationService');

const customer = '0123456789abcdef01234567';
const other = 'abcdef0123456789abcdef01';
const orderId = '1234567890abcdef12345678';
const room = 'aria-01234567-89ab-4cde-8fab-0123456789ab';
const questions = [{ key: 'screen', title: 'Screen', options: [
  { key: 'good', label: 'Good', penaltyType: 'flat', penaltyValue: 0 },
  { key: 'cracked', label: 'Cracked', penaltyType: 'percent', penaltyValue: 20 },
] }];
const details = {
  basePrice: 10000, calculatedPrice: 10000, rawAnswers: { screen: 'good' }, conditionRuleSnapshot: questions,
  verification: { verifiedAt: new Date(), actualAnswers: { screen: 'cracked' }, revisedPrice: 8000 },
  priceApproval: { beforeVisitPrice: 10000, afterVisitPrice: 7800, approvalStatus: 'offer-sent' },
  negotiation: { finalAgreedAmount: 7700 },
};

test('valuation reconstructs saved rules and separates inspection from the admin offer', () => {
  const result = explainValuation(details);
  assert.equal(result.initial, 10000);
  assert.equal(result.inspected, 8000);
  assert.equal(result.offered, 7800);
  assert.equal(result.agreed, null);
  assert.equal(explainValuation({ ...details, priceApproval: { ...details.priceApproval, approvalStatus: 'approved', finalApprovedPrice: 7700 } }).agreed, 7700);
  assert.deepEqual(result.changes, [{ question: 'Screen', before: ['Good'], after: ['Cracked'], deductionChange: 2000 }]);
});

test('unreleased, incomplete and inconsistent inspections are never invented or disclosed', () => {
  const pending = explainValuation({ ...details, priceApproval: { ...details.priceApproval, approvalStatus: 'pending' } });
  assert.equal(pending.inspected, null);
  assert.equal(pending.offered, null);
  assert.deepEqual(pending.changes, []);
  const legacy = explainValuation({ ...details, conditionRuleSnapshot: [] });
  assert.deepEqual(legacy.changes, []);
  const mismatch = explainValuation({ ...details, verification: { ...details.verification, revisedPrice: 7900 } });
  assert.match(mismatch.explanation, /differ/);
  assert.deepEqual(mismatch.changes, []);
});

test('older approved orders recover inspection from verified saved rules after the price was overwritten', () => {
  const legacy = explainValuation({
    ...details,
    verification: { ...details.verification, revisedPrice: 7700 },
    priceApproval: { ...details.priceApproval, approvalStatus: 'approved', finalApprovedPrice: 7700 },
  });
  assert.equal(legacy.inspected, 8000);
  assert.equal(legacy.agreed, 7700);
  assert.deepEqual(legacy.changes, [{ question: 'Screen', before: ['Good'], after: ['Cracked'], deductionChange: 2000 }]);
  assert.match(legacy.explanation, /reconstructed/);

  const incomplete = explainValuation({
    ...details,
    conditionRuleSnapshot: [],
    verification: { ...details.verification, revisedPrice: 7700 },
    priceApproval: { ...details.priceApproval, approvalStatus: 'approved', finalApprovedPrice: 7700 },
  });
  assert.equal(incomplete.inspected, null);
  assert.deepEqual(incomplete.changes, []);

  const inconsistent = explainValuation({
    ...details,
    priceApproval: { ...details.priceApproval, beforeVisitPrice: 9500, approvalStatus: 'approved', finalApprovedPrice: 7700 },
    verification: { ...details.verification, revisedPrice: 7700 },
  });
  assert.equal(inconsistent.inspected, null);
  assert.deepEqual(inconsistent.changes, []);
});

test('tool requests accept only known actions and bounded hexadecimal IDs', () => {
  assert.equal(isObjectId(customer), true);
  for (const value of [null, {}, { $ne: null }, 'a'.repeat(100000), 'g'.repeat(24)]) assert.equal(isObjectId(value), false);
  assert.equal(validateAction('list_orders', null), true);
  assert.equal(validateAction('list_orders', orderId), false);
  assert.equal(validateAction('order_status', orderId), true);
  assert.equal(validateAction('change_order', orderId), false);
});

test('lookup restricts ownership in the query and checks returned records', async () => {
  let filter;
  const query = { select() { return this; }, async lean() { return { _id: orderId, customerId: other, status: 'pending' }; } };
  const orders = { findOne(value) { filter = value; return query; } };
  assert.deepEqual(await runAriaTool(customer, 'order_status', orderId, orders), { error: 'Order not found' });
  assert.equal(String(filter._id), orderId);
  assert.equal(String(filter.customerId), customer);
  assert.ok(filter._id instanceof mongoose.Types.ObjectId);
  assert.ok(filter.customerId instanceof mongoose.Types.ObjectId);
  query.lean = async () => ({ _id: orderId, customerId: customer, status: 'pending', isTradeIn: true, tradeInDetails: { ...details, declaredImeiNumber: 'private' } });
  const result = await runAriaTool(customer, 'explain_valuation', orderId, orders);
  assert.equal(result.valuation.inspected, 8000);
  assert.equal(JSON.stringify(result).includes('private'), false);
});

test('voice is opt-in and tool tokens are scoped and expire', () => {
  const env = { ARIA_ENABLED: 'true', ARIA_FREE_TIER_CONFIRMED: 'true', LIVEKIT_URL: 'wss://example.test',
    LIVEKIT_API_KEY: 'key', LIVEKIT_API_SECRET: 'live-secret', GROQ_API_KEY: 'key', ARIA_TOOL_TOKEN_SECRET: 'a'.repeat(32) };
  assert.equal(getConfig({ ...env, ARIA_FREE_TIER_CONFIRMED: 'false' }), null);
  assert.equal(getConfig({ ...env, LIVEKIT_URL: 'ws://example.test' }), null);
  assert.equal(getConfig(env).httpUrl, 'https://example.test');
  const token = signToolToken(customer, room, Date.now() + 60000, env.ARIA_TOOL_TOKEN_SECRET);
  assert.equal(verifyToolToken(token, env.ARIA_TOOL_TOKEN_SECRET).sub, customer);
  assert.throws(() => verifyToolToken(token, 'b'.repeat(32)));
  const expired = signToolToken(customer, room, Date.now() - 1000, env.ARIA_TOOL_TOKEN_SECRET);
  assert.throws(() => verifyToolToken(expired, env.ARIA_TOOL_TOKEN_SECRET));
  assert.throws(() => verifyToolToken(signToolToken(customer, 'aria-room', Date.now() + 60000, env.ARIA_TOOL_TOKEN_SECRET), env.ARIA_TOOL_TOKEN_SECRET));
  assert.throws(() => verifyToolToken('a'.repeat(100000), env.ARIA_TOOL_TOKEN_SECRET));
  assert.throws(() => verifyToolToken(signToolToken(customer, room, Date.now() + 300000, env.ARIA_TOOL_TOKEN_SECRET), env.ARIA_TOOL_TOKEN_SECRET));
  const withoutExpiry = require('jsonwebtoken').sign({ room, scope: 'aria:read' }, env.ARIA_TOOL_TOKEN_SECRET, {
    algorithm: 'HS256', issuer: 'phoneify-aria', audience: 'phoneify-aria-tools', subject: customer,
  });
  assert.throws(() => verifyToolToken(withoutExpiry, env.ARIA_TOOL_TOKEN_SECRET));
});

test('worker tools require the active session and its original customer', async (t) => {
  let filter;
  t.mock.method(mongoose.connection, 'collection', () => ({
    async findOne(value) { filter = value; return { _id: 'global' }; },
  }));
  assert.equal(await hasActiveToolSession({ room, sub: customer }), true);
  assert.equal(filter.sessionId, room.slice(5));
  assert.equal(filter.customerId, customer);
  assert.equal(filter.started, true);
  assert.ok(filter.activeUntil.$gt instanceof Date);
  assert.equal(await hasActiveToolSession({ room: 'aria-room', sub: customer }), false);
});

test('usage charges write only fixed allowlisted fields', async (t) => {
  const updates = [];
  t.mock.method(mongoose.connection, 'collection', () => ({
    async updateOne(filter, update) { updates.push(update); return { matchedCount: 1 }; },
  }));
  const { charge } = require('../src/services/ariaSessionService');
  assert.equal(await charge('session', '__proto__', 1), false);
  assert.equal(updates.length, 0);
  assert.equal(await charge('session', 'stt', 1), true);
  assert.deepEqual(Object.keys(updates[0][0].$set), ['stt']);
});

test('voice reservations allow two minutes and share a daily limit', async (t) => {
  const updates = [];
  t.mock.method(mongoose.connection, 'collection', () => ({
    async updateOne(...args) { updates.push(args); },
  }));
  const now = new Date('2026-01-01T00:00:00Z');
  const reservation = await reserveUsage(customer, now);
  assert.deepEqual(LIMITS, { seconds: 120, daily: 10 });
  assert.equal(reservation.deadline - now.getTime(), 120000);
  assert.equal(updates[0][1][0].$set.activeUntil - now, 80000);
  assert.equal(updates[0][0]._id, 'global');
  assert.equal(updates[0][0].$or[1].count.$lt, 10);
  assert.deepEqual(Object.keys(updates[0][0].$or[1]), ['count']);
});

test('synthetic policy evaluation exercises the production tool policy', async () => {
  const report = await evaluateAria();
  assert.equal(report.total, 34);
  assert.deepEqual(report.results.filter((r) => !r.passed), []);
  assert.equal(report.passed, report.total);
});

test('customer and admin projections share the valuation without leaking unreleased inspection evidence', () => {
  const { presentOrder } = require('../src/services/orderPresentation');
  const pending = { isTradeIn: true, status: 'in-verification', tradeInDetails: {
    ...details, priceApproval: { ...details.priceApproval, approvalStatus: 'pending', afterVisitPrice: 8000, executiveNotes: 'internal inspection' },
    verification: { ...details.verification, actualConditionNotes: 'internal inspection' },
  } };
  const original = JSON.stringify(pending);
  const customer = presentOrder(pending);
  assert.equal(customer.valuation.inspected, null);
  assert.equal(customer.tradeInDetails.verification, undefined);
  assert.equal(customer.tradeInDetails.priceApproval.afterVisitPrice, undefined);
  assert.equal(JSON.stringify(customer).includes('internal inspection'), false);
  assert.equal(presentOrder(pending, { admin: true }).valuation.inspected, 8000);
  assert.equal(JSON.stringify(pending), original);
  const released = { ...pending, status: 'awaiting-customer-approval', tradeInDetails: {
    ...details, negotiation: { isActive: true, history: [{ offeredBy: 'admin', amount: 7800, response: 'pending' }] },
  } };
  assert.equal(presentOrder(released).valuation.currentOffer, 7800);
  assert.equal(presentOrder(released).valuation.inspected, 8000);
  assert.equal(presentOrder({ ...released, status: 'cancelled' }).valuation.currentOffer, null);
  const legacyCompleted = { ...pending, status: 'completed', tradeInDetails: {
    ...pending.tradeInDetails, priceApproval: { beforeVisitPrice: 10000, finalApprovedPrice: 7700 },
  } };
  assert.equal(presentOrder(legacyCompleted).valuation.approved, 7700);
  assert.equal(presentOrder(legacyCompleted).valuation.inspected, null);
  assert.equal(presentOrder(legacyCompleted).tradeInDetails.priceApproval.finalApprovedPrice, 7700);
});
