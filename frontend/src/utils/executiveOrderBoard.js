export const EXECUTIVE_ORDER_BOARD_COLUMNS = [
  { key: 'pending', title: 'Pending', statuses: ['pending'] },
  { key: 'assigned', title: 'Assigned', statuses: ['assigned'] },
  { key: 'picked-up', title: 'Picked up', statuses: ['picked-up'] },
  { key: 'in-verification', title: 'In review', statuses: ['in-verification'] },
  { key: 'awaiting-customer-approval', title: 'Customer review', statuses: ['awaiting-customer-approval'] },
  { key: 'awaiting-final-approval', title: 'Final approval', statuses: ['awaiting-final-approval'] },
  { key: 'completed', title: 'Completed', statuses: ['completed', 'delivered'] },
  { key: 'cancelled', title: 'Cancelled', statuses: ['cancelled', 'cancelled-by-customer'] },
];

export function groupExecutiveOrdersByStatus(orders = []) {
  return EXECUTIVE_ORDER_BOARD_COLUMNS.map((column) => ({
    ...column,
    orders: orders.filter((order) => column.statuses.includes(order.status)),
  }));
}

export function getExecutiveTaskDisplayStatus(task, order) {
  if (!task || !order) return task?.status;
  if (['cancelled', 'cancelled-by-customer'].includes(order.status)) return 'cancelled';
  if (['completed', 'delivered'].includes(order.status)) return 'completed';
  if (order.isTradeIn && task.taskType === 'pickup'
    && ['picked-up', 'in-verification', 'awaiting-customer-approval', 'awaiting-final-approval'].includes(order.status)) {
    return 'completed';
  }
  return task.status;
}


const CLOSED_ORDER_STATUSES = new Set(['completed', 'delivered', 'cancelled', 'cancelled-by-customer']);
const OPEN_TASK_STATUSES = new Set(['pending', 'in-progress']);

// The API includes historical and legacy duplicate task documents. An order is
// one work item; prefer its live, correct-type task over cancelled history.
export function buildExecutiveWorklist(tasks = [], executiveId) {
  const byOrder = new Map();
  for (const task of tasks) {
    const order = task.orderId;
    const key = order?._id ? String(order._id) : `missing:${task._id}`;
    if (!byOrder.has(key)) byOrder.set(key, { key, order: order?._id ? order : null, tasks: [] });
    const group = byOrder.get(key);
    if (!group.tasks.some(existing => existing._id === task._id)) group.tasks.push(task);
  }
  return [...byOrder.values()].map(({ key, order, tasks: records }) => {
    const owner = order?.executiveId?._id || order?.executiveId;
    const isCurrent = Boolean(order && executiveId && String(owner) === String(executiveId));
    const tradeIn = Boolean(order?.isTradeIn);
    const expectedType = tradeIn ? 'pickup' : 'delivery';
    const matches = records.filter(task => task.taskType === expectedType);
    const live = isCurrent && order.status === 'assigned' ? matches.filter(task => OPEN_TASK_STATUSES.has(task.status)) : [];
    const liveTask = live.find(task => task.status === 'in-progress') || live[0];
    const task = liveTask || matches[0] || records[0];
    const closed = Boolean(order && CLOSED_ORDER_STATUSES.has(order.status));
    const history = !order || !isCurrent || closed;
    // Identical undated legacy entries can be presented as one job. Multiple
    // capacity holds, dates or simultaneously started jobs require admin review.
    const ambiguous = live.length > 1 && (live.some(item => item.serviceDateKey || item.reservationState)
      || live.filter(item => item.status === 'in-progress').length > 1);
    const wrongType = isCurrent && order.status === 'assigned' && records.some(item => item.taskType !== expectedType && OPEN_TASK_STATUSES.has(item.status));
    const blocked = ambiguous || wrongType || order?.tradeInDetails?.cancellationRequest?.status === 'requested';
    const canAct = Boolean(liveTask && !blocked);
    const approval = order?.tradeInDetails?.priceApproval?.approvalStatus;
    const negotiation = order?.tradeInDetails?.negotiation;
    const canInspect = Boolean(isCurrent && tradeIn && !blocked
      && ['assigned', 'picked-up', 'in-verification'].includes(order.status)
      && (order.status !== 'assigned' || liveTask)
      && !['approved', 'rejected', 'declined'].includes(approval)
      && !negotiation?.isActive && negotiation?.status !== 'agreed');
    let status = order?.status || 'unavailable';
    if (order && !isCurrent && !closed) status = 'reassigned';
    else if (isCurrent && order.status === 'assigned' && liveTask) status = liveTask.status;
    const needsReview = Boolean(!history && (ambiguous || wrongType || order.status === 'assigned' && !liveTask));
    return { key, order, task, isCurrent, history, status, canAct, canInspect, needsReview,
      cancellationRequested: order?.tradeInDetails?.cancellationRequest?.status === 'requested' };
  });
}
