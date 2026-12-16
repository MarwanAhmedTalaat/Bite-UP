const Restaurant = require("../../../../src/modules/restaurant/restaurant.model");
const repository = require("../../../../src/modules/restaurant/restaurant.repository");

jest.mock("../../../../src/modules/restaurant/restaurant.model", () => ({
    find: jest.fn(),
    findOne: jest.fn(),
    findById: jest.fn(),
    countDocuments: jest.fn(),
    findOneAndUpdate: jest.fn(),
    create: jest.fn(),
    updateMany: jest.fn(),
}));

const createQuery = () => {
    const query = {};
    for (const method of ["select", "sort", "skip", "limit", "session", "lean"]) {
        query[method] = jest.fn().mockReturnThis();
    }
    return query;
};

describe("Restaurant Repository", () => {
    afterEach(() => jest.clearAllMocks());

    it("should list only active public restaurants ordered by name", async () => {
        const query = createQuery();
        Restaurant.find.mockReturnValue(query);

        await repository.listPublicRestaurants({ isOpen: undefined, skip: 20, limit: 10 });

        expect(Restaurant.find).toHaveBeenCalledWith({ adminStatus: "active", isPublic: true });
        expect(query.sort).toHaveBeenCalledWith({ name: 1 });
        expect(query.skip).toHaveBeenCalledWith(20);
        expect(query.limit).toHaveBeenCalledWith(10);
        expect(query.select).toHaveBeenCalledWith(
            "name description contactPhone address logoUrl coverImageUrl isOpen"
        );
    });

    it("should keep the open filter for both open and closed restaurants", async () => {
        const query = createQuery();
        Restaurant.find.mockReturnValue(query);

        await repository.listPublicRestaurants({ isOpen: true, skip: 0, limit: 20 });
        await repository.listPublicRestaurants({ isOpen: false, skip: 0, limit: 20 });

        expect(Restaurant.find).toHaveBeenNthCalledWith(1, {
            adminStatus: "active",
            isPublic: true,
            isOpen: true,
        });
        expect(Restaurant.find).toHaveBeenNthCalledWith(2, {
            adminStatus: "active",
            isPublic: true,
            isOpen: false,
        });
    });

    it("should count public restaurants with the same visibility filter", async () => {
        Restaurant.countDocuments.mockResolvedValue(7);

        await expect(repository.countPublicRestaurants({ isOpen: false })).resolves.toBe(7);

        expect(Restaurant.countDocuments).toHaveBeenCalledWith({
            adminStatus: "active",
            isPublic: true,
            isOpen: false,
        });
    });

    it("should never fetch a hidden restaurant for the public detail endpoint", async () => {
        const query = createQuery();
        Restaurant.findOne.mockReturnValue(query);

        await repository.getPublicRestaurantById("restaurant-1");

        expect(Restaurant.findOne).toHaveBeenCalledWith({
            _id: "restaurant-1",
            adminStatus: "active",
            isPublic: true,
        });
        expect(query.select).toHaveBeenCalledWith(
            "name description contactPhone address logoUrl coverImageUrl isOpen"
        );
    });

    it("should fetch any restaurant by id for privileged endpoints", async () => {
        const query = createQuery();
        Restaurant.findById.mockReturnValue(query);
        const session = {};

        await repository.getRestaurantById("restaurant-1", session);

        expect(Restaurant.findById).toHaveBeenCalledWith("restaurant-1");
        expect(query.session).toHaveBeenCalledWith(session);
        expect(query.lean).toHaveBeenCalled();
    });

    it("should list the restaurants owned by one owner", async () => {
        const query = createQuery();
        Restaurant.find.mockReturnValue(query);

        await repository.getRestaurantsByOwner("owner-1");

        expect(Restaurant.find).toHaveBeenCalledWith({ ownerId: "owner-1" });
        expect(query.sort).toHaveBeenCalledWith({ name: 1 });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should update restaurants atomically with validators", async () => {
        Restaurant.findOneAndUpdate.mockImplementation(() => {
            const query = createQuery();
            query.lean.mockResolvedValue({ _id: "restaurant-1" });
            return query;
        });
        const session = {};

        await expect(
            repository.updateRestaurant(
                { _id: "restaurant-1", adminStatus: "active" },
                { $set: { isOpen: true } },
                session
            )
        ).resolves.toEqual({ _id: "restaurant-1" });
        await repository.updateRestaurant(
            { _id: "restaurant-1" },
            { $set: { isOpen: false } }
        );

        expect(Restaurant.findOneAndUpdate).toHaveBeenNthCalledWith(
            1,
            { _id: "restaurant-1", adminStatus: "active" },
            { $set: { isOpen: true } },
            { returnDocument: "after", runValidators: true, session }
        );
        expect(Restaurant.findOneAndUpdate).toHaveBeenNthCalledWith(
            2,
            { _id: "restaurant-1" },
            { $set: { isOpen: false } },
            { returnDocument: "after", runValidators: true }
        );
    });

    it("should keep the Phase 1 transactional methods intact", async () => {
        const session = {};
        Restaurant.create.mockResolvedValue([{ _id: "restaurant-1" }]);
        Restaurant.updateMany.mockResolvedValue({ modifiedCount: 1 });

        await repository.createRestaurant({ name: "Nubaria Grill" }, session);
        await repository.makeOwnerRestaurantsPublic("owner-1");

        expect(Restaurant.create).toHaveBeenCalledWith([{ name: "Nubaria Grill" }], { session });
        expect(Restaurant.updateMany).toHaveBeenCalledWith(
            { ownerId: "owner-1", adminStatus: "active" },
            { $set: { isPublic: true } },
            {}
        );
    });

    it("should run the transactional methods with or without a session", async () => {
        Restaurant.create.mockResolvedValue([{ _id: "restaurant-1" }]);
        Restaurant.updateMany.mockResolvedValue({ modifiedCount: 0 });
        const query = createQuery();
        Restaurant.findById.mockReturnValue(query);
        const session = { id: "mongo-session" };

        await repository.createRestaurant({ name: "Nubaria Grill" });
        await repository.makeOwnerRestaurantsPublic("owner-1", session);
        await repository.getRestaurantById("restaurant-1");

        expect(Restaurant.create).toHaveBeenCalledWith([{ name: "Nubaria Grill" }], {});
        expect(Restaurant.updateMany).toHaveBeenCalledWith(
            { ownerId: "owner-1", adminStatus: "active" },
            { $set: { isPublic: true } },
            { session }
        );
        expect(query.session).not.toHaveBeenCalled();
        expect(query.lean).toHaveBeenCalled();
    });

    it("should count restaurants for any admin filter", async () => {
        Restaurant.countDocuments.mockResolvedValue(5);

        await expect(
            repository.countRestaurants({ adminStatus: "suspended" })
        ).resolves.toBe(5);
        await expect(repository.countRestaurants()).resolves.toBe(5);

        expect(Restaurant.countDocuments).toHaveBeenNthCalledWith(1, {
            adminStatus: "suspended",
        });
        expect(Restaurant.countDocuments).toHaveBeenNthCalledWith(2, {});
    });

    it("should list restaurants for admins newest first with pagination", async () => {
        const query = createQuery();
        Restaurant.find.mockReturnValue(query);

        await repository.listRestaurantsForAdmin(
            { adminStatus: "active" },
            { skip: 10, limit: 5 }
        );

        expect(Restaurant.find).toHaveBeenCalledWith({ adminStatus: "active" });
        expect(query.sort).toHaveBeenCalledWith({ createdAt: -1 });
        expect(query.skip).toHaveBeenCalledWith(10);
        expect(query.limit).toHaveBeenCalledWith(5);
        expect(query.lean).toHaveBeenCalled();
    });
});
