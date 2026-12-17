const SellDevice = require('../models/SellDevice');
const SellQuestion = require('../models/SellQuestion');
const { ensureSellSeedData } = require('./sellSeedService');
const { isObjectId } = require('../utils/objectId');

const MIN_PAYOUT = 500;
const answerRules = require('../../../shared/tradeInQuestionRules.json');

function validateSellAnswers(answers, questions = []) {
  const issues = [];
  for (const question of questions) {
    const raw = isPlainObject(answers) ? answers[question.key] : undefined;
    const values = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
    const allowed = new Set((question.options || []).map((option) => option.key));
    const rules = question.validationRules || answerRules[question.key] || {};
    let message;
    if (!values.length) message = 'Choose an answer';
    else if (values.length > allowed.size || values.some((key) => typeof key !== 'string' || !allowed.has(key)) || new Set(values).size !== values.length) message = 'Choose valid options';
    else if (!question.multiSelect && values.length !== 1) message = 'Choose one answer';
    else if (values.length > 1 && (rules.exclusive || []).some((key) => values.includes(key))) message = 'No issues cannot be combined with defects';
    else if ((rules.groups || []).some((group) => group.filter((key) => values.includes(key)).length > 1)) message = 'Choose one condition for each item';
    else if ((rules.requiredGroups || []).some((group) => {
      const active = group.filter((key) => allowed.has(key));
      return active.length > 0 && active.filter((key) => values.includes(key)).length !== 1;
    })) message = 'Confirm whether each accessory is present or missing';
    if (message) issues.push({ questionKey: question.key, message: `${question.title || question.key}: ${message}` });
  }
  return issues;
}

function requireCompleteSellAnswers(answers, questions) {
  if (!questions.length) {
    const error = new Error('Condition questions are unavailable. Please try again later.');
    error.statusCode = 503;
    throw error;
  }
  const issues = validateSellAnswers(answers, questions);
  if (issues.length) {
    const error = new Error(issues[0].message);
    error.statusCode = 400;
    error.issues = issues;
    throw error;
  }
}

function normalizeAnswer(rawValue, { multiSelect }) {
  if (!rawValue && rawValue !== 0) {
    return [];
  }

  if (multiSelect) {
    if (Array.isArray(rawValue)) {
      return rawValue.filter(Boolean);
    }
    return [rawValue].filter(Boolean);
  }

  return [Array.isArray(rawValue) ? rawValue[0] : rawValue].filter(Boolean);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeSellAnswers(rawAnswers, questions = []) {
  if (!isPlainObject(rawAnswers)) return {};

  const answers = {};
  for (const question of questions) {
    const allowedKeys = new Set((question.options || []).map((option) => String(option.key)));
    const selected = Array.from(new Set(normalizeAnswer(rawAnswers[question.key], question)
      .filter((key) => typeof key === 'string' && allowedKeys.has(key))));

    if (question.multiSelect) {
      if (selected.length) answers[question.key] = selected;
    } else if (selected.length) {
      answers[question.key] = selected[0];
    }
  }
  return answers;
}

function snapshotSellQuestions(questions = []) {
  return questions.map((question) => {
    const plain = typeof question?.toObject === 'function' ? question.toObject() : question;
    return {
      key: String(plain.key || ''),
      title: String(plain.title || ''),
      description: String(plain.description || ''),
      multiSelect: plain.multiSelect === true,
      validationRules: JSON.parse(JSON.stringify(plain.validationRules || answerRules[plain.key] || {})),
      options: (plain.options || []).map((option) => ({
        key: String(option.key || ''),
        label: String(option.label || ''),
        description: String(option.description || ''),
        penaltyType: option.penaltyType === 'percent' ? 'percent' : 'flat',
        penaltyValue: Number.isFinite(Number(option.penaltyValue)) ? Number(option.penaltyValue) : 0,
      })),
    };
  }).filter((question) => question.key && question.options.length);
}

function computeDeduction(basePrice, option) {
  const penaltyValue = Number(option?.penaltyValue);
  if (!option || !Number.isFinite(penaltyValue) || penaltyValue <= 0) {
    return 0;
  }

  if (option.penaltyType === 'percent') {
    return Math.round(basePrice * (penaltyValue / 100));
  }

  return Math.round(penaltyValue);
}

function calculateSellQuoteFromRules({ basePrice, answers = {}, questions = [] }) {
  const safeBasePrice = Math.max(Number(basePrice || 0), 0);
  const safeQuestions = snapshotSellQuestions(questions);
  const safeAnswers = sanitizeSellAnswers(answers, safeQuestions);
  const breakdown = [];

  for (const question of safeQuestions) {
    const selectedKeys = normalizeAnswer(safeAnswers[question.key], question);
    for (const optionKey of selectedKeys) {
      const option = question.options.find((entry) => entry.key === optionKey);
      if (!option) continue;

      const deduction = computeDeduction(safeBasePrice, option);
      if (deduction <= 0) continue;
      breakdown.push({
        questionKey: question.key,
        optionKey,
        questionTitle: question.title,
        label: option.label,
        deduction,
        penaltyType: option.penaltyType,
        penaltyValue: option.penaltyValue,
      });
    }
  }

  const totalDeduction = breakdown.reduce((acc, item) => acc + item.deduction, 0);
  const finalPrice = Math.max(Math.round(safeBasePrice - totalDeduction), MIN_PAYOUT);
  return {
    basePrice: safeBasePrice,
    finalPrice,
    totalDeduction,
    breakdown,
    answers: safeAnswers,
    ruleSnapshot: safeQuestions,
  };
}

function sellAnswersMatch(leftAnswers, rightAnswers, questions = []) {
  const left = sanitizeSellAnswers(leftAnswers, questions);
  const right = sanitizeSellAnswers(rightAnswers, questions);
  return questions.every((question) => {
    const leftValue = left[question.key];
    const rightValue = right[question.key];
    const leftValues = Array.isArray(leftValue) ? [...leftValue].sort() : leftValue ? [leftValue] : [];
    const rightValues = Array.isArray(rightValue) ? [...rightValue].sort() : rightValue ? [rightValue] : [];
    return leftValues.length === rightValues.length
      && leftValues.every((value, index) => value === rightValues[index]);
  });
}

function calculateConditionAdjustedQuote({ basePrice, originalPrice, declaredAnswers, actualAnswers, questions = [] }) {
  const declaredQuote = calculateSellQuoteFromRules({ basePrice, answers: declaredAnswers, questions });
  const actualQuote = calculateSellQuoteFromRules({ basePrice, answers: actualAnswers, questions });
  const original = Math.max(Number(originalPrice || 0), 0);
  const adjustment = actualQuote.finalPrice - declaredQuote.finalPrice;

  return {
    conditionMatches: sellAnswersMatch(declaredQuote.answers, actualQuote.answers, questions),
    declaredQuote,
    actualQuote,
    adjustment,
    finalPrice: Math.max(Math.round(original + adjustment), MIN_PAYOUT),
  };
}

async function fetchQuestions() {
  await ensureSellSeedData();
  return SellQuestion.find({ isActive: true }).sort({ sortOrder: 1, createdAt: 1 });
}

async function calculateSellQuote({ deviceId, variantId, answers = {} }) {
  if (!isObjectId(deviceId) || !isObjectId(variantId)) {
    const error = new Error('Invalid device or storage option');
    error.statusCode = 400;
    throw error;
  }
  await ensureSellSeedData();

  const device = await SellDevice.findOne({ _id: deviceId, isActive: true });
  if (!device) {
    const error = new Error('Selected device not found');
    error.statusCode = 404;
    throw error;
  }

  const variant = device.variants.id(variantId) || device.variants.find((v) => v._id?.toString() === variantId?.toString());
  if (!variant || !variant.isActive) {
    const error = new Error('Selected storage option is not available');
    error.statusCode = 404;
    throw error;
  }

  const questions = await fetchQuestions();
  requireCompleteSellAnswers(answers, questions);
  const basePrice = Math.max(Number(variant.approxPrice || 0), 0);
  const calculation = calculateSellQuoteFromRules({ basePrice, answers, questions });

  return {
    device,
    variant,
    ...calculation,
    questions,
  };
}

module.exports = {
  validateSellAnswers,
  requireCompleteSellAnswers,
  calculateConditionAdjustedQuote,
  calculateSellQuote,
  calculateSellQuoteFromRules,
  fetchQuestions,
  sanitizeSellAnswers,
  sellAnswersMatch,
  snapshotSellQuestions,
};
