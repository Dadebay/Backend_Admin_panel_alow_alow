import { useI18n, presentationLocale } from "@/src/shared/i18n";
import type { components } from "@alowalow/api-contract";
import { useState } from "react";
import { useSession } from "@/src/shared/auth";
import { useReceiptQueue } from "../api/use-receipt-queue";
import { useReceiptPrinting } from "../api/use-receipt-printing";
import "./receipt-queue.css";

const labels: Record<
  components["schemas"]["ReceiptTaskResponseDto"]["status"],
  string
> = {
  PENDING: "Ожидает отправки",
  PROCESSING: "Отправляется",
  DELIVERED: "Передан аппарату",
  FAILED: "Требуется настройка",
  UNCERTAIN: "Проверьте бумажный чек",
  CANCELLED: "Отменён",
};
export function ReceiptQueue() {
  const { translateMessage: i18nText } = useI18n();
  const [historyOpen, setHistoryOpen] = useState(false);
  const { session } = useSession();
  const canCancel = session?.user.role === "ADMIN" || session?.user.role === "SUPER_ADMIN";
  const { queue, history, agent, worker, retry, cancel, directMode } =
    useReceiptQueue(historyOpen);
  const reprint = useReceiptPrinting();
  const failure = retry.error ?? cancel.error ?? reprint.error;
  return (
    <details className="receipt-queue" data-testid="receipt-queue">
      <summary data-testid="receipt-queue-toggle">
        {i18nText("Печать:")}{" "}
        {queue.isError
          ? i18nText("нет связи с сервером")
          : queue.isPending
            ? i18nText("проверяем очередь…")
            : i18nText("{p0} в очереди", { p0: queue.data.pending })}
        {Boolean(queue.data?.needsAttention) &&
          i18nText(" · проверить: {p0}", { p0: queue.data?.needsAttention })}
      </summary>
      <div className="receipt-queue-content">
        <p role="status" data-testid="receipt-queue-agent-status">
          {directMode
            ? i18nText("Программа печати получает чеки напрямую через API. Сайт можно закрыть.")
            : agent.isError
              ? i18nText("Нет связи с программой печати или требуется её обновление. Очередь сохранена на сервере.")
              : worker.isPending
                ? i18nText("Передаём чек аппаратам…")
                : worker.isError
                  ? i18nText("Связь прервалась. Сохранённое задание будет проверено повторно.")
                  : i18nText("Оставьте сайт и программу печати открытыми. После восстановления связи очередь продолжится автоматически.")}
        </p>
        {queue.isError && (
          <button
            type="button"
            data-testid="receipt-queue-refresh"
            onClick={() => void queue.refetch()}
          >
            {i18nText("Обновить очередь")}</button>
        )}
        {queue.data?.items.length === 0 && <p>{i18nText("Неотправленных чеков нет.")}</p>}
        {queue.data?.items.map((task) => (
          <div
            className="receipt-queue-item"
            key={task.id}
            data-testid={`receipt-queue-item-${task.id}`}
          >
            <strong>
              #{task.orderNumber} ·{" "}
              {task.documentType === "CANCELLATION" ? i18nText("Отмена") : i18nText("Заказ")}
            </strong>
            <span>
              {i18nText(labels[task.status])} {i18nText("· попыток:")}{task.attempts}
            </span>
            {task.itemNames.length > 0 && (
              <small>{i18nText("Блюда:")}{task.itemNames.join(", ")}</small>
            )}
            {!directMode &&
              task.stationId &&
              task.stationId !== agent.data?.agentId && (
                <small>
                  {i18nText("Ожидает программу на компьютере, который начал отправку.")}</small>
              )}
            {task.lastError === "NO_PRINTERS" && (
              <small>{i18nText("Укажите аппарат в настройках и создайте новый чек.")}</small>
            )}
            {task.status === "PENDING" &&
              new Date(task.nextAttemptAt).getTime() <= queue.dataUpdatedAt && (
                <button
                  type="button"
                  disabled={retry.isPending}
                  data-testid={`receipt-queue-retry-${task.id}`}
                  onClick={() => retry.mutate(task.id)}
                >
                  {i18nText("Проверить снова")}</button>
              )}
            {task.status === "PENDING" &&
              new Date(task.nextAttemptAt).getTime() > queue.dataUpdatedAt && (
                <small>
                  {i18nText("Запланировано на")}{" "}
                  {new Date(task.nextAttemptAt).toLocaleString(presentationLocale())}
                </small>
              )}
            {canCancel && task.status === "PENDING" && (
              <button
                type="button"
                className="danger-button"
                disabled={cancel.isPending}
                data-testid={`receipt-queue-cancel-${task.id}`}
                onClick={() => {
                  if (window.confirm(i18nText("Отменить этот ожидающий чек? Уже переданный аппарату чек отменить нельзя.")))
                    cancel.mutate(task.id);
                }}
              >
                {i18nText("Отменить чек")}</button>
            )}
            {(task.status === "UNCERTAIN" || task.status === "FAILED") && (
              <>
                {task.status === "UNCERTAIN" && (
                  <small>
                    {i18nText("Автоповтор остановлен: чек мог уже выйти. Сначала проверьте аппарат.")}</small>
                )}
                <button
                  type="button"
                  disabled={reprint.isPending}
                  data-testid={`receipt-queue-reprint-${task.id}`}
                  onClick={() => {
                    if (
                      window.confirm(
                        i18nText("Создать новый чек? Уже вышедшие копии напечатаются повторно. Проверьте бумагу перед продолжением."),
                      )
                    )
                      reprint.mutate(task.orderId);
                  }}
                >
                  {i18nText("Создать новый чек")}</button>
              </>
            )}
          </div>
        ))}
        {(queue.data?.items.length ?? 0) >= 50 && (
          <small>
            {i18nText("Показаны первые 50 заданий. Остальные сохранены в очереди.")}</small>
        )}
        {reprint.isSuccess && (
          <p role="status">{i18nText("Новый чек добавлен в очередь.")}</p>
        )}
        {cancel.isSuccess && (
          <p role="status">{i18nText("Ожидающий чек отменён.")}</p>
        )}
        <details
          data-testid="receipt-queue-history"
          onToggle={(event) => setHistoryOpen(event.currentTarget.open)}
        >
          <summary data-testid="receipt-queue-history-toggle">
            {i18nText("Журнал печати")}</summary>
          {history.isPending && <p>{i18nText("Загружаем журнал…")}</p>}
          {history.isError && (
            <button
              type="button"
              data-testid="receipt-queue-history-retry"
              onClick={() => void history.refetch()}
            >
              {i18nText("Повторить загрузку")}</button>
          )}
          {history.data?.items.map((task) => (
            <div className="receipt-queue-item" key={task.id}>
              <strong>
                #{task.orderNumber} ·{" "}
                {task.documentType === "CANCELLATION"
                  ? i18nText("Отмена заказа")
                  : i18nText("Заказ")}
              </strong>
              <span>
                {i18nText(labels[task.status])} ·{" "}
                {new Date(task.createdAt).toLocaleString(presentationLocale())}
              </span>
              <small>
                {i18nText("Отправить после:")}{" "}
                {new Date(task.nextAttemptAt).toLocaleString(presentationLocale())} {i18nText("· попыток:")}{task.attempts}
              </small>
              {task.lastError && <small>{i18nText("Код:")}{task.lastError}</small>}
            </div>
          ))}
        </details>
        {failure && <p role="alert">{i18nText(failure.message)}</p>}
      </div>
    </details>
  );
}
