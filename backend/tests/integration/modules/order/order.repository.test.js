const Order = require("../../../../src/modules/order/order.model");
const repository = require("../../../../src/modules/order/order.repository");

jest.mock("../../../../src/modules/order/order.model", () => ({
    create: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    countDocuments: jest.fn(),
    findOneAndUpdate: jest.fn(),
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
});
