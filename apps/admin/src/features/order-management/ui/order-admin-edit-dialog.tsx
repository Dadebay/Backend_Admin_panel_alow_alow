import { useI18n, translateUiText } from "@/src/shared/i18n";
import { useEffect, useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useAdminProducts, type Product } from "@/src/entities/catalog";
import { useDeliveryConfig, useDeliveryQuote } from "@/src/entities/delivery";
import {
  DeliveryLocationPicker,
  useGeocodeSearch,
  type DeliveryCoordinates,
} from "@/src/entities/geocoding";
import type { Courier, Order } from "@/src/entities/order";
import { FormFieldError } from "@/src/shared/forms";
import { useOrderActions } from "../api/use-order-actions";
import {
  orderAdminEditFormSchema,
  type OrderAdminEditFormInput,
  type OrderAdminEditFormValues,
} from "../model/order-admin-edit-form";

type EditableItem = {
  key: string;
  productId: string;
  variantId?: string;
  name: string;
  price: number;
  quantity: number;
};

function personName(courier: Courier) {
  return (
    [courier.firstName, courier.lastName].filter(Boolean).join(" ") ||
    courier.phone
  );
}

function productOptions(products: Product[]) {
  return products.flatMap((product) => {
    const variants = product.variants.filter(({ isActive }) => isActive);
    if (product.pricingType === "FIXED") {
      return [
        {
          key: `${product.id}:base`,
          productId: product.id,
          name: product.name,
          price: product.price,
        },
      ];
    }
    if (!variants.length) return [];
    return variants.map((variant) => ({
      key: `${product.id}:${variant.id}`,
      productId: product.id,
      variantId: variant.id,
      name: `${product.name} · ${variant.name}`,
      price: variant.price,
    }));
  });
}

type MappedOrder = Order & { latitude: number; longitude: number };

export function OrderAdminEditDialog({
  order,
  couriers,
  onClose,
}: {
  order: Order;
  couriers: Courier[];
  onClose: () => void;
}) {
  const { translateMessage: i18nText } = useI18n();
  if (order.latitude === null || order.longitude === null) {
    return (
      <div className="modal-backdrop" data-testid="order-admin-edit-manual-address">
        <section className="modal-card" role="dialog" aria-modal="true">
          <h2>{i18nText("Ручной адрес без точки")}</h2>
          <p>{i18nText("Сначала уточните точку доставки: без неё нельзя пересчитать заказ по карте.")}</p>
          <button type="button" onClick={onClose}>{i18nText("Закрыть")}</button>
        </section>
      </div>
    );
  }
  return <MappedOrderAdminEditDialog order={order as MappedOrder} couriers={couriers} onClose={onClose} />;
}

function MappedOrderAdminEditDialog({
  order,
  couriers,
  onClose,
}: {
  order: MappedOrder;
  couriers: Courier[];
  onClose: () => void;
}) {
  const { translateMessage: i18nText } = useI18n();
  const actions = useOrderActions();
  const products = useAdminProducts();
  const deliveryConfig = useDeliveryConfig();
  const [items, setItems] = useState<EditableItem[]>(() =>
    order.items.map((item) => ({
      key: `${item.productId}:${item.productVariantId ?? "base"}`,
      productId: item.productId,
      ...(item.productVariantId ? { variantId: item.productVariantId } : {}),
      name: item.variantName
        ? `${item.productName} · ${item.variantName}`
        : item.productName,
      price: item.unitPrice,
      quantity: item.quantity,
    })),
  );
  const [coordinates, setCoordinates] = useState<DeliveryCoordinates>({
    latitude: order.latitude,
    longitude: order.longitude,
  });
  const [addressQuery, setAddressQuery] = useState(order.address);
  const [submittedAddressQuery, setSubmittedAddressQuery] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const options = useMemo(
    () => productOptions(products.data ?? []),
    [products.data],
  );
  const visibleOptions = useMemo(() => {
    const needle = productSearch.trim().toLocaleLowerCase();
    return needle
      ? options.filter(({ name }) => name.toLocaleLowerCase().includes(needle))
      : options;
  }, [options, productSearch]);
  const quantityByKey = useMemo(
    () => new Map(items.map((item) => [item.key, item.quantity])),
    [items],
  );
  const subtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0,
  );
  const quote = useDeliveryQuote(
    coordinates.latitude,
    coordinates.longitude,
    subtotal,
  );
  const addressResults = useGeocodeSearch(submittedAddressQuery);
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<OrderAdminEditFormInput, unknown, OrderAdminEditFormValues>({
    resolver: zodResolver(orderAdminEditFormSchema),
    defaultValues: {
      deliveryEtrapId: String(order.deliveryEtrapId ?? ""),
      address: order.address,
      entrance: order.entrance ?? "",
      floor: order.floor ?? "",
      apartment: order.apartment ?? "",
      customerNote: order.customerNote ?? "",
      courierId: order.courierId ?? "",
    },
  });

  useEffect(() => {
    if (!quote.data) return;
    const officialAddress =
      quote.data.addressLine ??
      translateUiText("Точка на карте: {p0}, {p1}", { p0: quote.data.latitude.toFixed(5), p1: quote.data.longitude.toFixed(5) });
    setValue("address", officialAddress, {
      shouldDirty: true,
      shouldValidate: true,
    });
    if (quote.data.etrap) {
      setValue("deliveryEtrapId", String(quote.data.etrap.id), {
        shouldDirty: true,
        shouldValidate: true,
      });
    }
  }, [quote.data, setValue]);

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !actions.adminEdit.isPending) onClose();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [actions.adminEdit.isPending, onClose]);

  function changeQuantity(key: string, delta: number) {
    setItems((current) =>
      current
        .map((item) =>
          item.key === key
            ? { ...item, quantity: Math.max(0, item.quantity + delta) }
            : item,
        )
        .filter(({ quantity }) => quantity > 0),
    );
  }

  function addProduct(optionKey: string) {
    const option = options.find(({ key }) => key === optionKey);
    if (!option) return;
    setItems((current) => {
      const existing = current.find(({ key }) => key === option.key);
      if (existing) {
        return current.map((item) =>
          item.key === option.key
            ? { ...item, quantity: Math.min(50, item.quantity + 1) }
            : item,
        );
      }
      return [...current, { ...option, quantity: 1 }];
    });
  }

  async function submit(values: OrderAdminEditFormValues) {
    if (!items.length) return;
    await actions.adminEdit.mutateAsync({
      orderId: order.id,
      body: {
        version: order.version,
        items: items.map(({ productId, variantId, quantity }) => ({
          productId,
          ...(variantId ? { variantId } : {}),
          quantity,
        })),
        deliveryEtrapId: values.deliveryEtrapId,
        address: values.address,
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
        entrance: values.entrance,
        floor: values.floor,
        apartment: values.apartment,
        customerNote: values.customerNote,
        ...(values.courierId ? { courierId: values.courierId } : {}),
      },
    });
    onClose();
  }

  return (
    <div className="modal-backdrop order-admin-edit-backdrop" data-testid="order-admin-edit-dialog">
      <section
        aria-labelledby="order-admin-edit-title"
        aria-modal="true"
        className="modal assisted-order-modal order-admin-edit-modal"
        role="dialog"
      >
        <header className="modal-head">
          <div>
            <span className="eyebrow">{i18nText("ПОЛНОЕ РЕДАКТИРОВАНИЕ")}</span>
            <h2 id="order-admin-edit-title">{i18nText("Заказ #")}{order.number}</h2>
            <p>
              {i18nText("Суммы, скидка, доставка и ближайший филиал пересчитаются backend.")}</p>
          </div>
          <button aria-label={i18nText("Закрыть")} type="button" onClick={onClose}>
            ×
          </button>
        </header>

        <form onSubmit={handleSubmit((values) => void submit(values))}>
          <div className="assisted-order-layout">
            <section className="assisted-order-card">
              <h3>{i18nText("Состав заказа")}</h3>
              <div className="assisted-cart-list">
                {items.map((item) => (
                  <div className="assisted-cart-row" key={item.key}>
                    <div>
                      <strong>{item.name}</strong>
                      <small>{item.price.toFixed(2)} TMT</small>
                    </div>
                    <div className="quantity-stepper">
                      <button
                        type="button"
                        aria-label={i18nText("Убрать {p0}", { p0: item.name })}
                        onClick={() => changeQuantity(item.key, -1)}
                      >
                        −
                      </button>
                      <strong>{item.quantity}</strong>
                      <button
                        type="button"
                        aria-label={i18nText("Добавить {p0}", { p0: item.name })}
                        onClick={() => changeQuantity(item.key, 1)}
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {!items.length && (
                <p className="form-error">{i18nText("Добавьте хотя бы одну позицию.")}</p>
              )}
              <div className="order-edit-picker" data-testid="order-admin-edit-picker">
                <label className="order-edit-picker-search">
                  <span>{i18nText("Добавить блюдо")}</span>
                  <input
                    type="search"
                    inputMode="search"
                    autoComplete="off"
                    placeholder={i18nText("Найти блюдо по названию…")}
                    data-testid="order-admin-edit-product-search"
                    value={productSearch}
                    onChange={(event) => setProductSearch(event.target.value)}
                  />
                </label>
                <ul
                  className="order-edit-picker-list"
                  aria-label={i18nText("Блюда для добавления")}
                  data-testid="order-admin-edit-product-list"
                >
                  {products.isPending && (
                    <li className="order-edit-picker-empty">{i18nText("Загружаем меню…")}</li>
                  )}
                  {!products.isPending && !visibleOptions.length && (
                    <li className="order-edit-picker-empty">
                      {i18nText("Ничего не найдено")}</li>
                  )}
                  {visibleOptions.map((option) => {
                    const inOrder = quantityByKey.get(option.key) ?? 0;
                    return (
                      <li key={option.key}>
                        <button
                          type="button"
                          className="order-edit-picker-option"
                          data-testid={`order-admin-edit-product-option-${option.key}`}
                          aria-label={i18nText("Добавить {p0}", { p0: option.name })}
                          onClick={() => addProduct(option.key)}
                        >
                          <span className="order-edit-picker-name">
                            {option.name}
                          </span>
                          <span className="order-edit-picker-price">
                            {option.price.toFixed(2)} TMT
                          </span>
                          <span
                            className="order-edit-picker-add"
                            aria-hidden="true"
                          >
                            {inOrder > 0 ? `×${inOrder}` : "+"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <strong className="order-edit-subtotal">{i18nText("Новый подытог:")}{subtotal.toFixed(2)} TMT</strong>
              {order.status === "ASSIGNED_TO_COURIER" && (
                <p className="form-hint">
                  {i18nText("Если состав изменится, заказ вернётся «На кухне»: приготовление, упаковку и курьера нужно подтвердить заново.")}</p>
              )}
              {order.status === "ASSIGNED_TO_COURIER" && (
                <label>
                  <span>{i18nText("Курьер")}</span>
                  <select {...register("courierId")}>
                    <option value="">{i18nText("Текущий курьер")}</option>
                    {couriers.map((courier) => (
                      <option key={courier.id} value={courier.id}>
                        {personName(courier)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </section>

            <section className="assisted-order-card">
              <h3>{i18nText("Адрес и доставка")}</h3>
              <div className="assisted-customer-search">
                <input
                  value={addressQuery}
                  onChange={(event) => setAddressQuery(event.target.value)}
                  placeholder={i18nText("Официальный адрес")}
                />
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => setSubmittedAddressQuery(addressQuery.trim())}
                >
                  {i18nText("Найти")}</button>
              </div>
              {addressResults.data?.items.map((result) => (
                <button
                  className="secondary-button compact"
                  key={`${result.latitude}:${result.longitude}`}
                  type="button"
                  onClick={() => {
                    setCoordinates({
                      latitude: result.latitude,
                      longitude: result.longitude,
                    });
                    setAddressQuery(result.label);
                    setValue("address", result.label, {
                      shouldDirty: true,
                      shouldValidate: true,
                    });
                  }}
                >
                  {i18nText(result.label)}
                </button>
              ))}
              <DeliveryLocationPicker
                coordinates={coordinates}
                onChange={setCoordinates}
              />
              {quote.isFetching && (
                <p className="form-hint">
                  {i18nText("Обновляем официальный адрес и цену доставки…")}</p>
              )}
              {quote.data?.addressLine && (
                <p className="form-hint">
                  {i18nText("Официальный адрес точки:")}{" "}
                  <strong>{quote.data.addressLine}</strong>
                </p>
              )}
              <label>
                <span>{i18nText("Адрес в заказе")}</span>
                <textarea
                  {...register("address")}
                  aria-invalid={Boolean(errors.address)}
                />
                <FormFieldError message={i18nText(errors.address?.message)} />
              </label>
              <label>
                <span>{i18nText("Тарифный район")}</span>
                <select
                  {...register("deliveryEtrapId")}
                  aria-invalid={Boolean(errors.deliveryEtrapId)}
                >
                  <option value="">{i18nText("Выберите район")}</option>
                  {deliveryConfig.data?.welayats.map((welayat) => (
                    <optgroup key={welayat.id} label={welayat.nameRu}>
                      {welayat.etraps.map((etrap) => (
                        <option key={etrap.id} value={etrap.id}>
                          {etrap.nameRu} · {etrap.price.toFixed(2)} TMT
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <FormFieldError message={i18nText(errors.deliveryEtrapId?.message)} />
              </label>
              <div className="modal-grid assisted-address-details">
                <label>
                  <span>{i18nText("Подъезд")}</span>
                  <input {...register("entrance")} />
                </label>
                <label>
                  <span>{i18nText("Этаж")}</span>
                  <input {...register("floor")} />
                </label>
                <label>
                  <span>{i18nText("Квартира")}</span>
                  <input {...register("apartment")} />
                </label>
              </div>
              <label>
                <span>{i18nText("Комментарий к заказу")}</span>
                <textarea
                  data-testid="order-admin-edit-note"
                  {...register("customerNote")}
                  maxLength={500}
                  rows={3}
                  placeholder={i18nText("Например: без лука, соус отдельно")}
                  aria-describedby="order-admin-edit-note-hint"
                />
                <small id="order-admin-edit-note-hint">
                  {i18nText("До 500 символов. После сохранения распечатайте обновлённый чек.")}</small>
                <FormFieldError message={i18nText(errors.customerNote?.message)} />
              </label>
            </section>
          </div>
          {actions.adminEdit.error && (
            <div className="inline-alert" role="alert">
              {i18nText(actions.adminEdit.error.message)}
            </div>
          )}
          <div className="modal-actions">
            <button
              className="secondary-button"
              type="button"
              onClick={onClose}
            >
              {i18nText("Отмена")}</button>
            <button
              className="primary-button"
              data-testid="order-admin-edit-submit"
              disabled={!items.length || actions.adminEdit.isPending}
              type="submit"
            >
              {actions.adminEdit.isPending
                ? i18nText("Сохраняем…")
                : i18nText("Сохранить все изменения")}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
