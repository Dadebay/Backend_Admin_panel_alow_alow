import { useI18n } from "@/src/shared/i18n";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { ColumnDef } from "@tanstack/react-table";
import {
  useBranches,
  type Branch,
  type CreateBranch,
} from "@/src/entities/branch";
import { useMyAdminPageAccess } from "@/src/entities/admin-page-access";
import { useBranchActions } from "@/src/features/branch-management";
import { useSession } from "@/src/shared/auth";
import { FormFieldError } from "@/src/shared/forms";
import { AsyncPanel, DataTable } from "@/src/shared/ui";
import {
  branchFormSchema,
  type BranchFormInput,
  type BranchFormValues,
} from "../model/branch-form";
import type { BranchCoordinates } from "../model/branch-coordinates";

const BranchLocationPicker = lazy(() => import("./branch-location-picker"));

export function BranchManager() {
  const { translateMessage: i18nText } = useI18n();
  const { session } = useSession();
  const pageAccess = useMyAdminPageAccess();
  const branches = useBranches();
  const actions = useBranchActions();
  const [editing, setEditing] = useState<Branch | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [selectedCoordinates, setSelectedCoordinates] =
    useState<BranchCoordinates | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<BranchFormInput, unknown, BranchFormValues>({
    resolver: zodResolver(branchFormSchema),
    mode: "onBlur",
    defaultValues: {
      name: "",
      phone: "",
      address: "",
      isActive: true,
      isPrimary: false,
    },
  });
  const formRef = useRef<HTMLFormElement>(null);
  const canEdit = Boolean(
    session &&
      (["ADMIN", "SUPER_ADMIN"].includes(session.user.role) ||
        pageAccess.data?.allowedPages.includes("BRANCHES")),
  );
  const pending =
    actions.createBranch.isPending || actions.updateBranch.isPending;
  const openEditor = useCallback((branch: Branch | null) => {
    setEditing(branch);
    reset({
      name: branch?.name ?? "",
      phone: branch?.phone ?? "",
      address: branch?.address ?? "",
      isActive: branch?.isActive ?? true,
      isPrimary: branch?.isPrimary ?? false,
    });
    setSelectedCoordinates(
      branch
        ? { latitude: branch.latitude, longitude: branch.longitude }
        : null,
    );
    setShowForm(true);
  }, [reset]);

  const closeEditor = useCallback(() => {
    setEditing(null);
    setSelectedCoordinates(null);
    reset();
    setShowForm(false);
  }, [reset]);

  // Dialog acilinca ilk alan odaklansin; kullanici fareye uzanmasin.
  useEffect(() => {
    if (!showForm) return;
    formRef.current?.querySelector<HTMLElement>("input, select")?.focus();
  }, [showForm]);

  // Esc her modalda beklenen davranis.
  useEffect(() => {
    if (!showForm) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") closeEditor();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [showForm, closeEditor]);

  function selectCoordinates(coordinates: BranchCoordinates) {
    setSelectedCoordinates(coordinates);
  }

  const columns = useMemo<ColumnDef<Branch, unknown>[]>(
    () => [
      {
        header: i18nText("Филиал"),
        cell: ({ row }) => (
          <div className="primary-cell">
            <strong>{row.original.name}</strong>
            {row.original.isPrimary && <small>{i18nText("Главный филиал")}</small>}
            <small>{row.original.address}</small>
            <small className="coordinate-value">
              {row.original.latitude.toFixed(4)}, {row.original.longitude.toFixed(4)}
            </small>
          </div>
        ),
      },
      {
        header: i18nText("Телефон"),
        cell: ({ row }) =>
          row.original.phone ? (
            <a href={`tel:${row.original.phone}`}>{row.original.phone}</a>
          ) : (
            <span className="muted">{i18nText("Не указан")}</span>
          ),
      },
      {
        header: i18nText("Статус"),
        cell: ({ row }) => (
          <span className={row.original.isActive ? "enabled" : "disabled"}>
            {row.original.isActive ? i18nText("Принимает заказы") : i18nText("Отключён")}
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
                className="secondary-button compact"
                data-testid={`branch-edit-${row.original.id}`}
                type="button"
                onClick={() => openEditor(row.original)}
              >
                {i18nText("Изменить")}</button>
              <button
                className="text-button"
                data-testid={`branch-toggle-${row.original.id}`}
                type="button"
                disabled={actions.updateBranch.isPending}
                onClick={() =>
                  actions.updateBranch.mutate({
                    id: row.original.id,
                    body: {
                      isActive: !row.original.isActive,
                      isPrimary: row.original.isPrimary,
                    },
                  })
                }
              >
                {row.original.isActive ? i18nText("Отключить") : i18nText("Включить")}
              </button>
            </div>
          ),
      },
    ],
    [actions.updateBranch, canEdit, openEditor, i18nText],
  );

  async function submit(values: BranchFormValues) {
    if (!selectedCoordinates) return;
    const body: CreateBranch = {
      name: values.name,
      address: values.address,
      latitude: selectedCoordinates.latitude,
      longitude: selectedCoordinates.longitude,
      phone: values.phone,
      isActive: editing ? values.isActive : true,
      isPrimary: values.isPrimary,
    };

    if (editing) {
      await actions.updateBranch.mutateAsync({
        id: editing.id,
          body: {
            ...body,
            phone: values.phone ?? "",
        },
      });
    } else {
      await actions.createBranch.mutateAsync(body);
    }
    closeEditor();
  }

  const mutationError =
    actions.createBranch.error || actions.updateBranch.error;

  return (
    <section className="admin-section" data-testid="branch-manager">
      <header className="section-head" data-testid="branch-header">
        <div>
          <h1>{i18nText("Филиалы")}</h1>
          <p>{i18nText("Заказ уходит в ближайший активный филиал.")}</p>
        </div>
        {canEdit && (
          <div
            className="header-actions section-header-actions"
            data-testid="branch-header-actions"
          >
            <button
              className="primary-button"
              data-testid="branch-create-open"
              type="button"
              onClick={() => {
                if (showForm) closeEditor();
                else openEditor(null);
              }}
            >
              {i18nText("+ Филиал")}</button>
          </div>
        )}
      </header>

      {showForm && (
        <div
          className="modal-backdrop"
          data-testid="branch-form-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeEditor();
          }}
        >
          <section
            aria-labelledby="branch-form-title"
            aria-modal="true"
            className="modal branch-form-modal"
            role="dialog"
          >
            <form
              data-testid="branch-form"
              noValidate
              onSubmit={handleSubmit(submit)}
              ref={formRef}
            >
              <header className="modal-head">
                <div>
                  <h2 id="branch-form-title">
                    {editing ? i18nText("Изменить филиал") : i18nText("Новый филиал")}
                  </h2>
                  <p>
                    {editing
                      ? i18nText("Обновите данные филиала и точку на карте.")
                      : i18nText("Заполните данные и укажите точку на карте.")}
                  </p>
                </div>
                <button
                  aria-label={i18nText("Закрыть")}
                  className="modal-close"
                  data-testid="branch-form-close"
                  type="button"
                  onClick={closeEditor}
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
              {mutationError && (
                <div className="inline-alert" role="alert">
                  {mutationError instanceof Error ? mutationError.message : ""}
                </div>
              )}
              <div className="form-grid">
                <label>
                  <span>{i18nText("Название")}</span>
                  <input
                    data-testid="branch-name"
                    {...register("name")}
                    aria-invalid={Boolean(errors.name)}
                    maxLength={160}
                  />
                  <FormFieldError message={i18nText(errors.name?.message)} />
                </label>
                <label>
                  <span>{i18nText("Телефон")}</span>
                  <input
                    data-testid="branch-phone"
                    {...register("phone")}
                    aria-invalid={Boolean(errors.phone)}
                    type="tel"
                    placeholder="+99365123456"
                  />
                  <FormFieldError message={i18nText(errors.phone?.message)} />
                </label>
                <label className="wide-field">
                  <span>{i18nText("Адрес")}</span>
                  <input
                    data-testid="branch-address"
                    {...register("address")}
                    aria-invalid={Boolean(errors.address)}
                    maxLength={500}
                  />
                  <FormFieldError message={i18nText(errors.address?.message)} />
                </label>
                {editing && (
                  <label className="check-field">
                    <input
                      data-testid="branch-active"
                      {...register("isActive")}
                      type="checkbox"
                    />
                    {i18nText("Принимает новые заказы")}</label>
                )}
                <label className="check-field">
                  <input
                    data-testid="branch-primary"
                    {...register("isPrimary")}
                    type="checkbox"
                  />
                  {i18nText("Главный филиал (резерв для заказов)")}</label>
                <div className="branch-location-field">
                  <Suspense fallback={<div className="map-loading">{i18nText("Загружаем карту…")}</div>}>
                    <BranchLocationPicker
                      coordinates={selectedCoordinates}
                      onChange={selectCoordinates}
                    />
                  </Suspense>
                </div>
              </div>
              <div className="modal-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={closeEditor}
                >
                  {i18nText("Отмена")}</button>
                <button
                  className="primary-button"
                  data-testid="branch-save"
                  disabled={pending || !selectedCoordinates}
                >
                  {pending
                    ? i18nText("Сохраняем…")
                    : selectedCoordinates
                      ? i18nText("Сохранить филиал")
                      : i18nText("Укажите место на карте")}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      <article className="table-card" data-testid="branch-table-card">
        <div className="card-title">
          <h2>{i18nText("Все филиалы")}</h2>
          <span>{branches.data?.length ?? 0}</span>
        </div>
        <AsyncPanel
          pending={branches.isPending}
          error={branches.error}
          onRetry={() => void branches.refetch()}
        >
          <DataTable
            columns={columns}
            data={branches.data ?? []}
            getRowId={(branch) => branch.id}
            empty={i18nText("Филиалов пока нет. Без активного филиала новые заказы не принимаются.")}
            label={i18nText("Филиалы A7-tagam")}
          />
        </AsyncPanel>
      </article>
    </section>
  );
}
