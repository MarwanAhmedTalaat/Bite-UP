const RestaurantApplication = require(
    "../../../../src/modules/restaurant-application/restaurantApplication.model"
);
const repository = require(
    "../../../../src/modules/restaurant-application/restaurantApplication.repository"
);

jest.mock(
    "../../../../src/modules/restaurant-application/restaurantApplication.model",
    () => ({
        find: jest.fn(),
    })
);

describe("Restaurant Application Repository", () => {
    it("should list only reviewable or completed applications by default", async () => {
        const query = {
            sort: jest.fn().mockReturnThis(),
            skip: jest.fn().mockReturnThis(),
            limit: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            lean: jest.fn().mockResolvedValue([]),
        };
        RestaurantApplication.find.mockReturnValue(query);

        await repository.listApplications({ skip: 0, limit: 20 });

        expect(RestaurantApplication.find).toHaveBeenCalledWith({
            status: { $in: ["pending", "approved", "rejected"] },
        });
        expect(query.sort).toHaveBeenCalledWith({ submittedAt: -1 });
        expect(query.skip).toHaveBeenCalledWith(0);
        expect(query.limit).toHaveBeenCalledWith(20);
    });
});
