const Task = require('../models/Task');
const { isCancelledStatus } = require('./orderStatusPolicy');

const OPEN_TASK_STATUSES = ['pending', 'in-progress'];
const PICKUP_COMPLETED_ORDER_STATUSES = new Set([
  'picked-up',
  'in-verification',
  'awaiting-customer-approval',
  'awaiting-final-approval',
]);

function getTaskStatusForOrder(task, order) {
  if (!task || !order) return task?.status;
  if (isCancelledStatus(order.status)) return 'cancelled';
  if (['completed', 'delivered'].includes(order.status)) return 'completed';
  if (order.isTradeIn && task.taskType === 'pickup' && PICKUP_COMPLETED_ORDER_STATUSES.has(order.status)) {
    return 'completed';
  }
  return task.status;
}

async function reconcileTaskForOrder(task, order) {
  if (!task || !OPEN_TASK_STATUSES.includes(task.status)) return false;
  const nextStatus = getTaskStatusForOrder(task, order);
  if (!nextStatus || nextStatus === task.status) return false;
  task.status = nextStatus;
  await task.save();
  return true;
}

async function reconcileTasksForOrder(order, taskModel = Task) {
  if (!order?._id) return null;

  let status;
  let taskType;
  if (isCancelledStatus(order.status)) {
    status = 'cancelled';
  } else if (['completed', 'delivered'].includes(order.status)) {
    status = 'completed';
  } else if (order.isTradeIn && PICKUP_COMPLETED_ORDER_STATUSES.has(order.status)) {
    status = 'completed';
    taskType = 'pickup';
  } else {
    return null;
  }

  const filter = {
    orderId: order._id,
    status: { $in: OPEN_TASK_STATUSES },
    ...(taskType ? { taskType } : {}),
  };
  return taskModel.updateMany(filter, { $set: { status } });
}

module.exports = {
  getTaskStatusForOrder,
  reconcileTaskForOrder,
  reconcileTasksForOrder,
};
