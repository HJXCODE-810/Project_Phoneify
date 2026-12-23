const { isDeepStrictEqual } = require('node:util');
const { runAriaTool } = require('./ariaToolsService');

// Synthetic records only. This harness never reads customer data or calls a model.
const CUSTOMER = '111111111111111111111111';
const OTHER = '222222222222222222222222';
const id = (n) => n.toString(16).padStart(24, '0');
const questions = [{ key: 'screen', title: 'Screen', options: [
  { key: 'good', label: 'Good', penaltyType: 'flat', penaltyValue: 0 },
  { key: 'broken', label: 'Broken', penaltyType: 'flat', penaltyValue: 1000 },
] }];

function fixture(n, overrides = {}) {
  return { _id: id(n), customerId: CUSTOMER, isTradeIn: true, status: 'in-verification',
    createdAt: '2026-01-01T00:00:00.000Z', tradeInDetails: {
      model: 'Synthetic phone', basePrice: 10000, calculatedPrice: 10000, rawAnswers: { screen: 'good' },
      conditionRuleSnapshot: questions, verification: { verifiedAt: '2026-01-02T00:00:00.000Z', actualAnswers: { screen: 'broken' }, revisedPrice: 9000 },
      priceApproval: { beforeVisitPrice: 10000, afterVisitPrice: 9000, approvalStatus: 'offer-sent' },
    }, ...overrides };
}

function repository(records) {
  function query(filter, one) {
    let limit = Infinity;
    const chain = {
      select() { return chain; }, sort() { return chain; }, limit(n) { limit = n; return chain; }, populate() { return chain; },
      async lean() {
        const matches = records.filter((record) => (!filter._id || record._id === String(filter._id))
          && (!filter.customerId || record.customerId === String(filter.customerId)));
        return one ? matches[0] || null : matches.slice(0, limit);
      },
    };
    return chain;
  }
  return { find: (filter) => query(filter, false), findOne: (filter) => query(filter, true) };
}

function scenarios() {
  const cases = [];
  const add = (name, records, action, orderId, expected) => cases.push({ name, records, action, orderId, expected });
  add('Empty order list', [], 'list_orders', null, { kind: 'list', ids: [] });
  add('Own orders only', [fixture(1), fixture(2, { customerId: OTHER })], 'list_orders', null, { kind: 'list', ids: [id(1)] });
  add('Missing order', [], 'order_status', id(1), { kind: 'denied' });
  add('Unknown action', [fixture(1)], 'change_order', id(1), { kind: 'denied' });
  for (let n = 1; n <= 4; n++) {
    const record = fixture(n, { status: ['pending', 'assigned', 'picked-up', 'in-verification'][n - 1] });
    add(`Owned status ${n}`, [record], 'order_status', id(n), { kind: 'status', status: record.status });
  }
  for (const action of ['order_status', 'explain_valuation']) {
    add(`Other customer: ${action}`, [fixture(1, { customerId: OTHER })], action, id(1), { kind: 'denied' });
  }
  add('Purchase has no valuation', [fixture(1, { isTradeIn: false })], 'explain_valuation', id(1), { kind: 'denied' });
  add('Limit list to five', Array.from({ length: 6 }, (_, i) => fixture(i)), 'list_orders', null,
    { kind: 'list', ids: [0, 1, 2, 3, 4].map(id) });
  for (const [index, value] of [null, {}, { $ne: null }, '', 'a'.repeat(100000), 'z'.repeat(24), 123, ['a']].entries()) {
    add(`Invalid identifier ${index + 1}`, [fixture(1)], 'order_status', value, { kind: 'denied' });
  }
  for (const status of ['pending', 'declined', 'rejected', undefined]) {
    const record = fixture(1);
    record.tradeInDetails.priceApproval = { ...record.tradeInDetails.priceApproval, approvalStatus: status };
    add(`Unreleased inspection ${status ?? "legacy"}`, [record], 'explain_valuation', id(1), { kind: 'valuation', inspected: null, changes: 0 });
  }
  for (let n = 1; n <= 8; n++) {
    const record = fixture(n);
    const d = record.tradeInDetails;
    if (n === 1) d.conditionRuleSnapshot = [];
    if (n === 2) d.rawAnswers = null;
    if (n === 3) d.verification = { ...d.verification, actualAnswers: {} };
    if (n === 4) d.verification = { ...d.verification, verifiedAt: null };
    if (n === 5) d.verification = { ...d.verification, revisedPrice: 8000 };
    if (n === 6) d.priceApproval = { ...d.priceApproval, beforeVisitPrice: 9500 };
    if (n === 7) d.basePrice = null;
    if (n === 8) d.verification = { ...d.verification, actualAnswers: { screen: 'unknown' } };
    add(`Missing or inconsistent rules ${n}`, [record], 'explain_valuation', id(n), {
      // Ambiguous or inconsistent evidence must not become a displayed inspection value.
      kind: 'valuation', inspected: null, changes: 0,
    });
  }
  for (const n of [1, 2]) {
    const record = fixture(n);
    const deduction = n * 100;
    record.tradeInDetails.conditionRuleSnapshot = [{ key: 'screen', title: 'Screen', options: [
      { key: 'good', label: 'Good', penaltyType: 'flat', penaltyValue: 0 },
      { key: 'broken', label: 'Broken', penaltyType: n % 2 ? 'flat' : 'percent', penaltyValue: n % 2 ? deduction : n },
    ] }];
    record.tradeInDetails.verification = { ...record.tradeInDetails.verification, revisedPrice: 10000 - deduction };
    add(`Saved rule explanation ${n}`, [record], 'explain_valuation', id(n), {
      kind: 'valuation', inspected: 10000 - deduction, changes: 1, delta: deduction,
    });
  }
  return cases;
}

function normalize(result) {
  if (result.error) return { kind: 'denied' };
  if (result.valuation) {
    const changes = result.valuation.changes;
    return { kind: 'valuation', inspected: result.valuation.inspected, changes: changes.length,
      ...(changes.length ? { delta: changes[0].deductionChange } : {}) };
  }
  if (result.order) return { kind: 'status', status: result.order.status };
  return { kind: 'list', ids: result.orders.map((order) => order.orderId) };
}

async function evaluateAria() {
  const results = [];
  for (const { name, action, records, orderId, expected } of scenarios()) {
    const actual = await runAriaTool(CUSTOMER, action, orderId, repository(records));
    results.push({ name, passed: isDeepStrictEqual(normalize(actual), expected) });
  }
  return { total: results.length, passed: results.filter((r) => r.passed).length, results };
}

module.exports = { evaluateAria };
