const MenuItem = require("../../../../src/modules/menu/menuItem.model");
const repository = require("../../../../src/modules/menu/menuItem.repository");

jest.mock("../../../../src/modules/menu/menuItem.model", () => ({
    create: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    findOneAndUpdate: jest.fn(),
    findOneAndDelete: jest.fn(),
    countDocuments: jest.fn(),
}));

const createQuery = () => {
    const query = {};
    for (const method of ["sort", "session", "lean"]) {
        query[method] = jest.fn().mockReturnThis();
    }
    return query;
};

describe("Menu Item Repository", () => {
    const restaurantId = "64b000000000000000000001";
    const categoryId = "64b000000000000000000002";
    const itemId = "64b000000000000000000003";
    const session = {};

    afterEach(() => jest.clearAllMocks());

    it("should create items inside the caller's transaction", async () => {
        MenuItem.create.mockResolvedValue([{ _id: itemId }]);

        await repository.createItem({ restaurantId, categoryId, name: "Burger" }, session);

        expect(MenuItem.create).toHaveBeenCalledWith(
            [{ restaurantId, categoryId, name: "Burger" }],
            { session }
        );
    });

    it("should create items without a session when none is provided", async () => {
        MenuItem.create.mockResolvedValue([{ _id: itemId }]);

        await repository.createItem({ restaurantId, categoryId, name: "Burger" });

        expect(MenuItem.create).toHaveBeenCalledWith(
            [{ restaurantId, categoryId, name: "Burger" }],
            {}
        );
    });

    it("should look up items scoped to the restaurant", async () => {
        const query = createQuery();
        MenuItem.findOne.mockReturnValue(query);

        await repository.getItemForRestaurant(restaurantId, itemId);

        expect(MenuItem.findOne).toHaveBeenCalledWith({ _id: itemId, restaurantId });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should list items matching a management filter ordered by name", async () => {
        const query = createQuery();
        MenuItem.find.mockReturnValue(query);
        const filter = { restaurantId, categoryId, type: "regular" };

        await repository.listItems(filter);

        expect(MenuItem.find).toHaveBeenCalledWith(filter);
        expect(query.sort).toHaveBeenCalledWith({ name: 1 });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should list available items across active categories", async () => {
        const query = createQuery();
        MenuItem.find.mockReturnValue(query);

        await repository.listAvailableItems(restaurantId, [categoryId]);

        expect(MenuItem.find).toHaveBeenCalledWith({
            restaurantId,
            categoryId: { $in: [categoryId] },
            isAvailable: true,
        });
        expect(query.sort).toHaveBeenCalledWith({ name: 1 });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should fetch an available item inside one active category", async () => {
        const query = createQuery();
        MenuItem.findOne.mockReturnValue(query);

        await repository.findAvailableItemInCategory(restaurantId, categoryId, itemId);

        expect(MenuItem.findOne).toHaveBeenCalledWith({
            _id: itemId,
            restaurantId,
            categoryId,
            isAvailable: true,
        });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should fetch component items by ids within one restaurant", async () => {
        const query = createQuery();
        MenuItem.find.mockReturnValue(query);

        await repository.getItemsByIds(restaurantId, [itemId]);

        expect(MenuItem.find).toHaveBeenCalledWith({
            _id: { $in: [itemId] },
            restaurantId,
        });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should count the items of a category", async () => {
        MenuItem.countDocuments.mockResolvedValue(4);

        await expect(
            repository.countItemsForCategory(restaurantId, categoryId)
        ).resolves.toBe(4);

        expect(MenuItem.countDocuments).toHaveBeenCalledWith({ restaurantId, categoryId });
    });

    it("should count combos referencing an item as a component", async () => {
        MenuItem.countDocuments.mockResolvedValue(2);

        await expect(
            repository.countCombosReferencing(restaurantId, itemId)
        ).resolves.toBe(2);

        expect(MenuItem.countDocuments).toHaveBeenCalledWith({
            restaurantId,
            "comboComponents.itemId": itemId,
        });
    });

    it("should update items atomically with validators", async () => {
        MenuItem.findOneAndUpdate.mockImplementation(() => {
            const query = createQuery();
            query.lean.mockResolvedValue({ _id: itemId });
            return query;
        });

        await expect(
            repository.updateItem(
                { _id: itemId, restaurantId },
                { $set: { price: 30 } },
                session
            )
        ).resolves.toEqual({ _id: itemId });

        expect(MenuItem.findOneAndUpdate).toHaveBeenCalledWith(
            { _id: itemId, restaurantId },
            { $set: { price: 30 } },
            { returnDocument: "after", runValidators: true, session }
        );
    });

    it("should update items without a session when none is provided", async () => {
        MenuItem.findOneAndUpdate.mockImplementation(() => {
            const query = createQuery();
            query.lean.mockResolvedValue({ _id: itemId });
            return query;
        });

        await repository.updateItem(
            { _id: itemId, restaurantId },
            { $set: { price: 30 } }
        );

        expect(MenuItem.findOneAndUpdate).toHaveBeenCalledWith(
            { _id: itemId, restaurantId },
            { $set: { price: 30 } },
            { returnDocument: "after", runValidators: true }
        );
    });

    it("should delete items through a scoped filter", async () => {
        MenuItem.findOneAndDelete.mockImplementation(() => {
            const query = createQuery();
            query.lean.mockResolvedValue({ _id: itemId });
            return query;
        });

        await expect(
            repository.deleteItem({ _id: itemId, restaurantId })
        ).resolves.toEqual({ _id: itemId });

        expect(MenuItem.findOneAndDelete).toHaveBeenCalledWith({
            _id: itemId,
            restaurantId,
        });
    });

    it("should count items for one filter", async () => {
        MenuItem.countDocuments.mockResolvedValue(3);

        await expect(
            repository.countItems({ restaurantId, isAvailable: true })
        ).resolves.toBe(3);

        expect(MenuItem.countDocuments).toHaveBeenCalledWith({
            restaurantId,
            isAvailable: true,
        });
    });
});
