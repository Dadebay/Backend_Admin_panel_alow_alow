import { useState } from "react";
import { useSearchParams } from "react-router";
import { useNotificationCampaigns, type NotificationCampaign } from "@/src/entities/notification";
import { useNotificationActions } from "@/src/features/notification-management";
import { useI18n } from "@/src/shared/i18n";
import { AsyncPanel } from "@/src/shared/ui";
import { NotificationComposer } from "./notification-composer";
import { NotificationHistoryCard } from "./notification-history-card";
import { NotificationIcon } from "./notification-icons";
import "./notification-manager.css";
import type { NotificationFormInput } from "../model/notification-form";

export function NotificationManager() {
  const { t, translateMessage } = useI18n();
  const [params, setParams] = useSearchParams();
  const requestedPage = Number(params.get("page") ?? 1);
  const page = Number.isInteger(requestedPage) && requestedPage >= 1 && requestedPage <= 100000 ? requestedPage : 1;
  const [showComposer, setShowComposer] = useState(false);
  const [composerSeed, setComposerSeed] = useState<{ id: string; values: NotificationFormInput } | null>(null);
  const campaigns = useNotificationCampaigns(page);
  const actions = useNotificationActions();
  const changePage = (value: number) => setParams((previous) => {
    const next = new URLSearchParams(previous);
    if (value > 1) next.set("page", String(value)); else next.delete("page");
    return next;
  }, { preventScrollReset: true });
  const openComposer = () => { actions.create.reset(); setShowComposer(true); };
  const resend = (campaign: NotificationCampaign) => {
    setComposerSeed({ id: crypto.randomUUID(), values: { title: campaign.title, body: campaign.body, deepLink: campaign.deepLink ?? "", audience: campaign.audience } });
    actions.create.reset();
    setShowComposer(true);
  };
  return <section className="admin-section notification-section" data-testid="notification-manager">
    <header className="section-head" data-testid="notification-header"><div><h1>{t("notification.title")}</h1><p>{t("notification.subtitle")}</p></div><div className="header-actions section-header-actions">
      <button className="secondary-button" type="button" disabled={campaigns.isFetching} onClick={() => void campaigns.refetch()} data-testid="notification-refresh"><NotificationIcon kind="refresh"/>{t("notification.refresh")}</button>
      <button className="primary-button" data-testid="notification-form-open" type="button" onClick={openComposer}><NotificationIcon kind="plus"/>{t("notification.new")}</button>
    </div></header>
    <NotificationComposer key={composerSeed?.id ?? "new"} initialValues={composerSeed?.values} open={showComposer} create={actions.create} onClose={() => setShowComposer(false)} onCreated={() => { changePage(1); setShowComposer(false); setComposerSeed(null); }}/>
    {actions.create.isSuccess && <div className="inline-success notification-success" role="status" data-testid="notification-success">{t("notification.created", { title: actions.create.data.title })}</div>}
    {actions.retry.error && <div className="inline-alert" role="alert">{translateMessage(actions.retry.error.message)}</div>}
    <section className="notification-history" aria-labelledby="notification-history-title">
      <header className="notification-history-heading"><div><h2 id="notification-history-title">{t("notification.history")}</h2><span>{t("notification.total", { count: campaigns.data?.total ?? 0 })}</span></div></header>
      <AsyncPanel pending={campaigns.isPending} error={campaigns.error} onRetry={() => void campaigns.refetch()}>
        {campaigns.data?.items.length ? <div className="notification-history-list" aria-label={t("notification.history")}>{campaigns.data.items.map((campaign) => <NotificationHistoryCard key={campaign.id} campaign={campaign} isRetryPending={actions.retry.isPending} onRetry={() => actions.retry.mutate(campaign.id)} onResend={() => resend(campaign)}/>)}</div> : <div className="notification-history-empty"><span><NotificationIcon/></span><h3>{t("notification.emptyTitle")}</h3><p>{t("notification.emptyBody")}</p><button type="button" className="primary-button" onClick={openComposer}><NotificationIcon kind="plus"/>{t("notification.new")}</button></div>}
        {(campaigns.data?.pages ?? 0) > 1 && <div className="notification-pagination"><span>{t("notification.page", { page, pages: campaigns.data?.pages ?? 1 })}</span><div><button className="secondary-button compact" data-testid="notification-page-previous" disabled={page === 1 || campaigns.isFetching} type="button" onClick={() => changePage(page - 1)}>{t("notification.previous")}</button><button className="secondary-button compact" data-testid="notification-page-next" disabled={page >= (campaigns.data?.pages ?? 1) || campaigns.isFetching} type="button" onClick={() => changePage(page + 1)}>{t("notification.next")}</button></div></div>}
      </AsyncPanel>
    </section>
  </section>;
}
