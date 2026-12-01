import { useI18n } from "@/src/shared/i18n";
import {
  lazy,
  Suspense,
  type ComponentType,
  type LazyExoticComponent,
  type ReactNode,
} from "react";
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from "react-router";
import {
  AdminDashboard,
  adminNavigation,
  defaultAdminPathForRole,
  navigationForRole,
  type AdminNavigationItem,
  type AdminView,
} from "@/src/widgets/admin-dashboard";
import { useMyAdminPageAccess } from "@/src/entities/admin-page-access";
import { roleLabels } from "@/src/entities/order";
import { useSession } from "@/src/shared/auth";
import { AppProviders } from "../providers";

const adminRouteComponents = {
  // "Настройки" shows the contacts form and the app versions together; the
  // separate "Контакты" sidebar entry is hidden (its /contacts route remains).
  "app-versions": lazy(() =>
    Promise.all([
      import("@/src/widgets/contact-manager"),
      import("@/src/widgets/app-version-manager"),
    ]).then(([contacts, versions]) => ({
      default: function SettingsPage() {
        return (
          <div className="settings-workspace">
            <contacts.ContactManager />
            <versions.AppVersionManager />
          </div>
        );
      },
    })),
  ),
  orders: lazy(() =>
    import("@/src/widgets/order-board").then((module) => ({
      default: module.OrderBoard,
    })),
  ),
  map: lazy(() =>
    import("@/src/widgets/dispatch-map").then((module) => ({
      default: module.DispatchMap,
    })),
  ),
  branches: lazy(() =>
    import("@/src/widgets/branch-manager").then((module) => ({
      default: module.BranchManager,
    })),
  ),
  delivery: lazy(() =>
    import("@/src/widgets/delivery-manager").then((module) => ({
      default: module.DeliveryManager,
    })),
  ),
  catalog: lazy(() =>
    import("@/src/widgets/catalog-manager").then((module) => ({
      default: module.CatalogManager,
    })),
  ),
  marketing: lazy(() =>
    import("@/src/widgets/marketing-manager").then((module) => ({
      default: module.MarketingManager,
    })),
  ),
  notifications: lazy(() =>
    import("@/src/widgets/notification-manager").then((module) => ({
      default: module.NotificationManager,
    })),
  ),
  staff: lazy(() =>
    import("@/src/widgets/staff-manager").then((module) => ({
      default: module.StaffManager,
    })),
  ),
  contacts: lazy(() =>
    import("@/src/widgets/contact-manager").then((module) => ({
      default: module.ContactManager,
    })),
  ),
  "login-attempts": lazy(() =>
    import("@/src/widgets/login-attempt-manager").then((module) => ({
      default: module.LoginAttemptManager,
    })),
  ),
  "meal-config": lazy(() =>
    import("@/src/widgets/meal-config-calculator").then((module) => ({
      default: module.MealConfigCalculator,
    })),
  ),
  accounting: lazy(() =>
    import("@/src/widgets/accounting-dashboard").then((module) => ({
      default: module.AccountingDashboard,
    })),
  ),
  "drink-sales": lazy(() =>
    import("@/src/widgets/drink-sales-report").then((module) => ({
      default: module.DrinkSalesReport,
    })),
  ),
  analytics: lazy(() =>
    import("@/src/widgets/analytics-dashboard").then((module) => ({ default: module.AnalyticsDashboard })),
  ),
  access: lazy(() =>
    import("@/src/widgets/page-access-manager").then((module) => ({
      default: module.PageAccessManager,
    })),
  ),
} satisfies Record<AdminView, LazyExoticComponent<ComponentType>>;

const CourierTrackingScreen = lazy(() =>
  import("@/src/widgets/courier-tracking").then((module) => ({
    default: module.CourierTrackingScreen,
  })),
);

const AssistedOrderScreen = lazy(() => import("@/src/widgets/assisted-order"));
const phoneOrderNavigationItem = adminNavigation.find((item) => item.id === "phone-order");

function NewAssistedOrderRoute() {
  const navigate = useNavigate();
  const { session } = useSession();
  if (!session || !["OPERATOR", "ADMIN", "SUPER_ADMIN"].includes(session.user.role)) {
    return <Navigate replace to="/orders" />;
  }
  return <AssistedOrderScreen onClose={() => navigate("/orders")} />;
}

function RouteFallback() {
  const { translateMessage: i18nText } = useI18n();
  return (
    <main className="login-page" data-testid="app-route-loading">
      {i18nText("Загружаем защищённую админку…")}</main>
  );
}

function NotFound() {
  const { translateMessage: i18nText } = useI18n();
  return (
    <main className="login-page" data-testid="app-not-found">
      <section className="access-card">
        <h1>{i18nText("Страница не найдена")}</h1>
        <p>{i18nText("Проверьте адрес или вернитесь в центр управления.")}</p>
        <Link
          className="primary-button link-button"
          data-testid="app-not-found-home"
          to="/"
        >
          {i18nText("Открыть центр управления")}</Link>
      </section>
    </main>
  );
}

function PageAccessLoadError() {
  const { translateMessage: i18nText } = useI18n();
  const pageAccess = useMyAdminPageAccess();
  const { logout } = useSession();
  return (
    <main className="login-page" data-testid="admin-page-access-error">
      <section className="access-card">
        <h1>{i18nText("Не удалось проверить доступ")}</h1>
        <p>{i18nText("Рабочие страницы закрыты до загрузки серверной матрицы прав.")}</p>
        <button
          className="primary-button"
          type="button"
          onClick={() => void pageAccess.refetch()}
        >
          {i18nText("Повторить")}</button>
        <button
          className="secondary-button"
          type="button"
          onClick={() => void logout()}
        >
          {i18nText("Выйти")}</button>
      </section>
    </main>
  );
}

function NoPageAccess() {
  const { translateMessage: i18nText } = useI18n();
  const { session, ready, logout } = useSession();
  if (!ready) return <RouteFallback />;
  if (!session) return <Navigate replace to="/" />;
  return (
    <main className="login-page" data-testid="admin-no-page-access">
      <section className="access-card">
        <h1>{i18nText("Нет доступных рабочих страниц")}</h1>
        <p>
          {i18nText("Главный администратор не выдал роли «")}{i18nText(roleLabels[session.user.role])}{i18nText("» ни одной рабочей страницы.")}</p>
        <button
          className="secondary-button"
          type="button"
          onClick={() => void logout()}
        >
          {i18nText("Выйти")}</button>
      </section>
    </main>
  );
}

function CourierRoute() {
  const { session, ready } = useSession();
  const pageAccess = useMyAdminPageAccess();
  if (!ready) return <RouteFallback />;
  if (!session || session.user.role !== "COURIER") {
    return <CourierTrackingScreen />;
  }
  if (pageAccess.isPending) return <RouteFallback />;
  if (pageAccess.isError || !pageAccess.data) return <PageAccessLoadError />;
  if (!pageAccess.data.allowedPages.includes("COURIER_WORKSPACE")) {
    return <Navigate replace to="/access-denied" />;
  }
  return <CourierTrackingScreen />;
}

function RoleProtectedView({
  navigationItem,
  children,
}: {
  navigationItem: AdminNavigationItem;
  children: ReactNode;
}) {
  const { session, ready } = useSession();
  const pageAccess = useMyAdminPageAccess();

  if (!ready) return <RouteFallback />;
  if (!session) return <Navigate replace to="/orders" />;
  if (pageAccess.isPending) return <RouteFallback />;
  if (pageAccess.isError || !pageAccess.data) return <PageAccessLoadError />;
  const allowedNavigation = navigationForRole(
    session.user.role,
    pageAccess.data.allowedPages,
  );
  if (!allowedNavigation.some(({ id }) => id === navigationItem.id)) {
    return (
      <Navigate
        replace
        to={defaultAdminPathForRole(
          session.user.role,
          pageAccess.data.allowedPages,
        )}
      />
    );
  }

  return children;
}

function RootRedirect() {
  const { session, ready } = useSession();
  const pageAccess = useMyAdminPageAccess();
  if (!ready) return <RouteFallback />;
  if (session && pageAccess.isPending) {
    return <RouteFallback />;
  }
  if (session && (pageAccess.isError || !pageAccess.data)) {
    return <PageAccessLoadError />;
  }
  const allowedPages = pageAccess.data?.allowedPages;
  const adminNavigationItems = session
    ? navigationForRole(session.user.role, allowedPages).filter(
        (item) => item.page !== null,
      )
    : [];
  return (
    <Navigate
      replace
      to={
        session?.user.role === "COURIER" && adminNavigationItems.length === 0
          ? allowedPages?.includes("COURIER_WORKSPACE")
            ? "/courier"
            : "/access-denied"
          : session
            ? defaultAdminPathForRole(session.user.role, allowedPages)
            : "/orders"
      }
    />
  );
}

function AdminRoutes() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/courier" element={<CourierRoute />} />
      <Route path="/access-denied" element={<NoPageAccess />} />
      {phoneOrderNavigationItem && (
        <Route
          path="/orders/new"
          element={
            <RoleProtectedView navigationItem={phoneOrderNavigationItem}>
              <NewAssistedOrderRoute />
            </RoleProtectedView>
          }
        />
      )}
      <Route element={<AdminDashboard />}>
        {adminNavigation.map((navigationItem) => {
          if (navigationItem.id === "phone-order") return null;
          const Component = adminRouteComponents[navigationItem.id];
          return (
            <Route
              key={navigationItem.id}
              path={navigationItem.path}
              element={
                <RoleProtectedView navigationItem={navigationItem}>
                  <Component />
                </RoleProtectedView>
              }
            />
          );
        })}
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

export function App() {
  return (
    <AppProviders>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <AdminRoutes />
        </Suspense>
      </BrowserRouter>
    </AppProviders>
  );
}
