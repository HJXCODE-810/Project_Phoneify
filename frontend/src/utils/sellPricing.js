const MIN_PAYOUT = 500;

function normalizeAnswer(value, multiSelect) {
  if (multiSelect) {
    if (Array.isArray(value)) {
      return value.filter(Boolean);
    }
    return value ? [value] : [];
  }
  return value ? [value] : [];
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
