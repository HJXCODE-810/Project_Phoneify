import answerRules from '../../../shared/tradeInQuestionRules.json';

const MIN_PAYOUT = 500;

export function validateSellAnswers(answers = {}, questions = []) {
  return questions.flatMap((question) => {
    const raw = answers?.[question.key];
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
    return message ? [{ questionKey: question.key, message: `${question.title || question.key}: ${message}` }] : [];
  });
}

export function toggleSellAnswer(question, current, key) {
  if (!question.multiSelect) return key;
  const values = Array.isArray(current) ? current : [];
  if (values.includes(key)) return values.filter((value) => value !== key);
  const rules = question.validationRules || answerRules[question.key] || {};
  if ((rules.exclusive || []).includes(key)) return [key];
  const incompatible = new Set(rules.exclusive || []);
  for (const group of [...(rules.groups || []), ...(rules.requiredGroups || [])]) {
    if (group.includes(key)) group.forEach((value) => incompatible.add(value));
  }
  return [...values.filter((value) => !incompatible.has(value)), key];
}

function normalizeAnswer(value, multiSelect) {
  if (multiSelect) {
    if (Array.isArray(value)) {
      return value.filter(Boolean);
    }
    return value ? [value] : [];
  }
  const single = Array.isArray(value) ? value[0] : value;
  return single ? [single] : [];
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

export function computeLocalSellQuote(basePrice, questions = [], answers = {}) {
  const safeBase = Math.max(Number(basePrice || 0), 0);
  if (!safeBase) {
    return { 
      basePrice: 0, 
      finalPrice: 0, 
      calculatedPrice: 0, 
      totalDeduction: 0, 
      breakdown: [] 
    };
  }

  const breakdown = [];

  questions.forEach((question) => {
    const selected = normalizeAnswer(answers[question.key], question.multiSelect);
    selected.forEach((optionKey) => {
      const option = question.options.find((opt) => opt.key === optionKey);
      if (!option) return;
      const deduction = computeDeduction(safeBase, option);
      if (deduction <= 0) return;
      breakdown.push({
        questionKey: question.key,
        questionTitle: question.title,
        optionKey,
        label: option.label,
        deduction,
      });
    });
  });

  const totalDeduction = breakdown.reduce((sum, item) => sum + item.deduction, 0);
  const finalPrice = Math.max(Math.round(safeBase - totalDeduction), MIN_PAYOUT);

  return { 
    basePrice: safeBase, 
    finalPrice, 
    calculatedPrice: finalPrice,  // Alias for SellPage compatibility
    totalDeduction,               // Added for SellPage compatibility
    breakdown 
  };
}

export function sellAnswersMatch(leftAnswers = {}, rightAnswers = {}, questions = []) {
  return questions.every((question) => {
    const normalize = (value) => {
      const values = question.multiSelect
        ? (Array.isArray(value) ? value : value ? [value] : [])
        : (Array.isArray(value) ? value.slice(0, 1) : value ? [value] : []);
      return [...new Set(values.filter((item) => typeof item === 'string'))].sort();
    };
    const left = normalize(leftAnswers[question.key]);
    const right = normalize(rightAnswers[question.key]);
    return left.length === right.length && left.every((value, index) => value === right[index]);
  });
}

export function computeConditionAdjustedLocalQuote({
  basePrice,
  originalPrice,
  questions = [],
  declaredAnswers = {},
  actualAnswers = {},
}) {
  const declaredQuote = computeLocalSellQuote(basePrice, questions, declaredAnswers);
  const actualQuote = computeLocalSellQuote(basePrice, questions, actualAnswers);
  const adjustment = actualQuote.finalPrice - declaredQuote.finalPrice;
  return {
    conditionMatches: sellAnswersMatch(declaredAnswers, actualAnswers, questions),
    declaredQuote,
    actualQuote,
    adjustment,
    finalPrice: Math.max(Math.round(Number(originalPrice || 0) + adjustment), MIN_PAYOUT),
  };
}
