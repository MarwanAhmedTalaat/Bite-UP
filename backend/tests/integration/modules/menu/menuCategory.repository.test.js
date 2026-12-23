const MenuCategory = require("../../../../src/modules/menu/menuCategory.model");
const repository = require("../../../../src/modules/menu/menuCategory.repository");

jest.mock("../../../../src/modules/menu/menuCategory.model", () => ({
    create: jest.fn(),
    findById: jest.fn(),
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

describe("Menu Category Repository", () => {
    const restaurantId = "64b000000000000000000001";
    const categoryId = "64b000000000000000000002";
    const session = {};

    afterEach(() => jest.clearAllMocks());

    it("should create categories inside the caller's transaction", async () => {
        MenuCategory.create.mockResolvedValue([{ _id: categoryId }]);

        await repository.createCategory({ restaurantId, name: "Grills" }, session);
        await repository.createCategory({ restaurantId, name: "Drinks" });

        expect(MenuCategory.create).toHaveBeenNthCalledWith(
            1,
            [{ restaurantId, name: "Grills" }],
            { session }
        );
        expect(MenuCategory.create).toHaveBeenNthCalledWith(
            2,
            [{ restaurantId, name: "Drinks" }],
            {}
        );
    });

    it("should fetch categories by id with the caller's session", async () => {
        const query = createQuery();
        MenuCategory.findById.mockReturnValue(query);

        await repository.getCategoryById(categoryId, session);

        expect(MenuCategory.findById).toHaveBeenCalledWith(categoryId);
        expect(query.session).toHaveBeenCalledWith(session);
        expect(query.lean).toHaveBeenCalled();
    });

    it("should fetch categories without a session when none is provided", async () => {
        const query = createQuery();
        MenuCategory.findById.mockReturnValue(query);

        await repository.getCategoryById(categoryId);

        expect(query.session).not.toHaveBeenCalled();
        expect(query.lean).toHaveBeenCalled();
    });

    it("should look up categories scoped to the restaurant", async () => {
        const query = createQuery();
        MenuCategory.findOne.mockReturnValue(query);

        await repository.getCategoryForRestaurant(restaurantId, categoryId);

        expect(MenuCategory.findOne).toHaveBeenCalledWith({
            _id: categoryId,
            restaurantId,
        });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should list only active categories in public order", async () => {
        const query = createQuery();
        MenuCategory.find.mockReturnValue(query);

        await repository.listActiveCategories(restaurantId);

        expect(MenuCategory.find).toHaveBeenCalledWith({ restaurantId, isActive: true });
        expect(query.sort).toHaveBeenCalledWith({ sortOrder: 1, name: 1 });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should list every category for management including inactive ones", async () => {
        const query = createQuery();
        MenuCategory.find.mockReturnValue(query);

        await repository.listCategories(restaurantId);

        expect(MenuCategory.find).toHaveBeenCalledWith({ restaurantId });
        expect(query.sort).toHaveBeenCalledWith({ sortOrder: 1, name: 1 });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should update categories atomically with validators", async () => {
        MenuCategory.findOneAndUpdate.mockImplementation(() => {
            const query = createQuery();
            query.lean.mockResolvedValue({ _id: categoryId });
            return query;
        });

        await expect(
            repository.updateCategory(
                { _id: categoryId, restaurantId },
                { $set: { name: "Charcoal Grills" } },
                session
            )
        ).resolves.toEqual({ _id: categoryId });

        expect(MenuCategory.findOneAndUpdate).toHaveBeenCalledWith(
            { _id: categoryId, restaurantId },
            { $set: { name: "Charcoal Grills" } },
            { returnDocument: "after", runValidators: true, session }
        );
    });

    it("should update categories without a session when none is provided", async () => {
        MenuCategory.findOneAndUpdate.mockImplementation(() => {
            const query = createQuery();
            query.lean.mockResolvedValue({ _id: categoryId });
            return query;
        });

        await repository.updateCategory(
            { _id: categoryId, restaurantId },
            { $set: { isActive: false } }
        );

        expect(MenuCategory.findOneAndUpdate).toHaveBeenCalledWith(
            { _id: categoryId, restaurantId },
            { $set: { isActive: false } },
            { returnDocument: "after", runValidators: true }
        );
    });

    it("should delete categories through a scoped filter", async () => {
        MenuCategory.findOneAndDelete.mockImplementation(() => {
            const query = createQuery();
            query.lean.mockResolvedValue({ _id: categoryId });
            return query;
        });

        await expect(
            repository.deleteCategory({ _id: categoryId, restaurantId })
        ).resolves.toEqual({ _id: categoryId });

        expect(MenuCategory.findOneAndDelete).toHaveBeenCalledWith({
            _id: categoryId,
            restaurantId,
        });
    });

    it("should count categories for one filter", async () => {
        MenuCategory.countDocuments.mockResolvedValue(2);

        await expect(
            repository.countCategories({ restaurantId, isActive: true })
        ).resolves.toBe(2);

        expect(MenuCategory.countDocuments).toHaveBeenCalledWith({
            restaurantId,
            isActive: true,
        });
    });
});
