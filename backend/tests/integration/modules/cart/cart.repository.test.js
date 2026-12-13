const Cart = require("../../../../src/modules/cart/cart.model");
const repository = require("../../../../src/modules/cart/cart.repository");

jest.mock("../../../../src/modules/cart/cart.model", () => ({
    create: jest.fn(),
    findOne: jest.fn(),
    findOneAndUpdate: jest.fn(),
}));

const createQuery = (resolvedValue = null) => {
    const query = {};
    for (const method of ["sort", "session"]) {
        query[method] = jest.fn().mockReturnThis();
    }
    query.lean = jest.fn().mockResolvedValue(resolvedValue);
    return query;
};

describe("Cart Repository", () => {
    const restaurantId = "64b000000000000000000001";
    const ownerId = "64b000000000000000000002";
    const shareToken = "a".repeat(32);
    const cartId = "64b000000000000000000003";
    const session = {};

    afterEach(() => jest.clearAllMocks());

    it("should create carts with and without a transaction session", async () => {
        Cart.create.mockResolvedValue([{ _id: cartId }]);

        const withSession = await repository.createCart({ restaurantId, ownerId }, session);
        const withoutSession = await repository.createCart({ restaurantId, ownerId });

        expect(withSession).toEqual({ _id: cartId });
        expect(withoutSession).toEqual({ _id: cartId });
        expect(Cart.create).toHaveBeenNthCalledWith(
            1,
            [{ restaurantId, ownerId }],
            { session }
        );
        expect(Cart.create).toHaveBeenNthCalledWith(
            2,
            [{ restaurantId, ownerId }],
            {}
        );
    });

    it("should fetch the newest cart of an owner inside one restaurant", async () => {
        const query = createQuery({ _id: cartId });
        Cart.findOne.mockReturnValue(query);

        await repository.getCartForOwner(restaurantId, ownerId);

        expect(Cart.findOne).toHaveBeenCalledWith({ restaurantId, ownerId });
        expect(query.sort).toHaveBeenCalledWith({ createdAt: -1 });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should fetch only active carts for creation checks", async () => {
        const query = createQuery(null);
        Cart.findOne.mockReturnValue(query);

        await repository.getActiveCartForOwner(restaurantId, ownerId);

        expect(Cart.findOne).toHaveBeenCalledWith({
            restaurantId,
            ownerId,
            status: "active",
        });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should fetch a cart by its share token inside one restaurant", async () => {
        const query = createQuery(null);
        Cart.findOne.mockReturnValue(query);

        await repository.getCartByShareToken(restaurantId, shareToken);

        expect(Cart.findOne).toHaveBeenCalledWith({ restaurantId, shareToken });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should update carts with validators and an optional session", async () => {
        const withSession = createQuery({ _id: cartId });
        const withoutSession = createQuery({ _id: cartId });
        Cart.findOneAndUpdate
            .mockReturnValueOnce(withSession)
            .mockReturnValueOnce(withoutSession);

        await repository.updateCart(
            { _id: cartId, status: "active" },
            { $set: { status: "locked" } },
            session
        );
        await repository.updateCart({ _id: cartId }, { $set: { items: [] } });

        expect(Cart.findOneAndUpdate).toHaveBeenNthCalledWith(
            1,
            { _id: cartId, status: "active" },
            { $set: { status: "locked" } },
            { returnDocument: "after", runValidators: true, session }
        );
        expect(Cart.findOneAndUpdate).toHaveBeenNthCalledWith(
            2,
            { _id: cartId },
            { $set: { items: [] } },
            { returnDocument: "after", runValidators: true }
        );
    });
});
