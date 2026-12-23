jest.mock("../../../../src/modules/user/user.repository", () => ({
    getUser: jest.fn(),
}));
jest.mock("../../../../src/modules/session/session.service.js", () => ({
    isAccessSessionActive: jest.fn(),
}));
jest.mock("../../../../src/core/utils/token", () => ({
    verifyAccessToken: jest.fn(),
}));
jest.mock("../../../../src/modules/restaurant/restaurant.repository", () => ({
    getRestaurantById: jest.fn(),
}));
jest.mock(
    "../../../../src/modules/restaurant-staff/restaurantStaff.repository",
    () => ({
        getActiveStaffMember: jest.fn(),
    })
);
jest.mock("../../../../src/modules/menu/menuCategory.service");
jest.mock("../../../../src/modules/menu/menuItem.service");

const request = require("supertest");
const app = require("../../../../src/app");
const itemService = require("../../../../src/modules/menu/menuItem.service");
const AppError = require("../../../../src/core/utils/AppError");

describe("Smart Suggestion Routes", () => {
    const restaurantId = "64b000000000000000000010";
    const itemId = "64b000000000000000000013";
    const smartUrl = `/api/restaurants/${restaurantId}/menu/smart-suggestions`;

    beforeEach(() => {
        jest.clearAllMocks();
        itemService.getSmartSuggestions.mockResolvedValue({
            budget: 20,
            maxPrepMinutes: null,
            categoryId: null,
            suggestions: [
                {
                    type: "single",
                    itemCount: 1,
                    items: [{ _id: itemId, name: "Burger" }],
                    finalPrice: 18,
                },
            ],
        });
    });

    it("should return suggestions without authentication", async () => {
        const response = await request(app).get(`${smartUrl}?budget=20`);

        expect(response.status).toBe(200);
        expect(response.body).toEqual({
            success: true,
            results: 1,
            data: {
                budget: 20,
                maxPrepMinutes: null,
                categoryId: null,
                suggestions: [
                    {
                        type: "single",
                        itemCount: 1,
                        items: [{ _id: itemId, name: "Burger" }],
                        finalPrice: 18,
                    },
                ],
            },
        });
        expect(itemService.getSmartSuggestions).toHaveBeenCalledWith(restaurantId, {
            budget: "20",
        });
    });

    it("should forward every query parameter to the service", async () => {
        await request(app).get(
            `${smartUrl}?budget=20&maxPrepMinutes=15&limit=3&categoryId=${itemId}`
        );

        expect(itemService.getSmartSuggestions).toHaveBeenCalledWith(restaurantId, {
            budget: "20",
            maxPrepMinutes: "15",
            limit: "3",
            categoryId: itemId,
        });
    });

    it("should map validation errors to a 400 response", async () => {
        itemService.getSmartSuggestions.mockRejectedValue(
            new AppError(400, "Invalid smart suggestion filters")
        );

        const response = await request(app).get(`${smartUrl}?budget=0`);

        expect(response.status).toBe(400);
        expect(response.body).toEqual({
            success: false,
            message: "Invalid smart suggestion filters",
        });
    });

    it("should report hidden or missing restaurants uniformly", async () => {
        itemService.getSmartSuggestions.mockRejectedValue(
            new AppError(404, "Restaurant not found")
        );

        const response = await request(app).get(`${smartUrl}?budget=20`);

        expect(response.status).toBe(404);
        expect(response.body).toEqual({
            success: false,
            message: "Restaurant not found",
        });
    });
});
