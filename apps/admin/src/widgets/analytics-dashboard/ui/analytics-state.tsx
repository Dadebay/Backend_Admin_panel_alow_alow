import type { ReactNode } from "react";
import { ApiError } from "@/src/shared/api/api-client";
import { useI18n } from "@/src/shared/i18n";

export function AnalyticsState({
  pending,
  error,
  retry,
  children,
}: {
  pending: boolean;
  error: Error | null;
  retry: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  if (pending)
    return (
      <div className="async-state" role="status">
        {t("shell.sectionLoading")}
      </div>
    );
  if (error)
    return (
      <div
        className="async-state error"
        role="alert"
        data-testid="analytics-error"
      >
        <p>
          {t(
            error instanceof ApiError && error.status === 403
              ? "analytics.noAccess"
              : error instanceof ApiError && error.status === 404
                ? "analytics.notReleased"
                : "analytics.loadError",
          )}
        </p>
        <button type="button" className="secondary-button" onClick={retry}>
          {t("analytics.retry")}
        </button>
      </div>
    );
  return children;
}
