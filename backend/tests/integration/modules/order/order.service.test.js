const mongoose = require("mongoose");

const service = require("../../../../src/modules/order/order.service");
const orderRepo = require("../../../../src/modules/order/order.repository");
const cartRepo = require("../../../../src/modules/cart/cart.repository");
const restaurantService = require("../../../../src/modules/restaurant/restaurant.service");
const AppError = require("../../../../src/core/utils/AppError");
const restaurantRepo = require("../../../../src/modules/restaurant/restaurant.repository");
const { emitNotification } = require("../../../../src/modules/notification/notification.service");

jest.mock("../../../../src/modules/order/order.repository", () => ({
    createOrder: jest.fn(),
    getOrder: jest.fn(),
    listOrders: jest.fn(),
    countOrders: jest.fn(),
    updateOrder: jest.fn(),
}));
jest.mock("../../../../src/modules/cart/cart.repository", () => ({
    getCartForOwner: jest.fn(),
    updateCart: jest.fn(),
}));
jest.mock("../../../../src/modules/restaurant/restaurant.service", () => ({
    getPublicRestaurant: jest.fn(),
}));
jest.mock("../../../../src/modules/restaurant/restaurant.repository", () => ({
    getRestaurantById: jest.fn(),
}));
jest.mock("../../../../src/modules/notification/notification.service", () => ({
    emitNotification: jest.fn(),
}));

describe("Order Service", () => {
    const restaurantId = new mongoose.Types.ObjectId();
    const otherRestaurantId = new mongoose.Types.ObjectId();
    const cartId = new mongoose.Types.ObjectId();
    const orderId = new mongoose.Types.ObjectId();
    const customerId = new mongoose.Types.ObjectId();
    const friendId = new mongoose.Types.ObjectId();
    const itemId = new mongoose.Types.ObjectId();
    const otherItemId = new mongoose.Types.ObjectId();
    const offerId = new mongoose.Types.ObjectId();
    const now = new Date("2026-05-01T12:00:00.000Z");

    const ownerId = new mongoose.Types.ObjectId();
    const customer = { _id: customerId };
    const restaurant = { _id: restaurantId, ownerId, name: "Nubaria Grill" };

    const makeCartLine = (overrides = {}) => ({
        itemId,
        participantId: customerId,
        name: "Beef Burger",
        quantity: 2,
        unitOriginalPriceCents: 1999,
        unitDiscountCents: 300,
        unitFinalPriceCents: 1699,
        offerId,
        offerTitle: "Weekend Deal",
        addedAt: now,
        ...overrides,
    });

    const makeCart = (overrides = {}) => ({
        _id: cartId,
        restaurantId,
        ownerId: customerId,
        status: "locked",
        isGroup: false,
        shareToken: null,
        participants: [{ userId: customerId, joinedAt: now }],
        items: [makeCartLine()],
        lockedAt: now,
        createdAt: now,
        updatedAt: now,
        ...overrides,
    });

    const makeOrder = (overrides = {}) => ({
        _id: orderId,
        restaurantId,
        customerId,
        cartId,
        status: "pending",
        isGroup: false,
        items: [makeCartLine()],
        participants: [
            {
                userId: customerId,
                itemCount: 1,
                quantity: 2,
                subtotalCents: 3998,
                discountCents: 600,
                totalCents: 3398,
            },
        ],
        totals: {
            itemCount: 1,
            quantity: 2,
            subtotalCents: 3998,
            discountCents: 600,
            totalCents: 3398,
        },
        statusUpdatedAt: now,
        createdAt: now,
        updatedAt: now,
        ...overrides,
    });

    beforeEach(() => {
        jest.clearAllMocks();
        restaurantService.getPublicRestaurant.mockResolvedValue({
            _id: restaurantId,
            ownerId,
            name: "Nubaria Grill",
        });
        restaurantRepo.getRestaurantById.mockResolvedValue(restaurant);
        cartRepo.getCartForOwner.mockResolvedValue(makeCart());
        cartRepo.updateCart.mockImplementation(async (filter, update) =>
            makeCart({ ...update.$set })
        );
        orderRepo.createOrder.mockImplementation(async data => makeOrder(data));
        orderRepo.getOrder.mockResolvedValue(makeOrder());
        orderRepo.listOrders.mockResolvedValue([makeOrder()]);
        orderRepo.countOrders.mockResolvedValue(1);
        orderRepo.updateOrder.mockImplementation(async (filter, update) =>
            makeOrder({ ...update.$set })
        );
    });

    describe("createOrder", () => {
        it("should convert the locked cart and snapshot prices in cents", async () => {
            const order = await service.createOrder(restaurantId.toString(), customer);

            expect(restaurantService.getPublicRestaurant).toHaveBeenCalledWith(
                restaurantId.toString()
            );
            expect(cartRepo.getCartForOwner).toHaveBeenCalledWith(
                restaurantId.toString(),
                customerId
            );
            expect(cartRepo.updateCart).toHaveBeenCalledWith(
                { _id: cartId, status: "locked" },
                { $set: { status: "checked_out" } }
            );
            expect(orderRepo.createOrder).toHaveBeenCalledWith(
                expect.objectContaining({
                    restaurantId: restaurantId.toString(),
                    customerId,
                    cartId,
                    isGroup: false,
                    items: [
                        expect.objectContaining({
                            itemId,
                            participantId: customerId,
                            name: "Beef Burger",
                            quantity: 2,
                            unitOriginalPriceCents: 1999,
                            unitDiscountCents: 300,
                            unitFinalPriceCents: 1699,
                            offerId,
                            offerTitle: "Weekend Deal",
                        }),
                    ],
                    participants: [
                        {
                            userId: customerId,
                            itemCount: 1,
                            quantity: 2,
                            subtotalCents: 3998,
                            discountCents: 600,
                            totalCents: 3398,
                        },
                    ],
                    totals: {
                        itemCount: 1,
                        quantity: 2,
                        subtotalCents: 3998,
                        discountCents: 600,
                        totalCents: 3398,
                    },
                })
            );
            expect(order.status).toBe("pending");
            expect(order.items[0]).toEqual(
                expect.objectContaining({
                    lineOriginalPriceCents: 3998,
                    lineDiscountCents: 600,
                    lineFinalPriceCents: 3398,
                    offer: { _id: offerId, title: "Weekend Deal" },
                })
            );
        });

        it("should snapshot each participant share of a group cart", async () => {
            cartRepo.getCartForOwner.mockResolvedValueOnce(
                makeCart({
                    isGroup: true,
                    shareToken: "a".repeat(32),
                    participants: [{ userId: customerId }, { userId: friendId }],
                    items: [
                        makeCartLine(),
                        makeCartLine({
                            itemId: otherItemId,
                            participantId: friendId,
                            name: "Chicken Wrap",
                            quantity: 1,
                            unitOriginalPriceCents: 1200,
                            unitDiscountCents: 0,
                            unitFinalPriceCents: 1200,
                            offerId: null,
                            offerTitle: null,
                        }),
                    ],
                })
            );

            await service.createOrder(restaurantId.toString(), customer);

            const snapshot = orderRepo.createOrder.mock.calls[0][0];
            expect(snapshot.isGroup).toBe(true);
            expect(snapshot.totals).toEqual({
                itemCount: 2,
                quantity: 3,
                subtotalCents: 5198,
                discountCents: 600,
                totalCents: 4598,
            });
            expect(snapshot.participants).toEqual([
                {
                    userId: customerId,
                    itemCount: 1,
                    quantity: 2,
                    subtotalCents: 3998,
                    discountCents: 600,
                    totalCents: 3398,
                },
                {
                    userId: friendId,
                    itemCount: 1,
                    quantity: 1,
                    subtotalCents: 1200,
                    discountCents: 0,
                    totalCents: 1200,
                },
            ]);
        });

        it("should reject an empty locked cart before changing its state", async () => {
            cartRepo.getCartForOwner.mockResolvedValueOnce(makeCart({ items: [] }));

            await expect(
                service.createOrder(restaurantId.toString(), customer)
            ).rejects.toMatchObject({ status: 400, message: "Cart is empty" });
            expect(cartRepo.updateCart).not.toHaveBeenCalled();
            expect(orderRepo.createOrder).not.toHaveBeenCalled();
        });

        it("should reject carts that are not locked", async () => {
            cartRepo.getCartForOwner.mockResolvedValueOnce(makeCart({ status: "active" }));
            await expect(
                service.createOrder(restaurantId.toString(), customer)
            ).rejects.toMatchObject({ status: 409, message: "Cart is not locked" });

            cartRepo.getCartForOwner.mockResolvedValueOnce(
                makeCart({ status: "checked_out" })
            );
            await expect(
                service.createOrder(restaurantId.toString(), customer)
            ).rejects.toMatchObject({
                status: 409,
                message: "Cart is already checked out",
            });

            cartRepo.getCartForOwner.mockResolvedValueOnce(
                makeCart({ status: "abandoned" })
            );
            await expect(
                service.createOrder(restaurantId.toString(), customer)
            ).rejects.toMatchObject({ status: 409, message: "Cart is not locked" });

            expect(cartRepo.updateCart).not.toHaveBeenCalled();
        });

        it("should 404 when the customer has no cart in this restaurant", async () => {
            cartRepo.getCartForOwner.mockResolvedValueOnce(null);

            await expect(
                service.createOrder(restaurantId.toString(), customer)
            ).rejects.toMatchObject({ status: 404, message: "Cart not found" });
        });

        it("should 409 when a concurrent request already checked the cart out", async () => {
            cartRepo.updateCart.mockResolvedValueOnce(null);

            await expect(
                service.createOrder(restaurantId.toString(), customer)
            ).rejects.toMatchObject({ status: 409, message: "Cart is not locked" });
            expect(orderRepo.createOrder).not.toHaveBeenCalled();
        });

        it("should restore the cart lock when order creation fails", async () => {
            orderRepo.createOrder.mockRejectedValueOnce(
                new AppError(500, "Order write failed")
            );

            await expect(
                service.createOrder(restaurantId.toString(), customer)
            ).rejects.toMatchObject({ status: 500, message: "Order write failed" });

            expect(cartRepo.updateCart).toHaveBeenLastCalledWith(
                { _id: cartId, status: "checked_out" },
                { $set: { status: "locked" } }
            );
        });

        it("should gate on the public restaurant before reading the cart", async () => {
            restaurantService.getPublicRestaurant.mockRejectedValueOnce(
                new AppError(404, "Restaurant not found")
            );

            await expect(
                service.createOrder(restaurantId.toString(), customer)
            ).rejects.toMatchObject({ status: 404, message: "Restaurant not found" });
            expect(cartRepo.getCartForOwner).not.toHaveBeenCalled();
        });
    });

    describe("listMyOrders and getMyOrder", () => {
        it("should list only the customer orders with pagination", async () => {
            const result = await service.listMyOrders(
                restaurantId.toString(),
                customer,
                { status: "pending", page: 2, limit: 5 }
            );

            expect(orderRepo.listOrders).toHaveBeenCalledWith(
                { restaurantId: restaurantId.toString(), customerId, status: "pending" },
                { skip: 5, limit: 5 }
            );
            expect(orderRepo.countOrders).toHaveBeenCalledWith({
                restaurantId: restaurantId.toString(),
                customerId,
                status: "pending",
            });
            expect(result.pagination).toEqual({ page: 2, limit: 5, total: 1 });
            expect(result.orders[0].totals.totalCents).toBe(3398);
        });

        it("should list a customer's orders across all restaurants without a restaurant filter", async () => {
            for (const scope of [undefined, null]) {
                jest.clearAllMocks();
                orderRepo.listOrders.mockResolvedValue([makeOrder()]);
                orderRepo.countOrders.mockResolvedValue(1);

                const result = await service.listMyOrders(scope, customer, {
                    status: "pending",
                    page: 1,
                    limit: 10,
                });

                expect(orderRepo.listOrders).toHaveBeenCalledWith(
                    { customerId, status: "pending" },
                    { skip: 0, limit: 10 }
                );
                expect(orderRepo.countOrders).toHaveBeenCalledWith({
                    customerId,
                    status: "pending",
                });
                expect(result.pagination).toEqual({ page: 1, limit: 10, total: 1 });
                expect(result.orders[0].totals.totalCents).toBe(3398);
            }
        });

        it("should reject an invalid restaurant scope without querying orders", async () => {
            await expect(
                service.listMyOrders("bad-id", customer, {})
            ).rejects.toMatchObject({
                status: 400,
                message: "Invalid restaurant id",
            });
            await expect(
                service.getMyOrder("bad-id", customer, orderId.toString())
            ).rejects.toMatchObject({
                status: 400,
                message: "Invalid restaurant id",
            });
            expect(orderRepo.listOrders).not.toHaveBeenCalled();
            expect(orderRepo.getOrder).not.toHaveBeenCalled();
        });

        it("should reject invalid list filters and order ids", async () => {
            await expect(
                service.listMyOrders(restaurantId.toString(), customer, { status: "shipped" })
            ).rejects.toMatchObject({ status: 400, message: "Invalid order filters" });

            await expect(
                service.listMyOrders(undefined, customer, { customerId: "someone-else" })
            ).rejects.toMatchObject({ status: 400, message: "Invalid order filters" });

            await expect(
                service.getMyOrder(restaurantId.toString(), customer, "bad-id")
            ).rejects.toMatchObject({ status: 400, message: "Invalid order id" });
        });

        it("should hide orders outside the customer scope", async () => {
            orderRepo.getOrder.mockResolvedValueOnce(null);

            await expect(
                service.getMyOrder(restaurantId.toString(), customer, orderId.toString())
            ).rejects.toMatchObject({ status: 404, message: "Order not found" });
            expect(orderRepo.getOrder).toHaveBeenCalledWith({
                _id: orderId.toString(),
                restaurantId: restaurantId.toString(),
                customerId,
            });
        });

        it("should return the customer order view", async () => {
            const order = await service.getMyOrder(
                restaurantId.toString(),
                customer,
                orderId.toString()
            );

            expect(order._id).toEqual(orderId);
            expect(order.customerId).toEqual(customerId);
            expect(order.items[0].offer).toEqual({
                _id: offerId,
                title: "Weekend Deal",
            });
        });

        it("should fetch a customer order across restaurants when no scope is given", async () => {
            const order = await service.getMyOrder(
                null,
                customer,
                orderId.toString()
            );

            expect(orderRepo.getOrder).toHaveBeenCalledWith({
                _id: orderId.toString(),
                customerId,
            });
            expect(order._id).toEqual(orderId);
        });

        it("should expose a deterministic qr code without customer data", async () => {
            const created = await service.createOrder(
                restaurantId.toString(),
                customer
            );
            const fetched = await service.getMyOrder(
                restaurantId.toString(),
                customer,
                orderId.toString()
            );

            expect(typeof created.qrCode).toBe("string");
            expect(created.qrCode).toContain(orderId.toString());
            expect(created.qrCode).toContain(restaurantId.toString());
            expect(created.qrCode).not.toContain(customerId.toString());
            expect(fetched.qrCode).toBe(created.qrCode);
        });
    });

    describe("cancelMyOrder", () => {
        it("should cancel a pending order with a conditional update", async () => {
            const order = await service.cancelMyOrder(
                restaurantId.toString(),
                customer,
                orderId.toString()
            );

            expect(orderRepo.getOrder).toHaveBeenCalledWith({
                _id: orderId.toString(),
                restaurantId: restaurantId.toString(),
                customerId,
            });
            expect(orderRepo.updateOrder).toHaveBeenCalledWith(
                {
                    _id: orderId.toString(),
                    restaurantId: restaurantId.toString(),
                    customerId,
                    status: "pending",
                },
                expect.objectContaining({
                    $set: expect.objectContaining({ status: "cancelled" }),
                })
            );
            expect(order.status).toBe("cancelled");
        });

        it("should cancel a pending order across restaurants with an atomic ownership filter", async () => {
            const order = await service.cancelMyOrder(
                undefined,
                customer,
                orderId.toString()
            );

            expect(orderRepo.getOrder).toHaveBeenCalledWith({
                _id: orderId.toString(),
                customerId,
            });
            expect(orderRepo.updateOrder).toHaveBeenCalledWith(
                { _id: orderId.toString(), customerId, status: "pending" },
                expect.objectContaining({
                    $set: expect.objectContaining({ status: "cancelled" }),
                })
            );
            expect(order.status).toBe("cancelled");
        });

        it("should reject an invalid restaurant scope on cancel without querying orders", async () => {
            await expect(
                service.cancelMyOrder("bad-id", customer, orderId.toString())
            ).rejects.toMatchObject({
                status: 400,
                message: "Invalid restaurant id",
            });
            expect(orderRepo.getOrder).not.toHaveBeenCalled();
            expect(orderRepo.updateOrder).not.toHaveBeenCalled();
        });

        it("should reject cross-restaurant cancellation after the order moved on", async () => {
            orderRepo.getOrder.mockResolvedValueOnce(makeOrder({ status: "accepted" }));

            await expect(
                service.cancelMyOrder(null, customer, orderId.toString())
            ).rejects.toMatchObject({ status: 409, message: "Order cannot be cancelled" });
            expect(orderRepo.updateOrder).not.toHaveBeenCalled();
        });

        it("should reject cancellation after the order moved on", async () => {
            orderRepo.getOrder.mockResolvedValueOnce(makeOrder({ status: "accepted" }));

            await expect(
                service.cancelMyOrder(restaurantId.toString(), customer, orderId.toString())
            ).rejects.toMatchObject({ status: 409, message: "Order cannot be cancelled" });
            expect(orderRepo.updateOrder).not.toHaveBeenCalled();
        });

        it("should reject terminal orders and lost cancellation races", async () => {
            orderRepo.getOrder.mockResolvedValueOnce(makeOrder({ status: "cancelled" }));
            await expect(
                service.cancelMyOrder(restaurantId.toString(), customer, orderId.toString())
            ).rejects.toMatchObject({ status: 409, message: "Order cannot be cancelled" });

            orderRepo.getOrder.mockResolvedValueOnce(makeOrder());
            orderRepo.updateOrder.mockResolvedValueOnce(null);
            await expect(
                service.cancelMyOrder(restaurantId.toString(), customer, orderId.toString())
            ).rejects.toMatchObject({ status: 409, message: "Order cannot be cancelled" });
        });

        it("should 404 for a missing or foreign order", async () => {
            orderRepo.getOrder.mockResolvedValueOnce(null);

            await expect(
                service.cancelMyOrder(restaurantId.toString(), customer, orderId.toString())
            ).rejects.toMatchObject({ status: 404, message: "Order not found" });

            orderRepo.getOrder.mockResolvedValueOnce(null);
            await expect(
                service.cancelMyOrder(null, customer, orderId.toString())
            ).rejects.toMatchObject({ status: 404, message: "Order not found" });
        });
    });

    describe("restaurant order management", () => {
        it("should list orders inside one restaurant", async () => {
            const result = await service.listRestaurantOrders(restaurant, {});

            expect(orderRepo.listOrders).toHaveBeenCalledWith(
                { restaurantId: restaurantId },
                { skip: 0, limit: 20 }
            );
            expect(result.orders).toHaveLength(1);
            expect(result.pagination).toEqual({ page: 1, limit: 20, total: 1 });
        });

        it("should isolate gets to the restaurant", async () => {
            await service.getRestaurantOrder(restaurant, orderId.toString());

            expect(orderRepo.getOrder).toHaveBeenCalledWith({
                _id: orderId.toString(),
                restaurantId,
            });

            orderRepo.getOrder.mockResolvedValueOnce(null);
            await expect(
                service.getRestaurantOrder(restaurant, orderId.toString())
            ).rejects.toMatchObject({ status: 404, message: "Order not found" });
        });

        it("should accept a valid status transition", async () => {
            const order = await service.updateOrderStatus(
                restaurant,
                orderId.toString(),
                "accepted"
            );

            expect(orderRepo.updateOrder).toHaveBeenCalledWith(
                { _id: orderId.toString(), restaurantId, status: "pending" },
                expect.objectContaining({
                    $set: expect.objectContaining({ status: "accepted" }),
                })
            );
            expect(order.status).toBe("accepted");
            expect(emitNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    recipientUserId: customerId.toString(),
                    type: "order_status_changed",
                    message: "Your order is now accepted.",
                    refType: "order",
                    refId: orderId.toString(),
                })
            );
        });

        it("should reject invalid jumps and terminal mutations", async () => {
            await expect(
                service.updateOrderStatus(restaurant, orderId.toString(), "ready")
            ).rejects.toMatchObject({
                status: 409,
                message: "Invalid order status transition",
            });

            orderRepo.getOrder.mockResolvedValueOnce(makeOrder({ status: "completed" }));
            await expect(
                service.updateOrderStatus(restaurant, orderId.toString(), "cancelled")
            ).rejects.toMatchObject({
                status: 409,
                message: "Invalid order status transition",
            });

            orderRepo.getOrder.mockResolvedValueOnce(makeOrder({ status: "cancelled" }));
            await expect(
                service.updateOrderStatus(restaurant, orderId.toString(), "accepted")
            ).rejects.toMatchObject({
                status: 409,
                message: "Invalid order status transition",
            });
            expect(orderRepo.updateOrder).not.toHaveBeenCalled();
        });

        it("should reject lost status races and unknown orders", async () => {
            orderRepo.updateOrder.mockResolvedValueOnce(null);
            await expect(
                service.updateOrderStatus(restaurant, orderId.toString(), "accepted")
            ).rejects.toMatchObject({ status: 409, message: "Order status changed" });

            orderRepo.getOrder.mockResolvedValueOnce(null);
            await expect(
                service.updateOrderStatus(restaurant, orderId.toString(), "accepted")
            ).rejects.toMatchObject({ status: 404, message: "Order not found" });

            await expect(
                service.updateOrderStatus(restaurant, "bad-id", "accepted")
            ).rejects.toMatchObject({ status: 400, message: "Invalid order id" });
        });

        it("should keep restaurant filters separate", async () => {
            await service.listRestaurantOrders(
                { _id: otherRestaurantId },
                { status: "ready" }
            );

            expect(orderRepo.listOrders).toHaveBeenCalledWith(
                { restaurantId: otherRestaurantId, status: "ready" },
                { skip: 0, limit: 20 }
            );
        });
    });
});
