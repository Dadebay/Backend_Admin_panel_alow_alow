import { useI18n } from "@/src/shared/i18n";
import { lazy, Suspense } from "react";
import { CourierLocationSharing } from "@/src/features/courier-location-sharing";
import { OtpLoginCard } from "@/src/features/otp-login";
import { useSession } from "@/src/shared/auth";
import { BrandLogo } from "@/src/shared/ui";

const OrderBoard = lazy(() =>
  import("@/src/widgets/order-board").then((module) => ({
    default: module.OrderBoard,
  })),
);

export function CourierTrackingScreen() {
  const { translateMessage: i18nText } = useI18n();
  const { session, ready, logout } = useSession();

  if (!ready) {
    return (
      <main className="courier-screen" data-testid="courier-session-loading">
        {i18nText("Проверяем сессию…")}</main>
    );
  }

  return (
    <main className="courier-screen" data-testid="courier-screen">
      <header className="courier-screen-head">
        <a className="brand" data-testid="courier-home-link" href="/">
          <BrandLogo />
          <span>
            <strong>A7-tagam</strong>
            <small>{i18nText("courier")}</small>
          </span>
        </a>
        {session && (
          <button className="text-button" onClick={() => void logout()}>
            {i18nText("Выйти")}</button>
        )}
      </header>
      {!session ? (
        <OtpLoginCard
          title={i18nText("Вход курьера")}
          description={i18nText("Авторизуйтесь по рабочему номеру телефона.")}
        />
      ) : session.user.role !== "COURIER" ? (
        <section className="courier-sharing-card">
          <h1>{i18nText("Это экран курьера")}</h1>
          <p>
            {i18nText("Текущая роль —")}{session.user.role}{i18nText(". Передавать GPS может только сотрудник с ролью COURIER.")}</p>
          <a
            className="secondary-button"
            data-testid="courier-back-admin"
            href="/"
          >
            {i18nText("Вернуться в админку")}</a>
        </section>
      ) : (
        <>
          <div className="courier-welcome">
            <span>{i18nText("Смена доставки")}</span>
            <h1>
              {session.user.firstName
                ? i18nText("Здравствуйте, {p0}", { p0: session.user.firstName })
                : i18nText("Здравствуйте")}
            </h1>
            <p>
              {i18nText("Включите геолокацию, чтобы оператор видел ваше положение и маршруты активных заказов.")}</p>
          </div>
          <CourierLocationSharing />
          <Suspense
            fallback={<div className="async-state">{i18nText("Загружаем доставки…")}</div>}
          >
            <OrderBoard
              defaultView="kanban"
              title={i18nText("Мои доставки")}
              description={i18nText("Назначенные вам заказы и действия текущего этапа доставки.")}
            />
          </Suspense>
        </>
      )}
    </main>
  );
}
