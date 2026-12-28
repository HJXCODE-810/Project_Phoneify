const TIME_ZONE = 'Asia/Kolkata';
const IST_OFFSET_MS = 330 * 60 * 1000;

function dateKeyAt(now = new Date()) {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function addDays(dateKey, days) {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function isDateKey(dateKey) {
  if (typeof dateKey !== 'string' || dateKey.length !== 10) return false;
  const parsed = new Date(`${dateKey}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === dateKey;
}

function dayEndAt(dateKey) {
  return new Date(`${dateKey}T14:30:00.000Z`); // 20:00 IST
}

function canRequestDate(dateKey, { now = new Date(), leadHours = 6, horizonDays = 7 } = {}) {
  if (!isDateKey(dateKey)) return false;
  const today = dateKeyAt(now);
  if (dateKey < today || dateKey >= addDays(today, horizonDays)) return false;
  return now.getTime() + leadHours * 3600000 < dayEndAt(dateKey).getTime();
}

function formatDateInfo(dateKey) {
  const dateObj = new Date(`${dateKey}T02:30:00.000Z`);
  return {
    date: dateKey,
    dateObj,
    dayName: dateObj.toLocaleDateString('en-IN', { timeZone: TIME_ZONE, weekday: 'long', month: 'long', day: 'numeric' }),
    displayText: dateObj.toLocaleDateString('en-IN', { timeZone: TIME_ZONE, month: 'short', day: 'numeric' }),
  };
}

function getAvailablePickupDates(days = 7, options = {}) {
  const today = dateKeyAt(options.now);
  const dates = [];
  for (let offset = 0; offset < days; offset += 1) {
    const dateKey = addDays(today, offset);
    if (canRequestDate(dateKey, { ...options, horizonDays: days })) dates.push(formatDateInfo(dateKey));
  }
  return dates;
}

function validateDateSelection(dateKey, options = {}) {
  return canRequestDate(dateKey, options)
    ? { valid: true }
    : { valid: false, error: 'Choose an available pickup day during Phoneify working hours (8 AM–8 PM IST).' };
}

function isDateWindowExceeded(pickupDate, now = new Date()) {
  if (!pickupDate) return { exceeded: false };
  const dateKey = dateKeyAt(new Date(pickupDate));
  const today = dateKeyAt(now);
  const daysOverdue = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dateKey}T00:00:00Z`)) / 86400000);
  return daysOverdue > 2 ? { exceeded: true, daysOverdue } : { exceeded: false };
}

module.exports = { TIME_ZONE, dateKeyAt, addDays, isDateKey, canRequestDate, formatDateInfo, getAvailablePickupDates, validateDateSelection, isDateWindowExceeded };
