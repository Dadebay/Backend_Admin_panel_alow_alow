import { presentationLocale } from "@/src/shared/i18n";
import { useI18n } from "@/src/shared/i18n";
import { useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@alowalow/api-contract";
import { useBranches } from "@/src/entities/branch";
import {
  inventoryQueryKeys,
  useInventoryIngredients,
} from "@/src/entities/inventory";
import { useSession } from "@/src/shared/auth";
import { FormFieldError } from "@/src/shared/forms";
import {
  flowDocumentFormSchema,
  locationFormSchema,
  parseDecimal,
  productLinkFormSchema,
  type FlowDocumentForm,
  type LocationForm,
  type ProductLinkForm,
} from "../model/inventory-flow-forms";
import "./inventory-flow.css";

type Location = components["schemas"]["InventoryLocationResponseDto"];
type Lot = components["schemas"]["InventoryLotResponseDto"];
type Document = components["schemas"]["InventoryDocumentResponseDto"];
type Trace = components["schemas"]["InventoryLotTraceResponseDto"];
type Link = components["schemas"]["InventoryProductLinkResponseDto"];
type DocumentKind = FlowDocumentForm["kind"];
const kindLabels: Record<DocumentKind, string> = {
  RECEIPT: "Приход партии",
  TRANSFER: "Передача в цех",
  PROCESS: "Переработка и отходы",
  WASTE: "Порча или бой",
  STOCKTAKE: "Инвентаризация",
};
const documentLabels: Record<string, string> = {
  ...kindLabels,
  ORDER_ISSUE: "Выдача заказа",
  LEGACY_ADJUSTMENT: "Переходный остаток / корректировка",
};
const unitLabels: Record<string, string> = {
  GRAM: "г",
  MILLILITER: "мл",
  PIECE: "шт.",
};
const json = (value: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(value),
});

export function InventoryFlow() {
  const { translateMessage: i18nText } = useI18n();
  const { session, authorizedRequest } = useSession();
  const queryClient = useQueryClient();
  const branches = useBranches();
  const ingredients = useInventoryIngredients();
  const [branchId, setBranchId] = useState("");
  const selectedBranchId = branchId || branches.data?.[0]?.id || "";
  const [traceId, setTraceId] = useState("");
  const [message, setMessage] = useState("");
  const userId = session?.user.id ?? "anonymous";
  const queryEnabled = Boolean(session && selectedBranchId);
  const locations = useQuery({
    queryKey: [
      ...inventoryQueryKeys.all,
      "flow-locations",
      userId,
      selectedBranchId,
    ],
    queryFn: ({ signal }) =>
      authorizedRequest<Location[]>(
        `/inventory/locations?branchId=${selectedBranchId}`,
        { signal },
      ),
    enabled: queryEnabled,
    staleTime: 15_000,
  });
  const lots = useQuery({
    queryKey: [
      ...inventoryQueryKeys.all,
      "flow-lots",
      userId,
      selectedBranchId,
    ],
    queryFn: ({ signal }) =>
      authorizedRequest<Lot[]>(`/inventory/lots?branchId=${selectedBranchId}`, {
        signal,
      }),
    enabled: queryEnabled,
    staleTime: 15_000,
  });
  const documents = useQuery({
    queryKey: [
      ...inventoryQueryKeys.all,
      "flow-documents",
      userId,
      selectedBranchId,
    ],
    queryFn: ({ signal }) =>
      authorizedRequest<Document[]>(
        `/inventory/documents?branchId=${selectedBranchId}`,
        { signal },
      ),
    enabled: queryEnabled,
    staleTime: 15_000,
  });
  const links = useQuery({
    queryKey: [...inventoryQueryKeys.all, "flow-links", userId],
    queryFn: ({ signal }) =>
      authorizedRequest<Link[]>("/inventory/product-links", { signal }),
    enabled: Boolean(session),
    staleTime: 30_000,
  });
  const trace = useQuery({
    queryKey: [...inventoryQueryKeys.all, "flow-trace", userId, traceId],
    queryFn: ({ signal }) =>
      authorizedRequest<Trace>(`/inventory/lots/${traceId}/trace`, { signal }),
    enabled: Boolean(session && traceId),
    staleTime: 15_000,
  });
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: inventoryQueryKeys.all });
  const locationMutation = useMutation({
    mutationFn: (payload: components["schemas"]["InventoryLocationDto"]) =>
      authorizedRequest<Location>("/inventory/locations", json(payload)),
    onSuccess: () => refresh(),
  });
  const documentMutation = useMutation({
    mutationFn: ({ kind, payload }: { kind: DocumentKind; payload: object }) =>
      authorizedRequest<Document>(
        `/inventory/documents/${kind.toLowerCase()}`,
        json(payload),
      ),
    onSuccess: () => refresh(),
  });
  const linkMutation = useMutation({
    mutationFn: ({
      productId,
      payload,
    }: {
      productId: string;
      payload: components["schemas"]["InventoryProductLinkDto"];
    }) =>
      authorizedRequest<
        components["schemas"]["InventorySavedProductLinkResponseDto"]
      >(`/inventory/product-links/${productId}`, {
        ...json(payload),
        method: "PUT",
      }),
    onSuccess: () => refresh(),
  });
  const locationForm = useForm<LocationForm>({
    resolver: zodResolver(locationFormSchema),
    defaultValues: { code: "", name: "" },
  });
  const linkForm = useForm<ProductLinkForm>({
    resolver: zodResolver(productLinkFormSchema),
    defaultValues: {
      productId: "",
      variantId: "",
      ingredientId: "",
      quantity: "1",
    },
  });
  const form = useForm<FlowDocumentForm>({
    resolver: zodResolver(flowDocumentFormSchema),
    defaultValues: {
      kind: "RECEIPT",
      ingredientId: "",
      lotId: "",
      locationId: "",
      toLocationId: "",
      outputIngredientId: "",
      outputLotCode: "",
      lotCode: "",
      quantity: "",
      outputQuantity: "",
      wasteQuantity: "0",
      unitCost: "",
      reason: "",
    },
  });
  const kind = useWatch({ control: form.control, name: "kind" });
  const lotId = useWatch({ control: form.control, name: "lotId" });
  const chosenLot = lots.data?.find((lot) => lot.id === lotId);
  const chosenProductId = useWatch({
    control: linkForm.control,
    name: "productId",
  });
  const chosenProduct = links.data?.find(
    (link) => link.productId === chosenProductId,
  );
  const attempt = useRef<{ signature: string; key: string } | null>(null);

  async function saveLocation(data: LocationForm) {
    if (!selectedBranchId) return;
    try {
      await locationMutation.mutateAsync({
        branchId: selectedBranchId,
        ...data,
      });
      locationForm.reset();
      setMessage(i18nText("Место создано."));
    } catch {
      /* Mutation error remains visible under the form. */
    }
  }

  async function saveLink(data: ProductLinkForm) {
    try {
      await linkMutation.mutateAsync({
        productId: data.productId,
        payload: {
          ...(data.variantId ? { variantId: data.variantId } : {}),
          ...(data.ingredientId
            ? {
                ingredientId: data.ingredientId,
                quantity: parseDecimal(data.quantity),
              }
            : {}),
        },
      });
      setMessage(
        data.ingredientId
          ? i18nText("Прямая продажа связана со складом.")
          : i18nText("Привязка удалена."),
      );
    } catch {
      /* Mutation error remains visible under the form. */
    }
  }

  async function saveDocument(data: FlowDocumentForm) {
    if (!selectedBranchId) return;
    const base = { branchId: selectedBranchId, reason: data.reason };
    const quantity = parseDecimal(data.quantity);
    let payload: object;
    if (data.kind === "RECEIPT")
      payload = {
        ...base,
        ingredientId: data.ingredientId,
        locationId: data.locationId,
        lotCode: data.lotCode,
        quantity,
        unitCost: parseDecimal(data.unitCost),
      };
    else if (data.kind === "TRANSFER")
      payload = {
        ...base,
        lotId: data.lotId,
        fromLocationId: data.locationId,
        toLocationId: data.toLocationId,
        quantity,
      };
    else if (data.kind === "PROCESS")
      payload = {
        ...base,
        inputs: [{ lotId: data.lotId, locationId: data.locationId, quantity }],
        outputs: [
          {
            ingredientId: data.outputIngredientId,
            locationId: data.locationId,
            lotCode: data.outputLotCode,
            quantity: parseDecimal(data.outputQuantity),
          },
        ],
        waste:
          parseDecimal(data.wasteQuantity) > 0
            ? [
                {
                  lotId: data.lotId,
                  locationId: data.locationId,
                  quantity: parseDecimal(data.wasteQuantity),
                },
              ]
            : [],
      };
    else if (data.kind === "WASTE")
      payload = {
        ...base,
        lines: [{ lotId: data.lotId, locationId: data.locationId, quantity }],
      };
    else
      payload = {
        ...base,
        lotId: data.lotId,
        locationId: data.locationId,
        countedQuantity: quantity,
      };
    const signature = JSON.stringify({ kind: data.kind, payload });
    if (attempt.current?.signature !== signature)
      attempt.current = { signature, key: crypto.randomUUID() };
    try {
      const saved = await documentMutation.mutateAsync({
        kind: data.kind,
        payload: { ...payload, idempotencyKey: attempt.current.key },
      });
      setMessage(i18nText("Документ {p0} проведён.", { p0: saved.id }));
      form.reset({
        ...data,
        quantity: "",
        reason: "",
        lotCode: "",
        outputLotCode: "",
      });
      attempt.current = null;
    } catch {
      /* Retain form and key for safe retry. */
    }
  }

  return (
    <section className="inventory-flow" data-testid="inventory-flow">
      <div className="inventory-view-head">
        <div>
          <h2>{i18nText("Партии и движение")}</h2>
          <p>
            {i18nText("Приход → передача в цех → обработка → отходы → выдача или списание.")}</p>
        </div>
      </div>
      <label className="flow-branch">
        {i18nText("Филиал")}{" "}
        <select
          data-testid="flow-branch"
          value={selectedBranchId}
          onChange={(event) => {
            setBranchId(event.target.value);
            setTraceId("");
          }}
        >
          {branches.data?.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </select>
      </label>
      {branches.isPending && <p role="status">{i18nText("Загружаем филиалы…")}</p>}
      {branches.error && <p role="alert">{i18nText(branches.error.message)}</p>}
      {message && (
        <p role="status" className="inventory-notice">
          {i18nText(message)}
        </p>
      )}
      <div className="flow-grid">
        <article className="flow-card">
          <h3>{i18nText("Места хранения")}</h3>
          <p>{i18nText("Например, основной склад и холодный цех.")}</p>
          {locations.isPending && <p role="status">{i18nText("Загружаем места…")}</p>}
          {locations.error && (
            <p role="alert">
              {i18nText(locations.error.message)}{" "}
              <button type="button" onClick={() => void locations.refetch()}>
                {i18nText("Повторить")}</button>
            </p>
          )}
          <ul>
            {locations.data?.map((location) => (
              <li key={location.id}>
                {location.name} <small>{location.code}</small>
              </li>
            ))}
          </ul>
          {!locations.isPending && !locations.data?.length && (
            <p>{i18nText("Добавьте место, чтобы принять первую партию.")}</p>
          )}
          <form
            data-testid="flow-location-form"
            onSubmit={(event) =>
              void locationForm.handleSubmit(saveLocation)(event)
            }
            noValidate
          >
            <label>
              {i18nText("Код")}{" "}
              <input
                data-testid="flow-location-code"
                {...locationForm.register("code")}
                placeholder="KITCHEN"
              />
            </label>
            <FormFieldError
              message={i18nText(locationForm.formState.errors.code?.message)}
            />
            <label>
              {i18nText("Название")}{" "}
              <input
                data-testid="flow-location-name"
                {...locationForm.register("name")}
                placeholder={i18nText("Холодный цех")}
              />
            </label>
            <FormFieldError
              message={i18nText(locationForm.formState.errors.name?.message)}
            />
            <button
              data-testid="flow-location-save"
              type="submit"
              className="secondary-button"
              disabled={!selectedBranchId || locationMutation.isPending}
            >
              {i18nText("Добавить место")}</button>
            {locationMutation.error && (
              <p role="alert">{i18nText(locationMutation.error.message)}</p>
            )}
          </form>
        </article>
        <article className="flow-card">
          <h3>{i18nText("Товар без рецептуры")}</h3>
          <p>
            {i18nText("Одна продажа воды может резервировать одну бутылку. Для варианта можно указать другую норму.")}</p>
          {links.isPending && <p role="status">{i18nText("Загружаем товары…")}</p>}
          {links.error && (
            <p role="alert">
              {i18nText(links.error.message)}{" "}
              <button type="button" onClick={() => void links.refetch()}>
                {i18nText("Повторить")}</button>
            </p>
          )}
          <form
            data-testid="flow-product-link-form"
            onSubmit={(event) => void linkForm.handleSubmit(saveLink)(event)}
            noValidate
          >
            <label>
              {i18nText("Товар")}{" "}
              <select
                data-testid="flow-link-product"
                {...linkForm.register("productId")}
              >
                <option value="">{i18nText("Выберите товар")}</option>
                {links.data?.map((link) => (
                  <option key={link.productId} value={link.productId}>
                    {link.productName}
                  </option>
                ))}
              </select>
            </label>
            <FormFieldError
              message={i18nText(linkForm.formState.errors.productId?.message)}
            />
            {chosenProduct?.variants.length ? (
              <label>
                {i18nText("Вариант")}{" "}
                <select
                  data-testid="flow-link-variant"
                  {...linkForm.register("variantId")}
                >
                  <option value="">{i18nText("Все варианты по умолчанию")}</option>
                  {chosenProduct.variants.map((variant) => (
                    <option key={variant.variantId} value={variant.variantId}>
                      {variant.variantName}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {chosenProduct && (
              <p>
                {i18nText("Сейчас:")}{" "}
                {chosenProduct.hasActiveRecipe
                  ? i18nText("активная рецептура")
                  : chosenProduct.ingredientId
                    ? `${ingredients.data?.find((item) => item.id === chosenProduct.ingredientId)?.name ?? i18nText("Позиция")} × ${chosenProduct.quantity}`
                    : i18nText("без привязки")}
              </p>
            )}
            <label>
              {i18nText("Складская позиция")}{" "}
              <select
                data-testid="flow-link-ingredient"
                {...linkForm.register("ingredientId")}
              >
                <option value="">{i18nText("Нет прямой привязки")}</option>
                {ingredients.data
                  ?.filter((item) => item.isActive)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({i18nText(unitLabels[item.unit])})
                    </option>
                  ))}
              </select>
            </label>
            <FormFieldError
              message={i18nText(linkForm.formState.errors.ingredientId?.message)}
            />
            <label>
              {i18nText("Количество на одну продажу")}{" "}
              <input
                data-testid="flow-link-quantity"
                inputMode="decimal"
                {...linkForm.register("quantity")}
              />
            </label>
            <FormFieldError
              message={i18nText(linkForm.formState.errors.quantity?.message)}
            />
            <button
              data-testid="flow-link-save"
              type="submit"
              className="secondary-button"
              disabled={linkMutation.isPending || !chosenProduct}
            >
              {i18nText("Сохранить привязку")}</button>
            {linkMutation.error && (
              <p role="alert">{i18nText(linkMutation.error.message)}</p>
            )}
          </form>
        </article>
      </div>
      <div className="flow-grid">
        <article className="flow-card flow-entry">
          <h3>{i18nText("Провести документ")}</h3>
          <p>
            {i18nText("Количество вводится в базовых единицах: граммы, миллилитры или штуки. Ящик 12 бутылок × 2 = 24 шт.")}</p>
          <form
            data-testid="flow-document-form"
            onSubmit={(event) => void form.handleSubmit(saveDocument)(event)}
            noValidate
          >
            <label>
              {i18nText("Операция")}{" "}
              <select
                data-testid="flow-document-kind"
                {...form.register("kind")}
              >
                {Object.entries(kindLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {i18nText(label)}
                  </option>
                ))}
              </select>
            </label>
            {kind === "RECEIPT" ? (
              <>
                <label>
                  {i18nText("Позиция")}{" "}
                  <select
                    data-testid="flow-receipt-ingredient"
                    {...form.register("ingredientId")}
                  >
                    <option value="">{i18nText("Выберите")}</option>
                    {ingredients.data
                      ?.filter((item) => item.isActive)
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} ({i18nText(unitLabels[item.unit])})
                        </option>
                      ))}
                  </select>
                </label>
                <FormFieldError
                  message={i18nText(form.formState.errors.ingredientId?.message)}
                />
                <label>
                  {i18nText("Партия поставщика")}{" "}
                  <input
                    data-testid="flow-receipt-lot-code"
                    {...form.register("lotCode")}
                    placeholder={i18nText("Накладная / партия")}
                  />
                </label>
                <FormFieldError
                  message={i18nText(form.formState.errors.lotCode?.message)}
                />
                <label>
                  {i18nText("Цена за базовую единицу")}{" "}
                  <input
                    data-testid="flow-receipt-unit-cost"
                    inputMode="decimal"
                    {...form.register("unitCost")}
                  />
                </label>
                <FormFieldError
                  message={i18nText(form.formState.errors.unitCost?.message)}
                />
              </>
            ) : (
              <>
                <label>
                  {i18nText("Партия")}{" "}
                  <select
                    data-testid="flow-document-lot"
                    {...form.register("lotId")}
                  >
                    <option value="">{i18nText("Выберите")}</option>
                    {lots.data
                      ?.filter(
                        (lot) =>
                          kind === "STOCKTAKE" ||
                          lot.balances.some((balance) => balance.quantity > 0),
                      )
                      .map((lot) => (
                        <option key={lot.id} value={lot.id}>
                          {lot.ingredientName} · {lot.code}
                        </option>
                      ))}
                  </select>
                </label>
                <FormFieldError
                  message={i18nText(form.formState.errors.lotId?.message)}
                />
                {chosenLot?.originNote && (
                  <p className="flow-warning">{chosenLot.originNote}</p>
                )}
              </>
            )}
            <label>
              {kind === "TRANSFER" ? i18nText("Откуда") : i18nText("Место")}{" "}
              <select
                data-testid="flow-document-location"
                {...form.register("locationId")}
              >
                <option value="">{i18nText("Выберите")}</option>
                {(kind === "RECEIPT"
                  ? locations.data?.map((location) => ({
                      locationId: location.id,
                      locationName: location.name,
                    }))
                  : chosenLot?.balances.filter(
                      (balance) => kind === "STOCKTAKE" || balance.quantity > 0,
                    )
                )?.map((location) => (
                  <option key={location.locationId} value={location.locationId}>
                    {location.locationName}
                  </option>
                ))}
              </select>
            </label>
            <FormFieldError
              message={i18nText(form.formState.errors.locationId?.message)}
            />
            {kind === "TRANSFER" && (
              <>
                <label>
                  {i18nText("Куда")}{" "}
                  <select
                    data-testid="flow-document-destination"
                    {...form.register("toLocationId")}
                  >
                    <option value="">{i18nText("Выберите")}</option>
                    {locations.data?.map((location) => (
                      <option key={location.id} value={location.id}>
                        {location.name}
                      </option>
                    ))}
                  </select>
                </label>
                <FormFieldError
                  message={i18nText(form.formState.errors.toLocationId?.message)}
                />
              </>
            )}
            <label>
              {kind === "STOCKTAKE"
                ? i18nText("Фактически пересчитано")
                : kind === "PROCESS"
                  ? i18nText("Сырья взято")
                  : i18nText("Количество")}
              <input
                data-testid="flow-document-quantity"
                inputMode="decimal"
                {...form.register("quantity")}
              />
            </label>
            <FormFieldError message={i18nText(form.formState.errors.quantity?.message)} />
            {kind === "PROCESS" && (
              <>
                <label>
                  {i18nText("Полученная позиция")}{" "}
                  <select
                    data-testid="flow-process-output-ingredient"
                    {...form.register("outputIngredientId")}
                  >
                    <option value="">{i18nText("Выберите")}</option>
                    {ingredients.data
                      ?.filter((item) => item.isActive)
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} ({i18nText(unitLabels[item.unit])})
                        </option>
                      ))}
                  </select>
                </label>
                <FormFieldError
                  message={i18nText(form.formState.errors.outputIngredientId?.message)}
                />
                <label>
                  {i18nText("Код новой партии")}{" "}
                  <input
                    data-testid="flow-process-output-lot"
                    {...form.register("outputLotCode")}
                  />
                </label>
                <FormFieldError
                  message={i18nText(form.formState.errors.outputLotCode?.message)}
                />
                <label>
                  {i18nText("Фактический выход")}{" "}
                  <input
                    data-testid="flow-process-output-quantity"
                    inputMode="decimal"
                    {...form.register("outputQuantity")}
                  />
                </label>
                <FormFieldError
                  message={i18nText(form.formState.errors.outputQuantity?.message)}
                />
                <label>
                  {i18nText("Измеренные отходы")}{" "}
                  <input
                    data-testid="flow-process-waste-quantity"
                    inputMode="decimal"
                    {...form.register("wasteQuantity")}
                  />
                </label>
                <FormFieldError
                  message={i18nText(form.formState.errors.wasteQuantity?.message)}
                />
                <p>
                  {i18nText("Для одной единицы: сырьё = выход + отходы. Порча после обработки проводится отдельным списанием новой партии.")}</p>
              </>
            )}
            <label>
              {i18nText("Основание / причина")}{" "}
              <textarea
                data-testid="flow-document-reason"
                {...form.register("reason")}
                rows={2}
                placeholder={i18nText("Накладная, передача, очистка или причина порчи")}
              />
            </label>
            <FormFieldError message={i18nText(form.formState.errors.reason?.message)} />
            <button
              data-testid="flow-document-save"
              type="submit"
              className="primary-button"
              disabled={!selectedBranchId || documentMutation.isPending}
            >
              {i18nText("Провести")}</button>
            {documentMutation.error && (
              <p role="alert">{i18nText(documentMutation.error.message)}</p>
            )}
          </form>
        </article>
        <article className="flow-card">
          <h3>{i18nText("Физические партии (последние 500)")}</h3>
          <p>
            {i18nText("Остатки по местам. Резервы заказов уменьшают доступный остаток на вкладке «Остатки».")}</p>
          {lots.isPending && <p role="status">{i18nText("Загружаем партии…")}</p>}
          {lots.error && (
            <p role="alert">
              {i18nText(lots.error.message)}{" "}
              <button type="button" onClick={() => void lots.refetch()}>
                {i18nText("Повторить")}</button>
            </p>
          )}
          {!lots.isPending && !lots.data?.length && (
            <p>
              {i18nText("Пока нет партий. Проведите приход или сверьте переходный остаток.")}</p>
          )}
          <ul className="flow-lot-list">
            {lots.data?.map((lot) => (
              <li key={lot.id}>
                <button
                  data-testid={`flow-lot-${lot.id}`}
                  type="button"
                  className="text-button"
                  onClick={() => setTraceId(lot.id)}
                >
                  {lot.ingredientName} · {lot.code}
                </button>
                <small>
                  {i18nText(lot.balances
                    .map(
                      (balance) =>
                        `${balance.locationName}: ${balance.quantity} ${unitLabels[lot.unit] ?? lot.unit}`,
                    )
                    .join(" · "))}
                </small>
                {lot.originNote && (
                  <small className="flow-warning">{lot.originNote}</small>
                )}
              </li>
            ))}
          </ul>
        </article>
      </div>
      <article className="flow-card" data-testid="flow-trace">
        <h3>{i18nText("Цепочка партии")}</h3>
        {!traceId && <p>{i18nText("Нажмите на партию выше или в строке документа.")}</p>}
        {trace.isPending && traceId && <p role="status">{i18nText("Строим цепочку…")}</p>}
        {trace.error && (
          <p role="alert">
            {i18nText(trace.error.message)}{" "}
            <button type="button" onClick={() => void trace.refetch()}>
              {i18nText("Повторить")}</button>
          </p>
        )}
        {trace.data && (
          <DocumentList documents={trace.data.documents} onLot={setTraceId} />
        )}
      </article>
      <article className="flow-card">
        <h3>{i18nText("Последние документы (100)")}</h3>
        {documents.isPending && <p role="status">{i18nText("Загружаем документы…")}</p>}
        {documents.error && (
          <p role="alert">
            {i18nText(documents.error.message)}{" "}
            <button type="button" onClick={() => void documents.refetch()}>
              {i18nText("Повторить")}</button>
          </p>
        )}
        {!documents.isPending && !documents.data?.length && (
          <p>{i18nText("Документов пока нет.")}</p>
        )}
        <DocumentList documents={documents.data ?? []} onLot={setTraceId} />
      </article>
    </section>
  );
}

function DocumentList({
  documents,
  onLot,
}: {
  documents: Document[];
  onLot: (id: string) => void;
}) {
  const { translateMessage: i18nText } = useI18n();
  return (
    <div className="flow-documents">
      {documents.map((document) => (
        <details key={document.id}>
          <summary>
            {i18nText(documentLabels[document.kind] ?? document.kind)} ·{" "}
            {new Date(document.createdAt).toLocaleString(presentationLocale())}
            {document.orderId && i18nText(" · заказ {p0}", { p0: document.orderId.slice(0, 8) })}
          </summary>
          <p>{document.reason}</p>
          {document.kind === "STOCKTAKE" &&
            document.stocktakeExpectedQuantity !== null &&
            document.stocktakeCountedQuantity !== null && (
              <p>
                {i18nText("По учёту:")}{document.stocktakeExpectedQuantity}{i18nText("; фактически:")}{" "}
                {document.stocktakeCountedQuantity}{" "}
                {i18nText(unitLabels[document.lines[0]?.unit ?? ""] ??
                  document.lines[0]?.unit)}
              </p>
            )}
          <ul>
            {document.lines.map((line) => (
              <li key={line.id}>
                <span>
                  {line.kind === "IN"
                    ? "+"
                    : line.kind === "PROCESS_WASTE"
                      ? i18nText("Отход ")
                      : "−"}
                  {line.quantity} {i18nText(unitLabels[line.unit] ?? line.unit)} ·{" "}
                  {line.ingredientName} · {line.locationName}
                </span>
                <button
                  data-testid={`flow-document-lot-${line.id}`}
                  type="button"
                  className="text-button"
                  onClick={() => onLot(line.lotId)}
                >
                  {line.lotCode}
                </button>
                {line.orderItemId && (
                  <small>{i18nText("Строка заказа")}{line.orderItemId.slice(0, 8)}</small>
                )}
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}
