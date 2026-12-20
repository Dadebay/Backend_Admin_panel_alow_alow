import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/bootstrap";
import { Role } from "../src/generated/prisma/client";
import type { OrderResponseDto } from "../src/orders/orders-response.dto";
import { PrismaService } from "../src/prisma/prisma.service";

describe("view-only categories", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  let productId: string;
  let categoryId: string;
  let branchId: string;
  let etrapId: number;
  const tokens = new Map<Role, string>();
  const userIds: string[] = [];
  const customerPhone = "+99361009800";
  const location = {
    address: "View only test address",
    latitude: 37.95,
    longitude: 58.38,
  };
  const auth = (role = Role.CUSTOMER) => ({
    Authorization: `Bearer ${tokens.get(role)}`,
  });
  const body = (extra: Record<string, unknown> = {}) => ({
    items: [{ productId, quantity: 1 }],
    ...location,
    ...extra,
  });
  const create = (extra: Record<string, unknown> = {}) =>
    request(server).post("/api/v1/orders").set(auth()).send(body(extra));
  const edit = (
    order: OrderResponseDto,
    customerNote: unknown,
    role = Role.ADMIN,
  ) =>
    request(server)
      .patch(`/api/v1/orders/${order.id}/admin-edit`)
      .set(auth(role))
      .send({
        ...body(),
        deliveryEtrapId: etrapId,
        version: order.version,
        customerNote,
      });

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    await app.listen(0, "127.0.0.1");
    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Parameters<typeof request>[0];
    for (const [i, role] of Object.values(Role).entries()) {
      const user = await prisma.user.create({
        data: {
          phone:
            role === Role.CUSTOMER
              ? customerPhone
              : `+993610098${String(i + 1).padStart(2, "0")}`,
          role,
        },
      });
      userIds.push(user.id);
      tokens.set(
        role,
        await app
          .get(JwtService)
          .signAsync({ sub: user.id, phone: user.phone, role }),
      );
    }
    branchId = (
      await prisma.branch.create({
        data: { ...location, name: "View only test branch" },
      })
    ).id;
    productId = (
      await prisma.product.create({
        data: {
          name: "View only test dish",
          slug: "view-only-test-dish",
          description: "View only fixture",
          price: 10,
          category: {
            create: {
              name: "View only test",
              slug: "view-only-test",
              receiptPrinterIp: "192.168.0.86",
            },
          },
        },
      })
    ).id;
    categoryId = (
      await prisma.product.findUniqueOrThrow({ where: { id: productId } })
    ).categoryId;
    etrapId = (
      await prisma.etrap.create({
        data: {
          nameRu: "View only test etrap",
          nameTk: "View only test etrap",
          price: 15,
          isDeliveryEnabled: true,
          welayat: {
            create: { nameRu: "View only test", nameTk: "View only test" },
          },
        },
      })
    ).id;
  });

  afterAll(async () => {
    try {
      await prisma.user.updateMany({
        where: { id: { in: userIds } },
        data: { isActive: false },
      });
      await prisma.branch.update({
        where: { id: branchId },
        data: { isActive: false },
      });
      await prisma.product.update({
        where: { id: productId },
        data: { isActive: false },
      });
      await prisma.etrap.update({
        where: { id: etrapId },
        data: { isDeliveryEnabled: false },
      });
    } finally {
      await app.close();
    }
  });

  const setOrderable = (isOrderable: boolean, role = Role.ADMIN) =>
    request(server)
      .patch(`/api/v1/catalog/categories/${categoryId}`)
      .set(auth(role))
      .send({ isOrderable });
  const message =
    "One or more products are view-only and cannot be ordered in the app";

  it("defaults to orderable and lets only administrators change it", async () => {
    await create().expect(201);
    await setOrderable(false, Role.CUSTOMER).expect(403);
    const updated = await setOrderable(false).expect(200);
    expect(updated.body).toMatchObject({ isOrderable: false });
  });

  it("stays visible to customers with the flag", async () => {
    const products = await request(server)
      .get(`/api/v1/catalog/products?categoryId=${categoryId}`)
      .expect(200);
    expect(products.body).toEqual([
      expect.objectContaining({
        id: productId,
        category: expect.objectContaining({ isOrderable: false }) as unknown,
      }),
    ]);
  });

  it("rejects customer quotes and orders, including mixed baskets", async () => {
    const other = await prisma.product.create({
      data: {
        name: "Orderable dish",
        slug: "view-only-orderable-dish",
        description: "View only fixture",
        price: 10,
        category: { create: { name: "Orderable", slug: "view-only-other" } },
      },
    });
    const before = await prisma.order.count();
    const mixed = {
      items: [
        { productId: other.id, quantity: 1 },
        { productId, quantity: 1 },
      ],
    };
    for (const extra of [{}, mixed]) {
      const order = await create(extra).expect(400);
      expect(order.body).toMatchObject({ message });
      const quote = await request(server)
        .post("/api/v1/orders/quote")
        .set(auth())
        .send({ items: body(extra).items })
        .expect(400);
      expect(quote.body).toMatchObject({ message });
    }
    expect(await prisma.order.count()).toBe(before);
    await create({ items: [{ productId: other.id, quantity: 1 }] }).expect(201);
    await prisma.product.update({
      where: { id: other.id },
      data: { isActive: false },
    });
  });

  it("keeps staff quotes, phone orders and administrator edits working", async () => {
    await request(server)
      .post("/api/v1/orders/quote")
      .set(auth(Role.OPERATOR))
      .send({ items: body().items })
      .expect(200);
    const response = await request(server)
      .post("/api/v1/orders/assisted")
      .set(auth(Role.OPERATOR))
      .send(body({ customerPhone }))
      .expect(201);
    await edit(response.body as OrderResponseDto, "Edited").expect(200);
  });

  it("sells a dish that is also in an orderable category", async () => {
    const admin = (method: "post" | "patch", path: string, data: object) => {
      const url = `/api/v1/catalog/${path}`;
      const agent = request(server);
      return (method === "post" ? agent.post(url) : agent.patch(url))
        .set(auth(Role.ADMIN))
        .send(data);
    };
    const dough = (
      await admin("post", "categories", { name: "View only dough" }).expect(201)
    ).body as { id: string };
    const setExtra = (extraCategoryIds: unknown) =>
      admin("patch", `products/${productId}`, { extraCategoryIds });

    await setExtra([categoryId]).expect(400);
    await setExtra([productId]).expect(400);
    const foreign = await prisma.cafe.create({
      data: {
        name: "View only cafe",
        slug: "view-only-cafe",
        isActive: false,
        categories: { create: { name: "Foreign", slug: "view-only-foreign" } },
      },
      include: { categories: true },
    });
    // Another cafe's category works too, but only while that cafe is shown.
    const foreignCategory = foreign.categories[0];
    const inForeign = async (query: string) =>
      (
        (
          await request(server)
            .get(`/api/v1/catalog/products?${query}`)
            .expect(200)
        ).body as { id: string }[]
      ).map(({ id }) => id);
    const { cafeId } = await prisma.category.findUniqueOrThrow({
      where: { id: categoryId },
    });
    await setExtra([foreignCategory.id]).expect(200);
    expect(await inForeign(`cafeId=${foreign.id}`)).toEqual([]);
    await create().expect(400);
    await prisma.cafe.update({
      where: { id: foreign.id },
      data: { isActive: true },
    });
    expect(await inForeign(`cafeId=${foreign.id}`)).toEqual([productId]);
    expect(
      await inForeign(`cafeId=${foreign.id}&categoryId=${foreignCategory.id}`),
    ).toEqual([productId]);
    expect(
      await inForeign(`cafeId=${foreign.id}&categoryId=${categoryId}`),
    ).toEqual([]);
    expect(await inForeign(`cafeId=${cafeId}`)).toContain(productId);
    await create().expect(201);
    await setExtra([]).expect(200);
    await prisma.cafe.update({
      where: { id: foreign.id },
      data: { isActive: false },
    });

    await create().expect(400);
    await setExtra([dough.id]).expect(200);
    const listed = await request(server)
      .get(`/api/v1/catalog/products?categoryId=${dough.id}`)
      .expect(200);
    expect(listed.body).toEqual([
      expect.objectContaining({
        id: productId,
        categoryId,
        extraCategories: [
          { id: dough.id, name: "View only dough", isOrderable: true },
        ],
      }),
    ]);
    await create().expect(201);

    // Unrelated edits keep the link; a hidden category no longer sells it.
    await setExtra(null).expect(200);
    await admin("patch", `products/${productId}`, { price: 11 }).expect(200);
    await create().expect(201);
    await admin("patch", `categories/${dough.id}`, { isActive: false }).expect(
      200,
    );
    await create().expect(400);
    await admin("patch", `categories/${dough.id}`, { isActive: true }).expect(
      200,
    );
    await setExtra([]).expect(200);
    await create().expect(400);
  });

  it("accepts customer orders again once switched back on", async () => {
    await setOrderable(true).expect(200);
    await create().expect(201);
  });
});
