const mongoose = require("mongoose");

const { buildOrderQrCode } = require("../../../../src/modules/order/order.qr");
const { toOrderView } = require("../../../../src/modules/order/order.view");

describe("Order QR Code", () => {
    const restaurantId = new mongoose.Types.ObjectId();
    const orderId = new mongoose.Types.ObjectId();
    const customerId = new mongoose.Types.ObjectId();
    const cartId = new mongoose.Types.ObjectId();
    const now = new Date("2026-06-01T12:00:00.000Z");

    const makeOrder = (overrides = {}) => ({
        _id: orderId,
        restaurantId,
        customerId,
        cartId,
        status: "pending",
        isGroup: false,
        items: [],
        participants: [],
        totals: {
            itemCount: 0,
            quantity: 0,
            subtotalCents: 0,
            discountCents: 0,
            totalCents: 0,
        },
        statusUpdatedAt: now,
        createdAt: now,
        updatedAt: now,
        ...overrides,
    });

    it("should derive a deterministic payload from order identity and metadata", () => {
        const order = makeOrder();

        const first = buildOrderQrCode(order);
        const second = buildOrderQrCode({ ...order });

        expect(first).toBe(second);
        expect(typeof first).toBe("string");

        const parsed = new URL(first);
        expect(parsed.protocol).toBe("biteup:");
        expect(parsed.hostname).toBe("order");
        expect(parsed.pathname).toBe(`/${orderId.toString()}`);
        expect(parsed.searchParams.get("v")).toBe("1");
        expect(parsed.searchParams.get("restaurantId")).toBe(
            restaurantId.toString()
        );
        expect(parsed.searchParams.get("reference")).toBe(
            orderId.toString().slice(-8).toUpperCase()
        );
        expect(parsed.searchParams.get("status")).toBe("pending");
    });

    it("should not include customer identifiers or other sensitive data", () => {
        const order = makeOrder({ customerId: "secret-customer-id" });
        const payload = buildOrderQrCode(order);

        expect(payload).not.toContain(order.customerId.toString());
        expect(payload).not.toContain("secret-customer-id");
        expect(payload).not.toContain("customerId");
    });

    it("should change when the order identity or status changes", () => {
        const base = buildOrderQrCode(makeOrder());

        expect(buildOrderQrCode(makeOrder({ status: "completed" }))).not.toBe(base);
        expect(
            buildOrderQrCode(makeOrder({ _id: new mongoose.Types.ObjectId() }))
        ).not.toBe(base);
        expect(
            buildOrderQrCode(
                makeOrder({ restaurantId: new mongoose.Types.ObjectId() })
            )
        ).not.toBe(base);
    });

    it("should attach the qr code to the shared order view", () => {
        const order = makeOrder();
        const view = toOrderView(order);

        expect(view.qrCode).toBe(buildOrderQrCode(order));
        expect(view._id).toEqual(orderId);
        expect(view.restaurantId).toEqual(restaurantId);
        expect(view.status).toBe("pending");
        expect(view.createdAt).toEqual(now);
    });
});
