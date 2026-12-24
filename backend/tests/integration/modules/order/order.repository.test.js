const mongoose = require("mongoose");

const Order = require("../../../../src/modules/order/order.model");
const repository = require("../../../../src/modules/order/order.repository");

jest.mock("../../../../src/modules/order/order.model", () => ({
    create: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    countDocuments: jest.fn(),
    findOneAndUpdate: jest.fn(),
    aggregate: jest.fn(),
}));

const createQuery = (resolvedValue = null) => {
    const query = {};
    for (const method of ["sort", "skip", "limit", "session"]) {
        query[method] = jest.fn().mockReturnThis();
    }
    query.lean = jest.fn().mockResolvedValue(resolvedValue);
    return query;
};

describe("Order Repository", () => {
    const restaurantId = "64b000000000000000000001";
    const customerId = "64b000000000000000000002";
    const orderId = "64b000000000000000000003";
    const session = {};

    afterEach(() => jest.clearAllMocks());

    it("should create orders with and without a transaction session", async () => {
        Order.create.mockResolvedValue([{ _id: orderId }]);

        const withSession = await repository.createOrder({ customerId }, session);
        const withoutSession = await repository.createOrder({ customerId });

        expect(withSession).toEqual({ _id: orderId });
        expect(withoutSession).toEqual({ _id: orderId });
        expect(Order.create).toHaveBeenNthCalledWith(1, [{ customerId }], { session });
        expect(Order.create).toHaveBeenNthCalledWith(2, [{ customerId }], {});
    });

    it("should fetch one order by filter", async () => {
        const query = createQuery({ _id: orderId });
        Order.findOne.mockReturnValue(query);

        const order = await repository.getOrder({
            _id: orderId,
            restaurantId,
            customerId,
        });

        expect(order).toEqual({ _id: orderId });
        expect(Order.findOne).toHaveBeenCalledWith({
            _id: orderId,
            restaurantId,
            customerId,
        });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should list newest orders first with pagination", async () => {
        const query = createQuery([{ _id: orderId }]);
        Order.find.mockReturnValue(query);

        const orders = await repository.listOrders(
            { restaurantId, status: "pending" },
            { skip: 20, limit: 10 }
        );

        expect(orders).toEqual([{ _id: orderId }]);
        expect(Order.find).toHaveBeenCalledWith({ restaurantId, status: "pending" });
        expect(query.sort).toHaveBeenCalledWith({ createdAt: -1 });
        expect(query.skip).toHaveBeenCalledWith(20);
        expect(query.limit).toHaveBeenCalledWith(10);
        expect(query.lean).toHaveBeenCalled();
    });

    it("should count orders for one filter", async () => {
        Order.countDocuments.mockResolvedValue(3);

        const total = await repository.countOrders({ customerId });

        expect(total).toBe(3);
        expect(Order.countDocuments).toHaveBeenCalledWith({ customerId });
    });

    it("should update orders with validators and an optional session", async () => {
        const withSession = createQuery({ _id: orderId });
        const withoutSession = createQuery({ _id: orderId });
        Order.findOneAndUpdate
            .mockReturnValueOnce(withSession)
            .mockReturnValueOnce(withoutSession);

        await repository.updateOrder(
            { _id: orderId, status: "pending" },
            { $set: { status: "accepted" } },
            session
        );
        await repository.updateOrder({ _id: orderId }, { $set: { status: "cancelled" } });

        expect(Order.findOneAndUpdate).toHaveBeenNthCalledWith(
            1,
            { _id: orderId, status: "pending" },
            { $set: { status: "accepted" } },
            { returnDocument: "after", runValidators: true, session }
        );
        expect(Order.findOneAndUpdate).toHaveBeenNthCalledWith(
            2,
            { _id: orderId },
            { $set: { status: "cancelled" } },
            { returnDocument: "after", runValidators: true }
        );
    });

    it("should aggregate order status counts and cents with a cast restaurant id", async () => {
        Order.aggregate.mockResolvedValue([
            { _id: "completed", count: 2, totalCents: 5000 },
        ]);

        const rows = await repository.getOrderStatusSummary(restaurantId);

        const pipeline = Order.aggregate.mock.calls[0][0];
        expect(rows).toEqual([
            { _id: "completed", count: 2, totalCents: 5000 },
        ]);
        expect(pipeline[0].$match.restaurantId).toEqual(
            new mongoose.Types.ObjectId(restaurantId)
        );
        expect(pipeline[0].$match.createdAt).toBeUndefined();
        expect(pipeline[1].$group).toEqual({
            _id: "$status",
            count: { $sum: 1 },
            totalCents: { $sum: "$totals.totalCents" },
        });
    });

    it("should scope the order status aggregation to a date range", async () => {
        const from = new Date("2026-06-01T00:00:00.000Z");
        const to = new Date("2026-06-30T23:59:59.000Z");
        Order.aggregate.mockResolvedValue([]);

        await repository.getOrderStatusSummary(restaurantId, { from, to });

        const match = Order.aggregate.mock.calls[0][0][0].$match;
        expect(match.restaurantId).toEqual(
            new mongoose.Types.ObjectId(restaurantId)
        );
        expect(match.createdAt).toEqual({ $gte: from, $lte: to });
    });

    it("should aggregate top ordered items from non-issue order snapshots", async () => {
        Order.aggregate.mockResolvedValue([
            {
                itemId: "64b000000000000000000009",
                name: "Beef Burger",
                quantity: 5,
                orderCount: 2,
                totalCents: 8495,
            },
        ]);

        const rows = await repository.getTopOrderedItems(restaurantId);

        const pipeline = Order.aggregate.mock.calls[0][0];
        expect(rows).toHaveLength(1);
        expect(pipeline[0].$match).toEqual({
            restaurantId: new mongoose.Types.ObjectId(restaurantId),
            status: { $nin: ["cancelled", "rejected"] },
        });
        expect(pipeline[1]).toEqual({ $sort: { createdAt: -1 } });
        expect(pipeline[2]).toEqual({ $unwind: "$items" });
        expect(pipeline[3].$group).toEqual({
            _id: "$items.itemId",
            name: { $first: "$items.name" },
            quantity: { $sum: "$items.quantity" },
            orderIds: { $addToSet: "$_id" },
            totalCents: {
                $sum: {
                    $multiply: [
                        "$items.unitFinalPriceCents",
                        "$items.quantity",
                    ],
                },
            },
        });
        expect(pipeline[4].$project).toEqual({
            _id: 0,
            itemId: "$_id",
            name: 1,
            quantity: 1,
            orderCount: { $size: "$orderIds" },
            totalCents: 1,
        });
        expect(pipeline[5]).toEqual({
            $sort: { quantity: -1, totalCents: -1, name: 1 },
        });
        expect(pipeline[6]).toEqual({ $limit: 5 });
    });

    it("should apply insight date and limit filters", async () => {
        const from = new Date("2026-06-01T00:00:00.000Z");
        const to = new Date("2026-06-30T23:59:59.000Z");
        Order.aggregate.mockResolvedValue([]);

        await repository.getTopOrderedItems(restaurantId, {
            from,
            to,
            limit: 3,
        });

        const pipeline = Order.aggregate.mock.calls[0][0];
        expect(pipeline[0].$match.createdAt).toEqual({ $gte: from, $lte: to });
        expect(pipeline[6]).toEqual({ $limit: 3 });
    });

    it("should aggregate platform order status counts and cents without a tenant filter", async () => {
        Order.aggregate.mockResolvedValue([
            { _id: "completed", count: 4, totalCents: 9000 },
        ]);

        const rows = await repository.getPlatformOrderStatusSummary();

        expect(rows).toEqual([
            { _id: "completed", count: 4, totalCents: 9000 },
        ]);
        const pipeline = Order.aggregate.mock.calls[0][0];
        expect(pipeline[0]).toEqual({ $match: {} });
        expect(pipeline[1].$group).toEqual({
            _id: "$status",
            count: { $sum: 1 },
            totalCents: { $sum: "$totals.totalCents" },
        });
    });
});
