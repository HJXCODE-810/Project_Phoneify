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
