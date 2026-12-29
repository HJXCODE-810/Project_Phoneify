export function getQueryUserId(user) {
  return user?._id || user?.id || 'current';
}

export const queryKeys = {
  adminOverview: (userId) => ['admin', 'overview', userId],
  adminOrders: (userId) => ['admin', 'orders', userId],
  adminExecutiveTasks: (userId, executiveId) => ['admin', 'executive-tasks', userId, executiveId],
  memberSellOrders: (userId, orderId = null) => ['member', 'sell-orders', userId, orderId],
  executiveWorklist: (userId) => ['executive', 'worklist', userId],
  sellCatalogFlow: ['sell', 'catalog-flow'],
};
