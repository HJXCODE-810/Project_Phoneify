const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  calculateConditionAdjustedQuote,
  calculateSellQuoteFromRules,
  sanitizeSellAnswers,
  snapshotSellQuestions,
  validateSellAnswers,
  requireCompleteSellAnswers,
} = require('../src/services/sellPricingService');

const questions = [
  {
    key: 'screen',
    title: 'Screen condition',
    multiSelect: false,
    options: [
      { key: 'original', label: 'Original screen', penaltyType: 'flat', penaltyValue: 0 },
      { key: 'touch', label: 'Touch fault', penaltyType: 'percent', penaltyValue: 22 },
      { key: 'cracked', label: 'Glass cracked', penaltyType: 'flat', penaltyValue: 2500 },
    ],
  },
  {
    key: 'accessories',
    title: 'Accessories',
    multiSelect: true,
    options: [
      { key: 'box', label: 'Box missing', penaltyType: 'flat', penaltyValue: 200 },
      { key: 'charger', label: 'Charger missing', penaltyType: 'flat', penaltyValue: 350 },
    ],
  },
];

test('sell answers are limited to saved option keys and snapshots preserve admin rules', () => {
  const answers = sanitizeSellAnswers({
    screen: ['touch', 'cracked'],
    accessories: ['box', 'box', 'invalid'],
    injected: 'anything',
  }, questions);
  assert.deepEqual(answers, { screen: 'touch', accessories: ['box'] });

  const snapshot = snapshotSellQuestions(questions);
  assert.equal(snapshot[0].key, questions[0].key);
  assert.equal(snapshot[0].options[1].penaltyValue, questions[0].options[1].penaltyValue);
  snapshot[0].options[1].penaltyValue = 99;
  assert.equal(questions[0].options[1].penaltyValue, 22);
});

test('flat and percentage rules calculate from the same base price', () => {
  const quote = calculateSellQuoteFromRules({
    basePrice: 10000,
    answers: { screen: 'touch', accessories: ['box', 'charger'] },
    questions,
  });

  assert.equal(quote.totalDeduction, 2750);
  assert.equal(quote.finalPrice, 7250);
  assert.deepEqual(quote.breakdown.map((item) => item.deduction), [2200, 200, 350]);
});

test('inspection quote applies only the change from the member quote, avoiding duplicate deductions', () => {
  const result = calculateConditionAdjustedQuote({
    basePrice: 10000,
    originalPrice: 7300,
    declaredAnswers: { screen: 'cracked', accessories: ['box'] },
    actualAnswers: { screen: 'touch', accessories: ['box'] },
    questions,
  });

  assert.equal(result.declaredQuote.finalPrice, 7300);
  assert.equal(result.actualQuote.finalPrice, 7600);
  assert.equal(result.adjustment, 300);
  assert.equal(result.finalPrice, 7600);
  assert.equal(result.conditionMatches, false);
});

const requiredQuestions = [
  { key: 'connectivity', title: 'Calls', multiSelect: false, options: [{ key: 'all-good' }, { key: 'call-issues' }] },
  { key: 'screen-condition', title: 'Screen', multiSelect: true, options: [{ key: 'mint-screen' }, { key: 'touch-issues' }, { key: 'glass-broken' }] },
  { key: 'accessories', title: 'Accessories', multiSelect: true, options: [{ key: 'has-box' }, { key: 'missing-box' }, { key: 'has-charger' }, { key: 'missing-charger' }] },
];
const completeAnswers = { connectivity: 'all-good', 'screen-condition': ['mint-screen'], accessories: ['has-box', 'missing-charger'] };

test('quotes require explicit answers including each accessory and reject contradictory conditions', () => {
  assert.equal(validateSellAnswers({}, requiredQuestions).length, 3);
  assert.throws(() => requireCompleteSellAnswers({}, requiredQuestions), (error) => error.statusCode === 400 && error.issues.length === 3);
  assert.throws(() => requireCompleteSellAnswers({}, []), (error) => error.statusCode === 503);
  assert.deepEqual(validateSellAnswers(completeAnswers, requiredQuestions), []);
  for (const change of [
    { connectivity: ['all-good', 'call-issues'] },
    { 'screen-condition': ['mint-screen', 'touch-issues'] },
    { 'screen-condition': ['touch-issues', 'unknown'] },
    { accessories: ['has-box'] },
    { accessories: ['has-box', 'missing-box', 'has-charger'] },
    { accessories: ['has-box', 'has-box', 'has-charger'] },
    { connectivity: '-'.repeat(100000) },
    { connectivity: { $ne: null } },
  ]) assert.ok(validateSellAnswers({ ...completeAnswers, ...change }, requiredQuestions).length > 0);
  assert.deepEqual(validateSellAnswers({ ...completeAnswers, 'screen-condition': ['touch-issues', 'glass-broken'] }, requiredQuestions), []);
});

test('saved validation rules remain attached to the inspection questionnaire', () => {
  const snapshot = snapshotSellQuestions(requiredQuestions);
  assert.deepEqual(snapshot[1].validationRules.exclusive, ['mint-screen']);
  assert.equal(validateSellAnswers({ ...completeAnswers, 'screen-condition': ['mint-screen', 'touch-issues'] }, snapshot).length, 1);
});
