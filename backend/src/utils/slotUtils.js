/**
 * Utility functions for managing pickup slots
 */

/**
 * Get available pickup dates (next 2 days from now)
 * @param {Number} days - Number of days to show (default: 2)
 * @returns {Array} Array of dates in YYYY-MM-DD format
 */
function getAvailablePickupDates(days = 2) {
  const dates = [];
  const today = new Date();
  
  for (let i = 0; i < days; i++) {
    const date = new Date(today);
    date.setDate(date.getDate() + i);
    
    // Format as YYYY-MM-DD
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    
    dates.push({
      date: `${year}-${month}-${day}`,
      dateObj: date,
      dayName: date.toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric' })
    });
  }
  
  return dates;
}

/**
 * Format date information for display
 * @param {String} date - Date in YYYY-MM-DD format
 * @returns {Object} Formatted date information
 */
function formatDateInfo(date) {
  const [year, month, day] = date.split('-');
  const dateObj = new Date(`${year}-${month}-${day}T00:00:00`);
  
  return {
    date,
    dateObj,
    dayName: dateObj.toLocaleDateString('en-IN', { weekday: 'long', month: 'long', day: 'numeric' }),
    displayText: dateObj.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })
  };
}

/**
 * Validate date selection
 * @param {String} date - Date in YYYY-MM-DD format
 * @returns {Object} { valid: boolean, error?: string }
 */
function validateDateSelection(date) {
  const availableDates = getAvailablePickupDates(2);
  
  if (!availableDates.some(d => d.date === date)) {
    return { valid: false, error: 'Selected date is not available' };
  }
  
  return { valid: true };
}

/**
 * Check if pickup date has exceeded the 2-day window
 * @param {Date} pickupDate - The scheduled pickup date
 * @returns {Object} { exceeded: boolean, daysOverdue?: number }
 */
function isDateWindowExceeded(pickupDate) {
  if (!pickupDate) {
    return { exceeded: false };
  }

  const now = new Date();
  const pickup = new Date(pickupDate);
  
  // Set both dates to midnight for accurate day comparison
  now.setHours(0, 0, 0, 0);
  pickup.setHours(0, 0, 0, 0);
  
  // Calculate difference in days
  const diffTime = now - pickup;
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  
  // If the pickup date is in the past or more than 2 days ago
  if (diffDays > 2) {
    return { exceeded: true, daysOverdue: diffDays };
  }
  
  return { exceeded: false };
}

module.exports = {
  getAvailablePickupDates,
  formatDateInfo,
  validateDateSelection,
  isDateWindowExceeded,
};
