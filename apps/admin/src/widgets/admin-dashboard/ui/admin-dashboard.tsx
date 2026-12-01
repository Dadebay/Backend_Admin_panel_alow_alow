import { ReceiptQueue } from "@/src/features/receipt-printing";
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { useMyAdminPageAccess } from "@/src/entities/admin-page-access";
import {
  canReceiveNewOrderAlerts,
  NewOrderAlert,
} from "@/src/features/new-order-alert";
import { OtpLoginCard } from "@/src/features/otp-login";
import { canAccessAdminPortal, useSession } from "@/src/shared/auth";
import { BrandLogo } from "@/src/shared/ui";
import { LanguageSwitcher, useI18n, type MessageKey } from "@/src/shared/i18n";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
} from "@hugeicons/core-free-icons";
import {
  defaultAdminPathForRole,
  navigationForRole,
  type AdminNavIconName,
} from "../model/admin-navigation";

const InventoryNotifications = lazy(() => import("@/src/features/inventory-notifications").then((module) => ({ default: module.InventoryNotifications })));

function NavIcon({ name }: { name: AdminNavIconName }) {
  const paths: Record<AdminNavIconName, ReactNode> = {
    "meal-config": <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 8h10M7 12h8M7 16h6" /><path d="m16 12-1-1v3z" /></>,
    "app-versions": <><rect x="6" y="2" width="12" height="20" rx="3" /><path d="M10 18h4M12 6v7m-3-3 3 3 3-3" /></>,
    orders: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 3h6v3H9zM9 11h6M9 15h4" /></>,
    "phone-order": <><path d="M5 3h4l2 5-2 2a15 15 0 0 0 5 5l2-2 5 2v4a2 2 0 0 1-2 2C10.2 21 3 13.8 3 5a2 2 0 0 1 2-2z" /></>,
    map: <><path d="m9 18-6 3V6l6-3 6 3 6-3v15l-6 3zM9 3v15M15 6v15" /></>,
    branches: <><path d="M4 21V5l8-3 8 3v16M8 21v-5h8v5M8 8h.01M12 8h.01M16 8h.01M8 12h.01M12 12h.01M16 12h.01" /></>,
    delivery: <><path d="M3 7h11v10H3zM14 10h4l3 3v4h-7z" /><circle cx="7" cy="18" r="2" /><circle cx="18" cy="18" r="2" /></>,
    catalog: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5zM4 5.5v16M8 7h8M8 11h8" /></>,
    marketing: <><path d="m3 11 16-6v14L3 13zM3 13v5a3 3 0 0 0 3 3h1l1-7M19 9c1.5.6 2 1.5 2 3s-.5 2.4-2 3" /></>,
    notifications: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></>,
    staff: <><circle cx="9" cy="8" r="3" /><path d="M3 21v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M21 21v-2a6 6 0 0 0-4-5.65" /></>,
    contacts: <><path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v5H5a1 1 0 0 1-1-1zM20 14h-3v5h2a1 1 0 0 0 1-1zM17 19c0 2-2 3-5 3h-2" /></>,
    "login-attempts": <><path d="M12 3a9 9 0 1 0 9 9" /><path d="M12 7v5l3 2M15 3h6v6" /></>,
    accounting: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 9h10M7 13h4M15 13h2M7 17h10" /></>,
    "drink-sales": <><path d="M6 3h12l-1.4 16.2a2 2 0 0 1-2 1.8H9.4a2 2 0 0 1-2-1.8zM6.6 9h10.8M13 3l1.5-2" /></>,
    analytics: <><path d="M3 3v18h18M7 16v-4M12 16V7M17 16v-7" /></>,
    access: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M8 10h8M8 14h5" /><circle cx="17" cy="14" r="2" /></>,
  };

  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">
      {paths[name]}
    </svg>
  );
}

function initials(firstName: string | null, lastName: string | null) {
  const value = `${firstName?.[0] ?? ""}${lastName?.[0] ?? ""}`;
  return value || "A7";
}

const SIDEBAR_COLLAPSED_KEY = "admin:sidebar-collapsed";

export function AdminDashboard() {
  const { translateMessage: i18nText } = useI18n();
  const { session, ready, logout } = useSession();
  const { t } = useI18n();
  const pageAccess = useMyAdminPageAccess();
  const [isNavigationOpen, setIsNavigationOpen] = useState(false);
  // Genis ekranda kenar cubugu daraltilabilir; secim cihazda kalsin.
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
    } catch {
      return false;
    }
  });
  const navigationToggleRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    try {
      localStorage.setItem(
        SIDEBAR_COLLAPSED_KEY,
        isSidebarCollapsed ? "1" : "0",
      );
    } catch {
      // Private mode: tercih sadece bu oturumda gecerli olur.
    }
  }, [isSidebarCollapsed]);

  const closeNavigation = useCallback((restoreFocus = false) => {
    setIsNavigationOpen(false);
    if (restoreFocus) {
      window.requestAnimationFrame(() => navigationToggleRef.current?.focus());
    }
  }, []);

  const openOrders = useCallback(() => {
    void navigate("/orders");
    setIsNavigationOpen(false);
  }, [navigate]);

  useEffect(() => {
    if (!isNavigationOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeNavigation(true);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [closeNavigation, isNavigationOpen]);

  if (!ready) {
    return (
      <main className="login-page" data-testid="admin-session-loading">
        {t("shell.sessionLoading")}
      </main>
    );
  }

  if (!session) {
    return (
      <main className="login-page" data-testid="admin-login">
        <div className="login-brand">
          <BrandLogo className="brand-logo brand-logo--login" />
          <div>
            <h1>{i18nText("A7-tagam Operations")}</h1>
            <p>{t("shell.brandSubtitle")}</p>
          </div>
        </div>
        <OtpLoginCard
          title={t("shell.loginTitle")}
          description={t("shell.loginDescription")}
        />
        <LanguageSwitcher className="language-switcher--login" />
      </main>
    );
  }

  if (!canAccessAdminPortal(session.user.role)) {
    return (
      <main className="login-page" data-testid="admin-access-denied">
        <div className="access-card">
          <h1>{t("shell.noAccessTitle")}</h1>
          <p>
            {t("shell.noAccessBody", {
              role: t(`role.${session.user.role}` as MessageKey),
            })}
          </p>
          {session.user.role === "COURIER" && (
            <Link
              className="primary-button link-button"
              data-testid="admin-open-courier-screen"
              to="/courier"
            >
              {t("shell.openCourier")}
            </Link>
          )}
          <button
            type="button"
            className="secondary-button"
            onClick={() => void logout()}
          >
            {t("shell.logout")}
          </button>
        </div>
      </main>
    );
  }

  if (pageAccess.isPending) {
    return (
      <main className="login-page" data-testid="admin-page-access-loading">
        {t("shell.permsLoading")}
      </main>
    );
  }

  if (pageAccess.isError || !pageAccess.data) {
    return (
      <main className="login-page" data-testid="admin-page-access-error">
        <section className="access-card">
          <h1>{t("shell.permsErrorTitle")}</h1>
          <p>{t("shell.permsErrorBody")}</p>
          <button
            className="primary-button"
            type="button"
            onClick={() => void pageAccess.refetch()}
          >
            {t("shell.retry")}
          </button>
          <button
            className="secondary-button"
            type="button"
            onClick={() => void logout()}
          >
            {t("shell.logout")}
          </button>
        </section>
      </main>
    );
  }

  const allowedNav = navigationForRole(
    session.user.role,
    pageAccess.data.allowedPages,
  );
  // Contacts live inside "Настройки"; keep the separate entry only for someone
  // who can open contacts but not settings.
  const mergedNav = allowedNav.some((item) => item.id === "app-versions")
    ? allowedNav.filter((item) => item.id !== "contacts")
    : allowedNav;
  // Sidebar only: the phone-order, branches and meal-config links are hidden (their pages
  // and the "new order" button on the orders board still work) and login attempts sit at
  // the very bottom, under Settings.
  const visibleNav = [
    ...mergedNav.filter(
      (item) =>
        item.id !== "phone-order" &&
        item.id !== "branches" &&
        item.id !== "meal-config" &&
        item.id !== "login-attempts",
    ),
    ...mergedNav.filter((item) => item.id === "login-attempts"),
  ];
  const homePath = defaultAdminPathForRole(
    session.user.role,
    pageAccess.data.allowedPages,
  );
  const canOpenOrders = pageAccess.data.allowedPages.includes("ORDERS");
  const canOpenInventory = pageAccess.data.allowedPages.includes("MEAL_CONFIG");
  const userName =
    [session.user.firstName, session.user.lastName].filter(Boolean).join(" ") ||
    session.user.phone;

  return (
    <div
      className={`app-shell integrated-shell${
        isSidebarCollapsed ? " sidebar-collapsed" : ""
      }`}
      data-testid="admin-dashboard"
    >
      {isNavigationOpen && (
        <button
          type="button"
          className="drawer-scrim"
          data-testid="admin-navigation-scrim"
          aria-label={t("shell.closeMenu")}
          onClick={() => closeNavigation(true)}
        />
      )}
      <aside
        id="admin-navigation"
        className={`sidebar ${isNavigationOpen ? "drawer-open" : ""}`}
        data-testid="admin-navigation"
        aria-label={t("shell.mainNav")}
      >
        <div className="sidebar-head">
          <Link
            className="brand"
            data-testid="admin-brand-home"
            to={homePath}
            onClick={() => closeNavigation()}
          >
            <BrandLogo />
            <span>
              <strong>A7-tagam</strong>
              <small>{i18nText("Operations")}</small>
            </span>
          </Link>
          <button
            type="button"
            className="sidebar-close"
            data-testid="admin-navigation-close"
            aria-label={t("shell.closeSidebar")}
            onClick={() => closeNavigation(true)}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="2"
            >
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <p className="nav-caption">{t("shell.navCaption")}</p>
        <nav className="main-nav" aria-label={t("shell.sections")}>
          {visibleNav.map((item) => (
            <NavLink
              key={item.id}
              className={({ isActive }) => (isActive ? "active" : undefined)}
              aria-label={t(`nav.${item.id}` as MessageKey)}
              title={t(`nav.${item.id}` as MessageKey)}
              data-testid={`admin-nav-${item.id}`}
              data-nav-action={item.id === "phone-order" ? "primary" : undefined}
              end
              to={item.path}
              onClick={() => closeNavigation()}
            >
              <span className="nav-icon"><NavIcon name={item.icon} /></span>
              <span className="nav-label">{t(`nav.${item.id}` as MessageKey)}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-controls">
        <div className="sidebar-language">
          <LanguageSwitcher />
        </div>
        <div className="sidebar-foot">
          <button
            type="button"
            className="sidebar-collapse"
            data-testid="admin-navigation-collapse"
            aria-controls="admin-navigation"
            aria-expanded={!isSidebarCollapsed}
            aria-label={
              isSidebarCollapsed ? t("shell.expandMenu") : t("shell.collapseMenu")
            }
            title={
              isSidebarCollapsed ? t("shell.expandMenu") : t("shell.collapseMenu")
            }
            onClick={() => setIsSidebarCollapsed((value) => !value)}
          >
            <HugeiconsIcon
              icon={isSidebarCollapsed ? PanelLeftOpenIcon : PanelLeftCloseIcon}
              size={20}
              strokeWidth={1.8}
            />
          </button>
        </div>
        </div>
        <div className="sidebar-user">
          <span className="avatar">
            {initials(session.user.firstName, session.user.lastName)}
          </span>
          <div>
            <strong>{userName}</strong>
            <small>{t(`role.${session.user.role}` as MessageKey)}</small>
          </div>
          <button
            type="button"
            aria-label={t("shell.logout")}
            onClick={() => void logout()}
          >
            ↗
          </button>
        </div>
      </aside>
      <main className="admin-main">
        <button
          type="button"
          ref={navigationToggleRef}
          className="mobile-nav-toggle"
          data-testid="admin-navigation-toggle"
          aria-label={t("shell.openMenu")}
          aria-controls="admin-navigation"
          aria-expanded={isNavigationOpen}
          onClick={() => setIsNavigationOpen(true)}
        >
          <span />
          <span />
          <span />
        </button>
        {canOpenOrders && canReceiveNewOrderAlerts(session.user.role) && (
          <div className="new-order-alert-slot">
            <NewOrderAlert
              key={session.user.id}
              userId={session.user.id}
              onOpenOrders={openOrders}
            />
          </div>
        )}
        {canOpenOrders && canReceiveNewOrderAlerts(session.user.role) && <ReceiptQueue />}
        {canOpenInventory && (
          <div className="hidden-widget-slot"><Suspense fallback={null}><InventoryNotifications /></Suspense></div>
        )}
        <Suspense
          fallback={<div className="async-state">{t("shell.sectionLoading")}</div>}
        >
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
