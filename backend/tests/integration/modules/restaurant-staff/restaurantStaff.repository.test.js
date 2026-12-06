const RestaurantStaff = require(
    "../../../../src/modules/restaurant-staff/restaurantStaff.model"
);
const repository = require(
    "../../../../src/modules/restaurant-staff/restaurantStaff.repository"
);

jest.mock("../../../../src/modules/restaurant-staff/restaurantStaff.model", () => ({
    create: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    findOneAndUpdate: jest.fn(),
    findOneAndDelete: jest.fn(),
}));

const createQuery = () => {
    const query = {};
    for (const method of ["sort", "session", "lean"]) {
        query[method] = jest.fn().mockReturnThis();
    }
    return query;
};

describe("Restaurant Staff Repository", () => {
    const restaurantId = "64b000000000000000000001";
    const userId = "64b000000000000000000002";

    afterEach(() => jest.clearAllMocks());

    it("should create memberships inside the caller's transaction", async () => {
        RestaurantStaff.create.mockResolvedValue([{ _id: "staff-1" }]);
        const session = {};

        await repository.createStaffMember({ restaurantId, userId, role: "manager" }, session);
        await repository.createStaffMember({ restaurantId, userId, role: "cashier" });

        expect(RestaurantStaff.create).toHaveBeenNthCalledWith(
            1,
            [{ restaurantId, userId, role: "manager" }],
            { session }
        );
        expect(RestaurantStaff.create).toHaveBeenNthCalledWith(
            2,
            [{ restaurantId, userId, role: "cashier" }],
            {}
        );
    });

    it("should look up an active membership scoped to the restaurant and the user", async () => {
        const query = createQuery();
        RestaurantStaff.findOne.mockReturnValue(query);

        await repository.getActiveStaffMember(restaurantId, userId);

        expect(RestaurantStaff.findOne).toHaveBeenCalledWith({
            restaurantId,
            userId,
            isActive: true,
        });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should list the staff of one restaurant", async () => {
        const query = createQuery();
        RestaurantStaff.find.mockReturnValue(query);

        await repository.listStaffMembers(restaurantId);

        expect(RestaurantStaff.find).toHaveBeenCalledWith({ restaurantId });
        expect(query.sort).toHaveBeenCalledWith({ createdAt: 1 });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should update memberships atomically with validators", async () => {
        RestaurantStaff.findOneAndUpdate.mockImplementation(() => {
            const query = createQuery();
            query.lean.mockResolvedValue({ _id: "staff-1" });
            return query;
        });
        const session = {};

        await repository.updateStaffMember(
            { _id: "staff-1", restaurantId },
            { $set: { isActive: false } },
            session
        );
        await repository.updateStaffMember(
            { _id: "staff-1", restaurantId },
            { $set: { role: "cashier" } }
        );

        expect(RestaurantStaff.findOneAndUpdate).toHaveBeenNthCalledWith(
            1,
            { _id: "staff-1", restaurantId },
            { $set: { isActive: false } },
            { returnDocument: "after", runValidators: true, session }
        );
        expect(RestaurantStaff.findOneAndUpdate).toHaveBeenNthCalledWith(
            2,
            { _id: "staff-1", restaurantId },
            { $set: { role: "cashier" } },
            { returnDocument: "after", runValidators: true }
        );
    });

    it("should remove memberships through a scoped filter", async () => {
        RestaurantStaff.findOneAndDelete.mockImplementation(() => {
            const query = createQuery();
            query.lean.mockResolvedValue({ _id: "staff-1" });
            return query;
        });

        await expect(
            repository.deleteStaffMember({ _id: "staff-1", restaurantId })
        ).resolves.toEqual({ _id: "staff-1" });

        expect(RestaurantStaff.findOneAndDelete).toHaveBeenCalledWith({
            _id: "staff-1",
            restaurantId,
        });
    });
});
