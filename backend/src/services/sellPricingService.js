const SellDevice = require('../models/SellDevice');
const SellQuestion = require('../models/SellQuestion');
const { ensureSellSeedData } = require('./sellSeedService');

const MIN_PAYOUT = 500;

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

  return [rawValue].filter(Boolean);
}

function computeDeduction(basePrice, option) {
  if (!option || !option.penaltyValue) {
    return 0;
  }

  if (option.penaltyType === 'percent') {
    return Math.round(basePrice * (option.penaltyValue / 100));
  }

  return Math.round(option.penaltyValue);
}

async function fetchQuestions() {
  await ensureSellSeedData();
  return SellQuestion.find({ isActive: true }).sort({ sortOrder: 1, createdAt: 1 });
}

async function calculateSellQuote({ deviceId, variantId, answers = {} }) {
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
  const basePrice = Math.max(Number(variant.approxPrice || 0), 0);
  const breakdown = [];

  for (const question of questions) {
    const raw = answers[question.key];
    const selectedKeys = normalizeAnswer(raw, question);

    selectedKeys.forEach((optionKey) => {
      const option = question.options.find((opt) => opt.key === optionKey);
      if (!option) {
        return;
      }

      const deduction = computeDeduction(basePrice, option);
      if (deduction <= 0) {
        return;
      }

      breakdown.push({
        questionKey: question.key,
        optionKey,
        questionTitle: question.title,
        label: option.label,
        deduction,
        penaltyType: option.penaltyType,
        penaltyValue: option.penaltyValue,
      });
    });
  }

  const totalDeduction = breakdown.reduce((acc, item) => acc + item.deduction, 0);
  const finalPrice = Math.max(Math.round(basePrice - totalDeduction), MIN_PAYOUT);

  return {
    device,
    variant,
    basePrice,
    finalPrice,
    breakdown,
    questions,
  };
}

module.exports = {
  calculateSellQuote,
  fetchQuestions,
};
