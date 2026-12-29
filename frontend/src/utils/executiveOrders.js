const ACTIVE_ORDER_STATUSES = new Set([
  'pending', 'assigned', 'picked-up', 'in-verification',
  'awaiting-customer-approval', 'awaiting-final-approval',
]);

export function getExecutiveActiveOrders(orders, executiveId) {
  if (!executiveId) return [];
  return orders.filter(order => {
    const assignedId = typeof order.executiveId === 'object' ? order.executiveId?._id : order.executiveId;
    return assignedId === executiveId && ACTIVE_ORDER_STATUSES.has(order.status);
  });
}

// Group identical display values only; retain different dates/statuses so an
// inconsistent assignment remains visible rather than silently choosing a task.
export function groupExecutiveTaskDetails(tasks) {
  const groups = new Map();
  for (const task of tasks) {
    const key = JSON.stringify([task.taskType, task.status, task.serviceDateKey || null]);
    if (!groups.has(key)) groups.set(key, { key, task, count: 0 });
    groups.get(key).count += 1;
  }
  return [...groups.values()];
}
