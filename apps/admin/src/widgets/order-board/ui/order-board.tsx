import { useI18n, translateUiText as i18nText, presentationLocale } from "@/src/shared/i18n";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ColumnDef } from "@tanstack/react-table";
import { useForm } from "react-hook-form";
import { useMyAdminPageAccess } from "@/src/entities/admin-page-access";
import { formatBranchDistance } from "@/src/entities/branch";
import {
  canCancel,
  canAdministratorCompleteOrder,
  OrderDeliveryWindow,
  canAdministratorEditOrder,
  canEditCourierAssignment,
  kanbanQueueStatusesForRole,
  nextOrderStatus,
  OrderPaymentBreakdown,
  orderTransitionActionLabel,
  previousOrderStatus,
  orderItemLabel,
  orderStatuses,
  ratingStars,
  roleCanUseOrderTable,
  statusLabels,
  useCouriers,
  useOrders,
  type Order,
  type OrderStatus,
} from "@/src/entities/order";
import { OrderingHoursSettings } from "@/src/features/ordering-hours";
import { OrderDeliveryFeeButton, useOrderActions } from "@/src/features/order-management";
import { ApiError } from "@/src/shared/api/api-client";
import { useSession } from "@/src/shared/auth";
import { FormFieldError } from "@/src/shared/forms";
import { ItemReceiptPrintStatus } from "@/src/features/receipt-printing";
import { AsyncPanel, DataTable } from "@/src/shared/ui";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Cancel01Icon,
  InformationCircleIcon,
  PencilEdit02Icon,
  PrinterIcon,
} from "@hugeicons/core-free-icons";
import {
  hourLabel,
  hourOptions,
  orderPeriodRange,
  readSavedHours,
  saveHours,
  todayDateValue,
  type OrderPeriod,
} from "../model/order-period-filter";
import {
  orderSearchFormSchema,
  type OrderSearchFormValues,
} from "../model/order-search-form";
import { OrderDetailDialog } from "./order-detail-dialog";
import { OrderKanban } from "./order-kanban";
import { OrderPackingChecklist } from "./order-packing-checklist";

const OrderCompleteDialog = lazy(() =>
  import("@/src/features/order-management/completion").then((module) => ({ default: module.OrderCompleteDialog })),
);
const OrderDeliveryFeeDialog = lazy(() =>
  import("@/src/features/order-management/delivery-fee-editor").then((module) => ({ default: module.OrderDeliveryFeeDialog })),
);
const OrderCourierEditDialog = lazy(() =>
  import("@/src/features/order-management/editor").then((module) => ({
    default: module.OrderCourierEditDialog,
  })),
);
const OrderAdminEditDialog = lazy(() =>
  import("@/src/features/order-management/editor").then((module) => ({
    default: module.OrderAdminEditDialog,
  })),
);
const ManualReceiptDialog = lazy(() =>
  import("@/src/features/receipt-printing").then((module) => ({
    default: module.ManualReceiptDialog,
  })),
);

function personName(person: {
  firstName: string | null;
  lastName: string | null;
  phone?: string;
}) {
  return (
    [person.firstName, person.lastName].filter(Boolean).join(" ") ||
    person.phone ||
    i18nText("Без имени")
  );
}

function mutationMessage(error: unknown) {
  if (!(error instanceof Error)) return "";
  if (error instanceof ApiError && error.status === 409) {
    return i18nText("Заказ уже изменён другим сотрудником. Данные обновляются.");
  }
  return error.message;
}

function formatOrderDate(value: string) {
  return new Intl.DateTimeFormat(presentationLocale(), {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function deliveryDetails(order: Order) {
  const details = [
    order.entrance && i18nText("подъезд {p0}", { p0: order.entrance }),
    order.floor && i18nText("этаж {p0}", { p0: order.floor }),
    order.apartment && i18nText("кв. {p0}", { p0: order.apartment }),
  ].filter(Boolean);

  return details.join(" · ");
}

export function OrderBoard({
  fixedStatus,
  title = "Заказы",
  description = "Две рабочие очереди, сегодняшние заказы и обновление каждые 30 секунд",
  defaultView = "kanban",
}: {
  fixedStatus?: OrderStatus;
  title?: string;
  description?: string;
  defaultView?: "table" | "kanban";
}) {
  const { translateMessage: i18nText, t } = useI18n();
  const { session } = useSession();
  const role = session?.user.role ?? "CUSTOMER";
  const pageAccess = useMyAdminPageAccess();
  // Mirrors PATCH /ordering-hours: administrators with catalog access.
  const canEditOrderingHours =
    !fixedStatus &&
    ["ADMIN", "SUPER_ADMIN"].includes(role) &&
    Boolean(pageAccess.data?.allowedPages.includes("CATALOG"));
  const tableAllowed = roleCanUseOrderTable(role);
  const [requestedView, setRequestedView] = useState<"table" | "kanban">(
    defaultView,
  );
  const viewMode = tableAllowed ? requestedView : "kanban";
  const [status, setStatus] = useState<OrderStatus | "ALL">(
    fixedStatus ?? "ALL",
  );
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [period, setPeriod] = useState<OrderPeriod>("today");
  const [selectedDate, setSelectedDate] = useState(todayDateValue);
  const [startHour, setStartHour] = useState(() => readSavedHours()[0]);
  const [endHour, setEndHour] = useState(() => readSavedHours()[1]);
  useEffect(() => saveHours(startHour, endHour), [startHour, endHour]);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [deliveryFeeOrder, setDeliveryFeeOrder] = useState<Order | null>(null);
  const [deliveryFeeSaved, setDeliveryFeeSaved] = useState<number | null>(null);
  const [completingOrder, setCompletingOrder] = useState<Order | null>(null);
  const [completionNotice, setCompletionNotice] = useState("");
  const [printOrder, setPrintOrder] = useState<Order | null>(null);
  const [courierByOrder, setCourierByOrder] = useState<Record<string, string>>(
    {},
  );
  const {
    register: registerSearch,
    handleSubmit: handleSearchSubmit,
    formState: { errors: searchErrors },
  } = useForm<OrderSearchFormValues>({
    resolver: zodResolver(orderSearchFormSchema),
    defaultValues: { search: "" },
  });
  const dateRange = useMemo(
    () =>
      orderPeriodRange({
        period,
        selectedDate,
        startHour,
        endHour,
      }),
    [endHour, period, selectedDate, startHour],
  );
  const orders = useOrders({
    status:
      fixedStatus ??
      (viewMode === "table" && status !== "ALL" ? status : undefined),
    statuses:
      !fixedStatus && viewMode === "kanban"
        ? kanbanQueueStatusesForRole(role)
        : undefined,
    search,
    createdFrom: dateRange.createdFrom,
    createdTo: dateRange.createdTo,
    page,
    limit: viewMode === "kanban" ? 100 : 25,
  });
  const couriers = useCouriers();
  const actions = useOrderActions();
  const pending =
    actions.transition.isPending ||
    actions.assignCourier.isPending ||
    actions.confirmPacking.isPending ||
    actions.adminEdit.isPending ||
    actions.cancel.isPending;
  const actionError =
    actions.transition.error ||
    actions.assignCourier.error ||
    actions.confirmPacking.error ||
    actions.adminEdit.error ||
    actions.cancel.error;

  const transitionOrder = useCallback(
    (order: Order, nextStatus: OrderStatus, note?: string) => {
      actions.transition.mutate({
        orderId: order.id,
        status: nextStatus,
        version: order.version,
        note,
      });
    },
    [actions.transition],
  );

  const rollbackOrder = useCallback(
    (order: Order, previousStatus: OrderStatus) => {
      const note = window.prompt(i18nText("Причина возврата заказа на предыдущий этап"));
      if (!note?.trim()) return;
      transitionOrder(order, previousStatus, note.trim());
    },
    [transitionOrder, i18nText],
  );

  function submitSearch(values: OrderSearchFormValues) {
    setPage(1);
    setSearch(values.search);
  }

  const cancelOrder = useCallback(
    (order: Order) => {
      const reason = window.prompt(i18nText("Причина отмены заказа"));
      if (!reason?.trim()) return;
      actions.cancel.mutate({
        orderId: order.id,
        reason: reason.trim(),
        version: order.version,
      });
    },
    [actions.cancel, i18nText],
  );

  const columns = useMemo<ColumnDef<Order, unknown>[]>(
    () => [
      {
        header: i18nText("Заказ"),
        cell: ({ row }) => (
          <div className="primary-cell order-identity">
            <div className="order-identity-head">
              <strong>#{row.original.number}</strong>
              <span
                className={`status-pill status-${row.original.status.toLowerCase()}`}
              >
                {row.original.isPreparationPending ? t("schedule.planned") : i18nText(statusLabels[row.original.status])}
              </span>
            </div>
            <small>{formatOrderDate(row.original.createdAt)}</small>
            <OrderDeliveryWindow order={row.original} />
            {row.original.source === "STAFF_PHONE" && (
              <span className="order-source-label">{i18nText("Заказ по телефону")}</span>
            )}
            <span className="order-item-count">
              {row.original.items.length} {i18nText("позиций ·")}{" "}
              {row.original.branchName ?? i18nText("старый заказ")}
              {row.original.branchDistanceMeters !== null &&
                ` · ${formatBranchDistance(row.original.branchDistanceMeters)}`}
            </span>
            {row.original.rating && (
              <span
                className="order-rating-badge"
                title={
                  row.original.rating.comment?.trim() || i18nText("Отзыв без комментария")
                }
              >
                {ratingStars(row.original.rating.score)}
                {row.original.rating.comment?.trim()
                  ? ` ${row.original.rating.comment.trim()}`
                  : ""}
              </span>
            )}
            {row.original.cancellationReason && (
              <span className="order-cancellation-reason">
                {i18nText("Причина отмены:")}{row.original.cancellationReason}
              </span>
            )}
          </div>
        ),
      },
      {
        header: i18nText("Клиент и адрес"),
        cell: ({ row }) => (
          <div className="primary-cell customer-address-cell">
            <strong>{personName(row.original.customer)}</strong>
            <a href={`tel:${row.original.customer.phone}`}>
              {row.original.customer.phone}
            </a>
            <small className="address-copy">{row.original.address}</small>
            {deliveryDetails(row.original) && (
              <span className="delivery-details">
                {deliveryDetails(row.original)}
              </span>
            )}
            {row.original.customerNote && (
              <span
                className="customer-note order-customer-comment"
                data-testid={`order-table-note-${row.original.id}`}
              >
                {i18nText("Комментарий к заказу:")}{row.original.customerNote}
              </span>
            )}
          </div>
        ),
      },
      {
        header: i18nText("Состав"),
        cell: ({ row }) => {
          const order = row.original;
          const administratorIsPacking =
            ["COOKING", "READY"].includes(order.status) &&
            !order.packingConfirmedAt &&
            ["ADMIN", "SUPER_ADMIN"].includes(role);
          return (
            <div className="order-items-cell">
              {!administratorIsPacking &&
                order.items.map((item) => (
                  <span key={item.id}>
                    <b>{item.quantity}×</b> {orderItemLabel(item)}<ItemReceiptPrintStatus itemId={item.id} evidence={item.receiptPrint} />
                  </span>
                ))}
              {!administratorIsPacking && order.gifts.map((gift) => <span key={gift.id}><b>{gift.quantity}×</b> {i18nText("Подарок:")}{gift.name}</span>)}
              <OrderPackingChecklist
                key={`${order.id}-${order.version}`}
                order={order}
                role={role}
                pending={pending}
                onConfirm={(packingOrder, checkedItemIds, checkedGiftIds) =>
                  actions.confirmPacking.mutate({
                    orderId: packingOrder.id,
                    checkedItemIds,
                    checkedGiftIds,
                    version: packingOrder.version,
                  })
                }
              />
            </div>
          );
        },
      },
      {
        header: i18nText("Оплата"),
        cell: ({ row }) => (
          <div className="amount-cell">
            <OrderPaymentBreakdown
              order={row.original}
              testId={`order-table-payment-${row.original.id}`}
              deliveryAction={<OrderDeliveryFeeButton order={row.original} role={role} disabled={pending} onClick={() => setDeliveryFeeOrder(row.original)}/>}
            />
            <small>{i18nText("Наличными")}</small>
          </div>
        ),
      },
      {
        header: i18nText("Курьер"),
        cell: ({ row }) =>
          row.original.status === "READY" &&
          Boolean(row.original.packingConfirmedAt) &&
          ["OPERATOR", "ADMIN", "SUPER_ADMIN"].includes(role) ? (
            <select
              aria-label={i18nText("Курьер для заказа {p0}", { p0: row.original.number })}
              value={courierByOrder[row.original.id] ?? ""}
              onChange={(event) =>
                setCourierByOrder((current) => ({
                  ...current,
                  [row.original.id]: event.target.value,
                }))
              }
            >
              <option value="">{i18nText("Выберите")}</option>
              {(couriers.data ?? []).map((courier) => (
                <option key={courier.id} value={courier.id}>
                  {personName(courier)} · {courier.courierOrders.length} {i18nText("в работе")}</option>
              ))}
            </select>
          ) : row.original.courier ? (
            <div className="primary-cell">
              <strong>{personName(row.original.courier)}</strong>
              <small>{row.original.courier.phone}</small>
            </div>
          ) : (
            <span className="muted">{i18nText("Не назначен")}</span>
          ),
      },
      {
        id: "actions",
        header: i18nText("Действия"),
        cell: ({ row }) => {
          const order = row.original;
          const next = nextOrderStatus(role, order.status);
          const previous = previousOrderStatus(role, order.status);
          const courierId = courierByOrder[order.id];
          return (
            <div className="row-actions">
              <button
                type="button"
                aria-label={i18nText("Подробнее")}
                title={i18nText("Подробнее")}
                className="secondary-button compact row-icon-button"
                data-testid={`order-table-details-${order.id}`}
                onClick={() => setSelectedOrderId(order.id)}
              >
                <HugeiconsIcon
                  icon={InformationCircleIcon}
                  size={15}
                  strokeWidth={1.8}
                />
              </button>
              {order.status === "READY" &&
                order.packingConfirmedAt &&
                ["OPERATOR", "ADMIN", "SUPER_ADMIN"].includes(role) && (
                  <button
                    type="button"
                    className="primary-button compact"
                    data-testid={`order-table-assign-${order.id}`}
                    disabled={!courierId || pending}
                    onClick={() =>
                      actions.assignCourier.mutate({
                        orderId: order.id,
                        courierId,
                        version: order.version,
                      })
                    }
                  >
                    {i18nText("Отдать курьеру")}</button>
                )}
              {(canAdministratorEditOrder(role, order.status) ||
                canEditCourierAssignment(role, order.status)) && (
                <button
                  type="button"
                  aria-label={i18nText("Редактировать")}
                  title={i18nText("Редактировать")}
                  className="secondary-button compact row-icon-button"
                  data-testid={`order-table-edit-${order.id}`}
                  disabled={pending}
                  onClick={() => setEditingOrder(order)}
                >
                  <HugeiconsIcon
                    icon={PencilEdit02Icon}
                    size={15}
                    strokeWidth={1.8}
                  />
                </button>
              )}
              {previous && (
                <button
                  type="button"
                  className="secondary-button compact"
                  data-testid={`order-table-rollback-${order.id}`}
                  disabled={pending}
                  onClick={() => rollbackOrder(order, previous)}
                >
                  {i18nText("Вернуть:")}{i18nText(statusLabels[previous])}
                </button>
              )}
              {next && !order.isPreparationPending && !(order.isDeliveryWindowPending && ["DELIVERED", "CASH_RETURNED", "RECONCILED"].includes(next)) && !(next === "CASH_RETURNED" && canAdministratorCompleteOrder(role, order.status)) && (
                <button
                  type="button"
                  className="primary-button compact"
                  data-testid={`order-table-transition-${order.id}`}
                  disabled={pending}
                  onClick={() => transitionOrder(order, next)}
                >
                  {i18nText(orderTransitionActionLabel(role, next))}
                </button>
              )}
              {canAdministratorCompleteOrder(role, order.status) && !order.isDeliveryWindowPending && (
                <button type="button" className="primary-button compact" data-testid={`order-table-complete-${order.id}`} disabled={pending} onClick={() => setCompletingOrder(order)}>
                  {i18nText("Завершить заказ")}</button>
              )}
              {["OPERATOR", "ADMIN", "SUPER_ADMIN"].includes(role) && (
                <button
                  type="button"
                  aria-label={i18nText("Печать чека")}
                  title={i18nText("Печать чека")}
                  className="secondary-button compact row-icon-button"
                  data-testid={`order-table-print-${order.id}`}
                  onClick={() => setPrintOrder(order)}
                >
                  <HugeiconsIcon
                    icon={PrinterIcon}
                    size={15}
                    strokeWidth={1.8}
                  />
                </button>
              )}
              {canCancel(role, order.status) && (
                <button
                  type="button"
                  aria-label={i18nText("Отменить заказ")}
                  title={i18nText("Отменить заказ")}
                  className="danger-button compact row-icon-button"
                  data-testid={`order-table-cancel-${order.id}`}
                  disabled={pending}
                  onClick={() => cancelOrder(order)}
                >
                  <HugeiconsIcon
                    icon={Cancel01Icon}
                    size={15}
                    strokeWidth={1.8}
                  />
                </button>
              )}
            </div>
          );
        },
      },
    ],
    [
      actions,
      cancelOrder,
      courierByOrder,
      couriers.data,
      pending,
      role,
      rollbackOrder,
      transitionOrder,
      i18nText,
      t,
    ],
  );

  return (
    <section className="admin-section" data-testid="order-board">
      <header
        className="section-head orders-section-head"
        data-testid="orders-header"
      >
        <div>
          <h1>{i18nText(title)}</h1>
          <p>{i18nText(description)}</p>
        </div>
        <div
          className="header-actions section-header-actions orders-header-actions"
          data-testid="orders-header-actions"
        >
          {tableAllowed && (
            <div
              className="view-tabs order-view-tabs"
              role="tablist"
              aria-label={i18nText("Вид заказов")}
            >
              <button
                type="button"
                role="tab"
                className={viewMode === "kanban" ? "active" : ""}
                aria-selected={viewMode === "kanban"}
                data-testid="orders-view-kanban"
                onClick={() => {
                  setRequestedView("kanban");
                  setPage(1);
                }}
              >
                {i18nText("Доска")}</button>
              <button
                type="button"
                role="tab"
                className={viewMode === "table" ? "active" : ""}
                aria-selected={viewMode === "table"}
                data-testid="orders-view-table"
                onClick={() => {
                  setRequestedView("table");
                  setPage(1);
                }}
              >
                {i18nText("Таблица")}</button>
            </div>
          )}
          {["OPERATOR", "ADMIN", "SUPER_ADMIN"].includes(role) && (
            <Link className="primary-button link-button" data-testid="assisted-order-open" to="/orders/new">
              {i18nText("+ Заказ по звонку")}</Link>
          )}
          <button
            className="secondary-button"
            data-testid="orders-refresh"
            type="button"
            onClick={() => void orders.refetch()}
          >
            {i18nText("Обновить")}</button>
        </div>
      </header>

      {canEditOrderingHours && <OrderingHoursSettings canEdit />}

      <div className="toolbar orders-toolbar">
        <label>
          <span>{i18nText("Период")}</span>
          <select
            data-testid="orders-period-filter"
            value={period}
            onChange={(event) => {
              setPeriod(event.target.value as OrderPeriod);
              setPage(1);
            }}
          >
            <option value="today">{i18nText("Сегодня")}</option>
            <option value="yesterday">{i18nText("Вчера")}</option>
            <option value="date">{i18nText("Выбрать дату")}</option>
            <option value="all">{i18nText("Вся история")}</option>
          </select>
        </label>
        {period === "date" && (
          <label>
            <span>{i18nText("Дата")}</span>
            <input
              type="date"
              data-testid="orders-date-filter"
              max={todayDateValue()}
              value={selectedDate}
              onChange={(event) => {
                setSelectedDate(event.target.value);
                setPage(1);
              }}
            />
          </label>
        )}
        {period !== "all" && (
          <div className="order-hour-filters" aria-label={i18nText("Фильтр по часам")}>
            <label>
              <span>{i18nText("С часа")}</span>
              <select
                data-testid="orders-hour-from-filter"
                value={startHour}
                onChange={(event) => {
                  const nextStart = Number(event.target.value);
                  setStartHour(nextStart);
                  if (nextStart >= endHour) {
                    setEndHour(Math.min(24, nextStart + 1));
                  }
                  setPage(1);
                }}
              >
                {hourOptions.slice(0, -1).map((hour) => (
                  <option value={hour} key={hour}>
                    {hourLabel(hour)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{i18nText("До часа")}</span>
              <select
                data-testid="orders-hour-to-filter"
                value={endHour}
                onChange={(event) => {
                  setEndHour(Number(event.target.value));
                  setPage(1);
                }}
              >
                {hourOptions
                  .filter((hour) => hour > startHour)
                  .map((hour) => (
                    <option value={hour} key={hour}>
                      {hourLabel(hour)}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        )}
        {!fixedStatus && viewMode === "table" && (
          <label>
            <span>{i18nText("Статус")}</span>
            <select
              data-testid="orders-status-filter"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as OrderStatus | "ALL");
                setPage(1);
              }}
            >
              <option value="ALL">{i18nText("Все статусы")}</option>
              {orderStatuses.map((value) => (
                <option value={value} key={value}>
                  {i18nText(statusLabels[value])}
                </option>
              ))}
            </select>
          </label>
        )}
        <form
          className="search-form"
          data-testid="orders-search-form"
          noValidate
          onSubmit={handleSearchSubmit(submitSearch)}
        >
          <label>
            <span>{i18nText("Поиск")}</span>
            <input
              data-testid="orders-search-input"
              {...registerSearch("search")}
              aria-invalid={Boolean(searchErrors.search)}
              placeholder={i18nText("№, телефон, имя или адрес")}
            />
            <FormFieldError message={i18nText(searchErrors.search?.message)} />
          </label>
          <button
            className="secondary-button"
            data-testid="orders-search-submit"
            type="submit"
          >
            {i18nText("Найти")}</button>
        </form>
      </div>

      {actionError && (
        <div className="inline-alert">{mutationMessage(actionError)}</div>
      )}

      <AsyncPanel
        pending={orders.isPending}
        error={orders.error}
        onRetry={() => void orders.refetch()}
      >
        <div
          className={
            viewMode === "table" ? "table-card" : "order-board-results"
          }
        >
          {viewMode === "kanban" ? (
            <OrderKanban
              orders={orders.data?.items ?? []}
              role={role}
              fixedStatus={fixedStatus}
              couriers={couriers.data ?? []}
              courierByOrder={courierByOrder}
              pending={pending}
              onCourierChange={(orderId, courierId) =>
                setCourierByOrder((current) => ({
                  ...current,
                  [orderId]: courierId,
                }))
              }
              onAssignCourier={(order, courierId) =>
                actions.assignCourier.mutate({
                  orderId: order.id,
                  courierId,
                  version: order.version,
                })
              }
              onConfirmPacking={(order, checkedItemIds, checkedGiftIds) =>
                actions.confirmPacking.mutate({
                  orderId: order.id,
                  checkedItemIds,
                  checkedGiftIds,
                  version: order.version,
                })
              }
              onTransition={transitionOrder}
              onPrintReceipt={setPrintOrder}
              onCancel={cancelOrder}
              onComplete={setCompletingOrder}
              onEditOrder={setEditingOrder}
              onEditDeliveryFee={setDeliveryFeeOrder}
              onOpenDetails={setSelectedOrderId}
            />
          ) : (
            <DataTable
              columns={columns}
              data={orders.data?.items ?? []}
              getRowId={(order) => order.id}
              empty={i18nText("Заказов по выбранным условиям нет")}
              label={i18nText("Список заказов")}
              minWidth={980}
              variant="orders"
            />
          )}
          <footer className="table-pagination">
            <span>
              {i18nText("Показано:")}{orders.data?.items.length ?? 0} {i18nText("из")}{" "}
              {orders.data?.total ?? 0} {i18nText("· страница")}{orders.data?.page ?? page}{" "}
              {i18nText("из")}{orders.data?.pages || 1}
            </span>
            <div>
              <button
                type="button"
                className="secondary-button compact"
                data-testid="orders-page-previous"
                disabled={page <= 1}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
              >
                {i18nText("Назад")}</button>
              <button
                type="button"
                className="secondary-button compact"
                data-testid="orders-page-next"
                disabled={page >= (orders.data?.pages ?? 1)}
                onClick={() => setPage((value) => value + 1)}
              >
                {i18nText("Далее")}</button>
            </div>
          </footer>
        </div>
      </AsyncPanel>
      {selectedOrderId && (
        <OrderDetailDialog
          orderId={selectedOrderId}
          onClose={() => setSelectedOrderId(null)}
        />
      )}
      {completionNotice && <p className="inline-alert" role="status" data-testid="order-complete-success">{i18nText(completionNotice)}</p>}
      {deliveryFeeSaved !== null && <p className="inline-success" role="status" data-testid="order-delivery-fee-success">{t("deliveryFee.saved", { number: deliveryFeeSaved })}</p>}
      {completingOrder && (
        <Suspense fallback={<div className="async-state">{i18nText("Открываем завершение…")}</div>}>
          <OrderCompleteDialog
            order={completingOrder}
            couriers={couriers.data ?? []}
            couriersPending={couriers.isPending}
            couriersError={couriers.error}
            onRetryCouriers={() => void couriers.refetch()}
            returnFocusTestId={`order-${viewMode}-complete-${completingOrder.id}`}
            onClose={() => setCompletingOrder(null)}
            onCompleted={() => setCompletionNotice(i18nText("Заказ №{p0} завершён. Причина сохранена, деньги учтены в смене.", { p0: completingOrder.number }))}
          />
        </Suspense>
      )}
      {printOrder && (
        <Suspense
          fallback={<div className="async-state">{i18nText("Открываем печать…")}</div>}
        >
          <ManualReceiptDialog
            order={printOrder}
            returnFocusTestId={`order-${viewMode}-print-${printOrder.id}`}
            onClose={() => setPrintOrder(null)}
          />
        </Suspense>
      )}
      {deliveryFeeOrder && (
        <Suspense fallback={null}>
          <OrderDeliveryFeeDialog
            order={deliveryFeeOrder}
            onClose={() => setDeliveryFeeOrder(null)}
            onSaved={() => setDeliveryFeeSaved(deliveryFeeOrder.number)}
          />
        </Suspense>
      )}
      {editingOrder && (
        <Suspense
          fallback={<div className="async-state">{i18nText("Открываем редактор…")}</div>}
        >
          {role === "ADMIN" || role === "SUPER_ADMIN" ? (
            <OrderAdminEditDialog
              order={editingOrder}
              couriers={couriers.data ?? []}
              onClose={() => setEditingOrder(null)}
            />
          ) : (
            <OrderCourierEditDialog
              order={editingOrder}
              couriers={couriers.data ?? []}
              onClose={() => setEditingOrder(null)}
            />
          )}
        </Suspense>
      )}
    </section>
  );
}
