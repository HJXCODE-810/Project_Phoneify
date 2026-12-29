import React, { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getExecutiveOpenTasks } from '../api/admin';
import { queryKeys } from '../utils/queryKeys';
import { ADMIN_ORDER_STATUS_OPTIONS } from './OrderStatusAction';
import { groupExecutiveTaskDetails } from '../utils/executiveOrders';

export default function ExecutiveOrdersDialog({ executive, orders, userId, onClose, onViewOrder }) {
  const dialog = useRef(null);
  const taskQuery = useQuery({
    queryKey: queryKeys.adminExecutiveTasks(userId, executive._id),
    queryFn: () => getExecutiveOpenTasks(executive._id),
    enabled: orders.length > 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchInterval: false,
  });

  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  const tasksByOrder = new Map();
  for (const task of taskQuery.data?.tasks || []) {
    const list = tasksByOrder.get(task.orderId) || [];
    list.push(task);
    tasksByOrder.set(task.orderId, list);
  }

  return (
    <dialog ref={dialog} aria-labelledby="executive-orders-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      className="m-auto max-h-[85vh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-gray-200 bg-white p-0 text-gray-900 shadow-xl backdrop:bg-gray-950/55">
      <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-gray-200 bg-white px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 id="executive-orders-title" className="break-words text-xl font-bold">{executive.name || 'Executive'}: Active orders</h2>
          <p className="mt-1 text-sm text-gray-600">{orders.length} open {orders.length === 1 ? 'order' : 'orders'}</p>
        </div>
        <button type="button" onClick={onClose} className="shrink-0 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-emerald-500">Close</button>
      </header>
      <div className="space-y-3 p-5 sm:p-6">
        {orders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 px-5 py-8 text-center">
            <p className="font-semibold">No active orders</p>
            <p className="mt-1 text-sm text-gray-600">This executive has no pending or ongoing orders.</p>
          </div>
        ) : <>
          {taskQuery.isFetching && <p role="status" className="text-sm text-gray-600">Loading task details...</p>}
          {taskQuery.isError && <div role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Task details could not be loaded. <button type="button" onClick={() => taskQuery.refetch()} className="font-semibold underline">Retry</button></div>}
          <ul className="space-y-3">
            {orders.map(order => {
              const tasks = tasksByOrder.get(order._id) || [];
              const taskDetails = groupExecutiveTaskDetails(tasks);
              const model = order.isTradeIn ? order.tradeInDetails?.deviceId?.displayName || order.tradeInDetails?.model : order.phoneId?.model;
              const status = ADMIN_ORDER_STATUS_OPTIONS.find(([value]) => value === order.status)?.[1] || order.status;
              return <li key={order._id} className="rounded-xl border border-gray-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-gray-500">#{order._id.slice(-8).toUpperCase()} · {order.isTradeIn ? 'Trade-in pickup' : 'Purchase delivery'}</p>
                    <p className="mt-1 break-words font-semibold">{model || 'Phone'}</p>
                    <p className="mt-1 break-words text-sm text-gray-600">{order.customerId?.name || order.tradeInDetails?.customerName || 'Customer'}</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${order.status === 'pending' ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-800'}`}>{status}</span>
                </div>
                {!taskQuery.isFetching && !taskQuery.isError && <div className="mt-3 text-sm text-gray-600">
                  {taskDetails.length ? taskDetails.map(({ key, task }) => <p key={key}>
                    {task.taskType === 'pickup' ? 'Pickup' : 'Delivery'} task: <span className="font-medium text-gray-800">{task.status === 'in-progress' ? 'In progress' : 'Pending'}</span> · {task.serviceDateKey ? `Service day ${task.serviceDateKey} (IST)` : (order.deliverySchedule?.dueDateKey ? `Awaiting delivery schedule (due ${order.deliverySchedule.dueDateKey})` : 'Service day not recorded')}
                  </p>) : <p>No open task recorded for this order.</p>}
                  {tasks.length > 1 && <p className="mt-1 text-xs text-amber-700">{tasks.length} open task entries for this order. Review duplicate assignments.</p>}
                </div>}
                <div className="mt-3 flex justify-end">
                  <button type="button" onClick={() => onViewOrder(order)} className="rounded-lg px-2 py-1 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 focus-visible:ring-2 focus-visible:ring-emerald-500">View order</button>
                </div>
              </li>;
            })}
          </ul>
        </>}
      </div>
    </dialog>
  );
}
