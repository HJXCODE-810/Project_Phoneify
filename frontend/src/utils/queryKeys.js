export function getQueryUserId(user) {
  return user?._id || user?.id || 'current';
}

export const queryKeys = {
  adminOverview: (userId) => ['admin', 'overview', userId],
  memberSellOrders: (userId) => ['member', 'sell-orders', userId],
  executiveWorklist: (userId) => ['executive', 'worklist', userId],
  sellCatalogFlow: ['sell', 'catalog-flow'],
};
