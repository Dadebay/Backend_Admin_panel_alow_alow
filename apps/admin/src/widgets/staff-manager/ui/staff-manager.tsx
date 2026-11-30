import { useI18n, presentationLocale } from "@/src/shared/i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ColumnDef } from "@tanstack/react-table";
import { useForm } from "react-hook-form";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Delete02Icon,
  PencilEdit02Icon,
  PowerIcon,
} from "@hugeicons/core-free-icons";
import { roleLabels, type Role } from "@/src/entities/order";
import { useMyAdminPageAccess } from "@/src/entities/admin-page-access";
import { useRecentLogins, useStaff, type Staff } from "@/src/entities/staff";
import { useStaffActions } from "@/src/features/staff-management";
import { useSession } from "@/src/shared/auth";
import {
  digitsFromPhone,
  FormFieldError,
  PHONE_PREFIX,
  PhoneNumberInput,
} from "@/src/shared/forms";
import { AsyncPanel, ConfirmDeleteDialog, DataTable } from "@/src/shared/ui";
import {
  staffFormSchema,
  staffRoles,
  type StaffFormInput,
  type StaffFormValues,
} from "../model/staff-form";

const ALL_ROLES_TAB = "ALL" as const;

export function StaffManager() {
  const { translateMessage: i18nText } = useI18n();
  const { session } = useSession();
  const pageAccess = useMyAdminPageAccess();
  const staff = useStaff();
  const recentLogins = useRecentLogins();
  const actions = useStaffActions();
  const [deleteTarget, setDeleteTarget] = useState<Staff | null>(null);
  const [deleteSuccess, setDeleteSuccess] = useState("");
  const canDelete = Boolean(
    session &&
    ["ADMIN", "SUPER_ADMIN"].includes(session.user.role) &&
    pageAccess.data?.allowedPages.includes("STAFF"),
  );
  const [editing, setEditing] = useState<Staff | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [phoneDigits, setPhoneDigits] = useState("");
  const [staffRoleFilter, setStaffRoleFilter] = useState<
    Role | typeof ALL_ROLES_TAB
  >(ALL_ROLES_TAB);
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    trigger,
    formState: { errors },
  } = useForm<StaffFormInput, unknown, StaffFormValues>({
    resolver: zodResolver(staffFormSchema),
    mode: "onBlur",
    defaultValues: {
      phone: "",
      firstName: "",
      lastName: "",
      role: "OPERATOR",
      isActive: true,
    },
  });
  const canEdit = Boolean(
    session &&
    (["ADMIN", "SUPER_ADMIN"].includes(session.user.role) ||
      pageAccess.data?.allowedPages.includes("STAFF")),
  );

  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!deleteTarget) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !actions.deleteStaff.isPending)
        setDeleteTarget(null);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [deleteTarget, actions.deleteStaff.isPending]);

  const closeForm = useCallback(() => {
    setShowForm(false);
    setEditing(null);
    setPhoneDigits("");
    reset();
  }, [reset]);

  // Modal acilinca ilk alan odaklansin; kullanici fareye uzanmasin.
  useEffect(() => {
    if (!showForm) return;
    formRef.current?.querySelector<HTMLElement>("input, select")?.focus();
  }, [showForm]);

  // Esc her modalda beklenen davranis; bu dialogda eksikti.
  useEffect(() => {
    if (!showForm) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") closeForm();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [showForm, closeForm]);

  function handlePhoneChange(digits: string) {
    setPhoneDigits(digits);
    setValue("phone", digits ? `${PHONE_PREFIX}${digits}` : "", {
      shouldDirty: true,
    });
  }

  const staffRoleTabs = useMemo(() => {
    const present = new Set((staff.data ?? []).map((member) => member.role));
    return (Object.keys(roleLabels) as Role[]).filter((role) =>
      present.has(role),
    );
  }, [staff.data]);

  const filteredStaff = useMemo(() => {
    if (staffRoleFilter === ALL_ROLES_TAB) return staff.data ?? [];
    return (staff.data ?? []).filter(
      (member) => member.role === staffRoleFilter,
    );
  }, [staff.data, staffRoleFilter]);

  const lastLoginById = useMemo(
    () =>
      new Map(
        (recentLogins.data ?? []).map((user) => [user.id, user.lastLoginAt]),
      ),
    [recentLogins.data],
  );

  const columns = useMemo<ColumnDef<Staff, unknown>[]>(
    () => [
      {
        header: i18nText("Сотрудник"),
        cell: ({ row }) => (
          <div className="primary-cell">
            <strong>
              {[row.original.firstName, row.original.lastName]
                .filter(Boolean)
                .join(" ") || i18nText("Без имени")}
            </strong>
            <a href={`tel:${row.original.phone}`}>{row.original.phone}</a>
          </div>
        ),
      },
      {
        header: i18nText("Роль"),
        cell: ({ row }) => (
          <span
            className={`role-badge role-badge-${row.original.role.toLowerCase()}`}
          >
            {i18nText(roleLabels[row.original.role])}
          </span>
        ),
      },
      {
        header: i18nText("Работа"),
        cell: ({ row }) => (
          <span className="muted">
            {i18nText("доставок")}{row.original._count.courierOrders} {i18nText("· кухня")}{" "}
            {row.original._count.cookedOrders}
          </span>
        ),
      },
      {
        header: i18nText("Последний вход"),
        cell: ({ row }) => {
          const lastLoginAt = lastLoginById.get(row.original.id);
          return (
            <span className="muted">
              {lastLoginAt
                ? new Date(lastLoginAt).toLocaleString(presentationLocale())
                : i18nText("Не входил")}
            </span>
          );
        },
      },
      {
        header: i18nText("Статус"),
        cell: ({ row }) => (
          <span className={row.original.isActive ? "enabled" : "disabled"}>
            {row.original.isActive ? i18nText("Активен") : i18nText("Отключён")}
          </span>
        ),
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) =>
          canEdit && (
            <div className="row-actions">
              <button
                aria-label={i18nText("Изменить")}
                title={i18nText("Изменить")}
                className="secondary-button compact row-icon-button"
                onClick={() => {
                  setEditing(row.original);
                  setPhoneDigits(digitsFromPhone(row.original.phone));
                  reset({
                    phone: row.original.phone,
                    firstName: row.original.firstName ?? "",
                    lastName: row.original.lastName ?? "",
                    role:
                      staffRoles.find((role) => role === row.original.role) ??
                      "OPERATOR",
                    isActive: row.original.isActive,
                  });
                  setShowForm(true);
                }}
              >
                <HugeiconsIcon
                  icon={PencilEdit02Icon}
                  size={15}
                  strokeWidth={1.8}
                />
              </button>
              <button
                aria-label={row.original.isActive ? i18nText("Отключить") : i18nText("Включить")}
                title={row.original.isActive ? i18nText("Отключить") : i18nText("Включить")}
                className="text-button row-icon-button"
                disabled={actions.updateStaff.isPending}
                onClick={() =>
                  actions.updateStaff.mutate({
                    id: row.original.id,
                    body: {
                      role: row.original.role,
                      isActive: !row.original.isActive,
                    },
                  })
                }
              >
                <HugeiconsIcon icon={PowerIcon} size={15} strokeWidth={1.8} />
              </button>
              {canDelete &&
                row.original.id !== session?.user.id &&
                (row.original.role !== "SUPER_ADMIN" ||
                  session?.user.role === "SUPER_ADMIN") && (
                  <button
                    aria-label={i18nText("Удалить сотрудника")}
                    title={i18nText("Удалить сотрудника")}
                    className="text-button row-icon-button"
                    data-testid={`staff-delete-open-${row.original.id}`}
                    disabled={actions.deleteStaff.isPending}
                    type="button"
                    onClick={() => {
                      actions.deleteStaff.reset();
                      setDeleteSuccess("");
                      setDeleteTarget(row.original);
                    }}
                  >
                    <HugeiconsIcon
                      icon={Delete02Icon}
                      size={15}
                      strokeWidth={1.8}
                    />
                  </button>
                )}
            </div>
          ),
      },
    ],
    [
      actions.updateStaff,
      actions.deleteStaff,
      canEdit,
      canDelete,
      lastLoginById,
      reset,
      session?.user.id,
      session?.user.role,
      i18nText,
    ],
  );

  async function submit(values: StaffFormValues) {
    if (editing) {
      await actions.updateStaff.mutateAsync({
        id: editing.id,
        body: {
          role: values.role,
          firstName: values.firstName,
          lastName: values.lastName,
          isActive: values.isActive,
        },
      });
    } else {
      await actions.createStaff.mutateAsync({
        phone: values.phone,
        role: values.role,
        firstName: values.firstName,
        lastName: values.lastName,
      });
    }
    setEditing(null);
    setPhoneDigits("");
    setShowForm(false);
  }

  const mutationError = actions.createStaff.error || actions.updateStaff.error;

  return (
    <section className="admin-section" data-testid="staff-manager">
      <header className="section-head" data-testid="staff-header">
        <div>
          <h1>{i18nText("Команда")}</h1>
          <p>
            {i18nText("Операторы, повара, курьеры и бухгалтеры. Изменения пишутся в аудит.")}</p>
        </div>
        {canEdit && (
          <div
            className="header-actions section-header-actions"
            data-testid="staff-header-actions"
          >
            <button
              className="primary-button"
              data-testid="staff-form-open"
              onClick={() => {
                setEditing(null);
                setPhoneDigits("");
                reset();
                setShowForm(true);
              }}
            >
              {i18nText("+ Сотрудник")}</button>
          </div>
        )}
      </header>

      {mutationError && (
        <div className="inline-alert">
          {mutationError instanceof Error ? mutationError.message : ""}
        </div>
      )}

      {deleteSuccess && (
        <p
          className="inline-alert"
          role="status"
          data-testid="staff-delete-success"
        >
          {deleteSuccess}
        </p>
      )}
      {deleteTarget && (
        <ConfirmDeleteDialog
          titleId="staff-delete-title"
          title={i18nText("Удалить сотрудника?")}
          description={i18nText("{p0} исчезнет из списка сотрудников и потеряет доступ к системе.", { p0: [deleteTarget.firstName, deleteTarget.lastName].filter(Boolean).join(" ") || deleteTarget.phone })}
          note={i18nText("Заказы, кассовые операции и история действий сохранятся.")}
          dialogTestId="staff-delete-dialog"
          cancelTestId="staff-delete-cancel"
          confirmTestId="staff-delete-confirm"
          confirmLabel={i18nText("Удалить сотрудника")}
          isPending={actions.deleteStaff.isPending}
          error={i18nText(actions.deleteStaff.error?.message)}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() =>
            actions.deleteStaff.mutate(deleteTarget.id, {
              onSuccess: () => {
                setDeleteTarget(null);
                setDeleteSuccess(i18nText("Сотрудник удалён из списка. Доступ закрыт."));
              },
            })
          }
        />
      )}

      {showForm && (
        <div
          className="modal-backdrop"
          data-testid="staff-form-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeForm();
          }}
        >
          <section
            aria-labelledby="staff-form-title"
            aria-modal="true"
            className="modal staff-form-modal"
            role="dialog"
          >
            <form
              data-testid="staff-form"
              noValidate
              onSubmit={handleSubmit(submit)}
              ref={formRef}
            >
              <header className="modal-head">
                <div>
                  <h2 id="staff-form-title">
                    {editing ? i18nText("Изменить сотрудника") : i18nText("Новый сотрудник")}
                  </h2>
                  <p>
                    {editing
                      ? i18nText("Обновите роль и данные сотрудника.")
                      : i18nText("Добавьте сотрудника и назначьте ему роль.")}
                  </p>
                </div>
                <button
                  aria-label={i18nText("Закрыть")}
                  className="modal-close"
                  type="button"
                  data-testid="staff-form-close"
                  onClick={closeForm}
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <path
                      d="M6 6l8 8M14 6l-8 8"
                      fill="none"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeWidth="1.9"
                    />
                  </svg>
                </button>
              </header>
              <div className="form-grid">
                {!editing && (
                  <label className="wide-field">
                    <span>{i18nText("Телефон")}</span>
                    <PhoneNumberInput
                      testId="staff-phone"
                      value={phoneDigits}
                      onChange={handlePhoneChange}
                      onBlur={() => void trigger("phone")}
                    />
                    <FormFieldError message={i18nText(errors.phone?.message)} />
                  </label>
                )}
                <label>
                  <span>{i18nText("Имя")}</span>
                  <input
                    data-testid="staff-first-name"
                    {...register("firstName")}
                    aria-invalid={Boolean(errors.firstName)}
                    autoComplete="given-name"
                    placeholder={i18nText("Мерет")}
                  />
                  <FormFieldError message={i18nText(errors.firstName?.message)} />
                </label>
                <label>
                  <span>{i18nText("Фамилия")}</span>
                  <input
                    data-testid="staff-last-name"
                    {...register("lastName")}
                    aria-invalid={Boolean(errors.lastName)}
                    autoComplete="family-name"
                    placeholder={i18nText("Аманов")}
                  />
                  <FormFieldError message={i18nText(errors.lastName?.message)} />
                </label>
                <label className="wide-field">
                  <span>{i18nText("Роль")}</span>
                  <select
                    data-testid="staff-role"
                    {...register("role")}
                    aria-invalid={Boolean(errors.role)}
                  >
                    {staffRoles
                      .filter(
                        (role) =>
                          role !== "SUPER_ADMIN" ||
                          session?.user.role === "SUPER_ADMIN",
                      )
                      .map((role) => (
                        <option key={role} value={role}>
                          {i18nText(roleLabels[role])}
                        </option>
                      ))}
                  </select>
                  <FormFieldError message={i18nText(errors.role?.message)} />
                </label>
                {editing && (
                  <label className="check-field">
                    <input
                      data-testid="staff-active"
                      {...register("isActive")}
                      type="checkbox"
                    />
                    {i18nText("Активен")}</label>
                )}
              </div>
              <div className="modal-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={closeForm}
                >
                  {i18nText("Отмена")}</button>
                <button
                  className="primary-button"
                  data-testid="staff-save"
                  disabled={
                    actions.createStaff.isPending ||
                    actions.updateStaff.isPending
                  }
                >
                  {i18nText("Сохранить сотрудника")}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      <article className="table-card" data-testid="staff-table-card">
        <div className="card-title">
          <h2>{i18nText("Все сотрудники")}</h2>
          <span>{filteredStaff.length}</span>
        </div>
        <div
          className="view-tabs role-tabbar"
          role="tablist"
          aria-label={i18nText("Фильтр по роли")}
        >
          <button
            type="button"
            role="tab"
            aria-selected={staffRoleFilter === ALL_ROLES_TAB}
            className={staffRoleFilter === ALL_ROLES_TAB ? "active" : ""}
            onClick={() => setStaffRoleFilter(ALL_ROLES_TAB)}
          >
            {i18nText("Все")}<span className="role-tab-count">{staff.data?.length ?? 0}</span>
          </button>
          {staffRoleTabs.map((role) => (
            <button
              key={role}
              type="button"
              role="tab"
              aria-selected={staffRoleFilter === role}
              className={staffRoleFilter === role ? "active" : ""}
              onClick={() => setStaffRoleFilter(role)}
            >
              {i18nText(roleLabels[role])}
              <span className="role-tab-count">
                {
                  (staff.data ?? []).filter((member) => member.role === role)
                    .length
                }
              </span>
            </button>
          ))}
        </div>
        <AsyncPanel
          pending={staff.isPending}
          error={staff.error}
          onRetry={() => void staff.refetch()}
        >
          <DataTable
            columns={columns}
            data={filteredStaff}
            getRowId={(member) => member.id}
            empty={i18nText("Сотрудников пока нет")}
            label={i18nText("Команда A7-tagam")}
          />
        </AsyncPanel>
      </article>
    </section>
  );
}
