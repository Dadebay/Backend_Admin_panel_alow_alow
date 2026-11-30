import { useState } from "react";
import type { NotificationCampaign, NotificationCampaignStatus } from "@/src/entities/notification";
import { presentationLocale, useI18n } from "@/src/shared/i18n";
import { NotificationIcon } from "./notification-icons";

const statusTone = { PENDING: "pending", SENDING: "sending", SENT: "sent", PARTIAL: "partial", FAILED: "failed" } satisfies Record<NotificationCampaignStatus, string>;

export function NotificationHistoryCard({ campaign, isRetryPending, onRetry, onResend }: {
  campaign: NotificationCampaign; isRetryPending: boolean; onRetry: () => void; onResend: () => void;
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const canExpand = campaign.body.length > 150 || campaign.body.includes("\n");
  const isTopic = campaign.audience === "ALL_APP_INSTALLATIONS";
  const canRetry = campaign.status === "FAILED" || campaign.status === "PARTIAL";
  const active = campaign.status === "PENDING" || campaign.status === "SENDING";
  const creator = [campaign.createdBy.firstName, campaign.createdBy.lastName].filter(Boolean).join(" ") || campaign.createdBy.phone;
  const date = new Intl.DateTimeFormat(presentationLocale(), { timeZone: "Asia/Ashgabat", dateStyle: "medium", timeStyle: "short" }).format(new Date(campaign.createdAt));
  const number = (value: number | null) => value === null ? "—" : new Intl.NumberFormat(presentationLocale()).format(value);
  return <article className="notification-history-card" data-testid={`notification-history-card-${campaign.id}`}>
    <header className="notification-history-card-head">
      <span className="notification-card-audience"><NotificationIcon kind={isTopic ? "devices" : "people"}/>{t(isTopic ? "notification.everyoneDetail" : "notification.customers")}</span>
      <span className={`notification-status notification-status--${statusTone[campaign.status]}`}><i/>{t(isTopic && campaign.status === "SENT" ? "notification.topicAccepted" : `notification.status.${campaign.status}`)}</span>
    </header>
    <div className="notification-history-message">
      <h3 translate="no">{campaign.title}</h3>
      <p id={`notification-message-${campaign.id}`} className={expanded || !canExpand ? "is-expanded" : undefined} translate="no">{campaign.body}</p>
      {canExpand && <button type="button" className="notification-expand" aria-expanded={expanded} aria-controls={`notification-message-${campaign.id}`} onClick={() => setExpanded(!expanded)}>{t(expanded ? "notification.collapse" : "notification.expand")}</button>}
      {campaign.deepLink && <code className="notification-card-link" title={campaign.deepLink}>{campaign.deepLink}</code>}
    </div>
    {isTopic ? <div className="notification-topic-result"><NotificationIcon kind="devices"/><div><strong>{t("notification.noCounts")}</strong><p>{t("notification.topicDeliveryNote")}</p></div></div> : <dl className="notification-history-metrics">
      <div><dt>{t("notification.target")}</dt><dd>{number(campaign.intendedUserCount)}</dd><small>{t("notification.devices", { count: number(campaign.deviceCount) })}</small></div>
      <div><dt>{t("notification.sent")}</dt><dd>{number(campaign.sentCount)}</dd></div>
      <div className={(campaign.failedCount ?? 0) > 0 ? "has-errors" : undefined}><dt>{t("notification.failed")}</dt><dd>{number(campaign.failedCount)}</dd></div>
    </dl>}
    <footer className="notification-history-card-footer"><div><time dateTime={campaign.createdAt}>{date}</time><span translate="no">{creator}</span></div>
      {active ? <small>{t("notification.pendingNote")}</small> : <div className="notification-card-actions"><button type="button" className="secondary-button compact" data-testid={`notification-resend-${campaign.id}`} title={t("notification.resendHint")} disabled={isRetryPending} onClick={onResend}><NotificationIcon kind="send"/>{t("notification.resend")}</button>{canRetry && <button type="button" className="secondary-button compact" data-testid={`notification-retry-${campaign.id}`} disabled={isRetryPending} onClick={onRetry}><NotificationIcon kind="refresh"/>{t(isRetryPending ? "notification.retrying" : "notification.retry")}</button>}</div>}
    </footer>
    {isTopic && canRetry && <p className="notification-retry-note">{t("notification.retryNote")}</p>}
  </article>;
}
