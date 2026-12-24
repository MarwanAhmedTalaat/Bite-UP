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
const categoryService = require("../../../../src/modules/menu/menuCategory.service");
const itemService = require("../../../../src/modules/menu/menuItem.service");
const restaurantRepo = require("../../../../src/modules/restaurant/restaurant.repository");
const staffRepo = require(
    "../../../../src/modules/restaurant-staff/restaurantStaff.repository"
);
const userRepo = require("../../../../src/modules/user/user.repository");
const sessionService = require("../../../../src/modules/session/session.service.js");
const token = require("../../../../src/core/utils/token");
const AppError = require("../../../../src/core/utils/AppError");

describe("Menu Routes", () => {
    const restaurantId = "64b000000000000000000010";
    const otherRestaurantId = "64b000000000000000000011";
    const categoryId = "64b000000000000000000012";
    const itemId = "64b000000000000000000013";

    const menuUrl = `/api/restaurants/${restaurantId}/menu`;
    const categoryUrl = `${menuUrl}/management/categories/${categoryId}`;
    const itemUrl = `${menuUrl}/management/items/${itemId}`;

    const user = (id, role) => ({
        _id: id,
        role,
        accountStatus: "active",
        isDeleted: false,
    });
    const owner = user("owner-1", "owner");
    const otherOwner = user("owner-2", "owner");
    const manager = user("manager-1", "customer");
    const cashier = user("cashier-1", "customer");
    const kitchen = user("kitchen-1", "customer");
    const customer = user("customer-1", "customer");

    const restaurant = {
        _id: restaurantId,
        ownerId: owner._id,
        adminStatus: "active",
        isOpen: false,
        isPublic: true,
    };
    const otherRestaurant = {
        _id: otherRestaurantId,
        ownerId: otherOwner._id,
        adminStatus: "active",
        isOpen: false,
        isPublic: true,
    };

    const authenticateAs = account => {
        token.verifyAccessToken.mockReturnValue({
            userId: account._id,
            sessionId: `${account._id}-session`,
        });
        userRepo.getUser.mockResolvedValue(account);
    };

    const findRestaurants = (...restaurants) => {
        restaurantRepo.getRestaurantById.mockImplementation(
            async id =>
                restaurants.find(item => item._id.toString() === id.toString()) || null
        );
    };

    const assignStaffRole = (member, role, isActive = true) => {
        staffRepo.getActiveStaffMember.mockImplementation(async (targetRestaurantId, userId) =>
            targetRestaurantId.toString() === restaurantId && userId === member._id
                ? {
                      _id: "staff-1",
                      restaurantId: targetRestaurantId,
                      userId,
                      role,
                      isActive,
                  }
                : null
        );
    };

    const publicGet = (url, account) => {
        if (account) authenticateAs(account);
        return request(app).get(url);
    };

    const managementRequest = (method, url, account, body) => {
        authenticateAs(account);
        const prepared = request(app)[method](url).set(
            "Authorization",
            "Bearer valid-token"
        );
        return body === undefined ? prepared : prepared.send(body);
    };

    beforeEach(() => {
        jest.clearAllMocks();
        sessionService.isAccessSessionActive.mockResolvedValue(true);
        staffRepo.getActiveStaffMember.mockResolvedValue(null);
        findRestaurants(restaurant, otherRestaurant);
        categoryService.createCategory.mockResolvedValue({ _id: categoryId, name: "Grills" });
        categoryService.listPublicCategories.mockResolvedValue([
            { _id: categoryId, name: "Grills", sortOrder: 0 },
        ]);
        categoryService.listCategoriesForManagement.mockResolvedValue([
            { _id: categoryId, name: "Grills", isActive: true },
        ]);
        categoryService.updateCategory.mockResolvedValue({ _id: categoryId, name: "Grills" });
        categoryService.deleteCategory.mockResolvedValue({ _id: categoryId });
        itemService.createItem.mockResolvedValue({ _id: itemId, name: "Burger" });
        itemService.listItemsForManagement.mockResolvedValue([{ _id: itemId, name: "Burger" }]);
        itemService.listPublicItems.mockResolvedValue([{ _id: itemId, name: "Burger" }]);
        itemService.getPublicItem.mockResolvedValue({ _id: itemId, name: "Burger" });
        itemService.updateItem.mockResolvedValue({ _id: itemId, name: "Burger" });
        itemService.setItemAvailability.mockResolvedValue({ _id: itemId, isAvailable: false });
        itemService.deleteItem.mockResolvedValue({ _id: itemId });
    });

    describe("Public menu browsing", () => {
        it("should list public categories without authentication", async () => {
            const response = await publicGet(`${menuUrl}/categories`);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                results: 1,
                data: {
                    categories: [{ _id: categoryId, name: "Grills", sortOrder: 0 }],
                },
            });
            expect(categoryService.listPublicCategories).toHaveBeenCalledWith(restaurantId);
        });

        it("should report hidden or missing restaurants uniformly", async () => {
            categoryService.listPublicCategories.mockRejectedValue(
                new AppError(404, "Restaurant not found")
            );

            const response = await publicGet(`${menuUrl}/categories`);

            expect(response.status).toBe(404);
            expect(response.body).toEqual({
                success: false,
                message: "Restaurant not found",
            });
        });

        it("should list public items with an optional category filter", async () => {
            const filtered = await publicGet(
                `${menuUrl}/items?categoryId=${categoryId}`
            );

            expect(filtered.status).toBe(200);
            expect(itemService.listPublicItems).toHaveBeenCalledWith(restaurantId, {
                categoryId,
            });

            await publicGet(`${menuUrl}/items`);

            expect(itemService.listPublicItems).toHaveBeenLastCalledWith(restaurantId, {});
        });

        it("should return a single public menu item", async () => {
            const response = await publicGet(`${menuUrl}/items/${itemId}`);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                data: { item: { _id: itemId, name: "Burger" } },
            });
            expect(itemService.getPublicItem).toHaveBeenCalledWith(restaurantId, itemId);
        });

        it("should hide unavailable and foreign items uniformly", async () => {
            itemService.getPublicItem.mockRejectedValue(
                new AppError(404, "Menu item not found")
            );

            const response = await publicGet(`${menuUrl}/items/${itemId}`);

            expect(response.status).toBe(404);
            expect(response.body).toEqual({
                success: false,
                message: "Menu item not found",
            });
        });
    });

    describe("Menu category management", () => {
        const categoryPayload = { name: "Grills", sortOrder: 2 };

        it("should require authentication", async () => {
            const response = await request(app)
                .post(`${menuUrl}/management/categories`)
                .send(categoryPayload);

            expect(response.status).toBe(401);
            expect(categoryService.createCategory).not.toHaveBeenCalled();
        });

        it("should let the owner create a category", async () => {
            const response = await managementRequest(
                "post",
                `${menuUrl}/management/categories`,
                owner,
                categoryPayload
            );

            expect(response.status).toBe(201);
            expect(response.body).toEqual({
                success: true,
                data: { category: { _id: categoryId, name: "Grills" } },
            });
            expect(categoryService.createCategory).toHaveBeenCalledWith(
                restaurant,
                categoryPayload
            );
        });

        it("should let an active manager create a category", async () => {
            assignStaffRole(manager, "manager");

            const response = await managementRequest(
                "post",
                `${menuUrl}/management/categories`,
                manager,
                categoryPayload
            );

            expect(response.status).toBe(201);
            expect(categoryService.createCategory).toHaveBeenCalledWith(restaurant, categoryPayload);
        });

        it("should reject cashier, kitchen, and unrelated users", async () => {
            for (const account of [cashier, kitchen, customer, otherOwner]) {
                const response = await managementRequest(
                    "post",
                    `${menuUrl}/management/categories`,
                    account,
                    categoryPayload
                );

                expect(response.status).toBe(403);
            }

            expect(categoryService.createCategory).not.toHaveBeenCalled();
        });

        it("should reject staff whose membership is deactivated", async () => {
            assignStaffRole(manager, "manager", false);

            const response = await managementRequest(
                "post",
                `${menuUrl}/management/categories`,
                manager,
                categoryPayload
            );

            expect(response.status).toBe(403);
            expect(categoryService.createCategory).not.toHaveBeenCalled();
        });

        it("should report missing restaurants and malformed ids before the service", async () => {
            const missing = await managementRequest(
                "post",
                `/api/restaurants/64b000000000000000000099/menu/management/categories`,
                owner,
                categoryPayload
            );
            const malformed = await managementRequest(
                "post",
                `/api/restaurants/not-an-id/menu/management/categories`,
                owner,
                categoryPayload
            );

            expect(missing.status).toBe(404);
            expect(malformed.status).toBe(400);
            expect(categoryService.createCategory).not.toHaveBeenCalled();
        });

        it("should validate category payloads before the service", async () => {
            for (const body of [
                {},
                { name: "G" },
                { name: "Grills", sortOrder: -1 },
                { name: "Grills", isPublic: true },
            ]) {
                const response = await managementRequest(
                    "post",
                    `${menuUrl}/management/categories`,
                    owner,
                    body
                );

                expect(response.status).toBe(400);
            }
            expect(categoryService.createCategory).not.toHaveBeenCalled();
        });

        it("should pass duplicate names through as conflicts", async () => {
            categoryService.createCategory.mockRejectedValue(
                new AppError(409, "Category name already exists for this restaurant")
            );

            const response = await managementRequest(
                "post",
                `${menuUrl}/management/categories`,
                owner,
                categoryPayload
            );

            expect(response.status).toBe(409);
            expect(response.body).toEqual({
                success: false,
                message: "Category name already exists for this restaurant",
            });
        });

        it("should list categories for management for the owner and active managers", async () => {
            const ownerResponse = await managementRequest(
                "get",
                `${menuUrl}/management/categories`,
                owner
            );

            expect(ownerResponse.status).toBe(200);
            expect(ownerResponse.body.results).toBe(1);
            expect(ownerResponse.body.data.categories[0].isActive).toBe(true);

            assignStaffRole(manager, "manager");
            const managerResponse = await managementRequest(
                "get",
                `${menuUrl}/management/categories`,
                manager
            );

            expect(managerResponse.status).toBe(200);

            const cashierResponse = await managementRequest(
                "get",
                `${menuUrl}/management/categories`,
                cashier
            );

            expect(cashierResponse.status).toBe(403);
        });

        it("should update categories for the owner and reject invalid updates", async () => {
            const updated = await managementRequest(
                "patch",
                categoryUrl,
                owner,
                { isActive: false }
            );

            expect(updated.status).toBe(200);
            expect(categoryService.updateCategory).toHaveBeenCalledWith(restaurant, categoryId, {
                isActive: false,
            });

            for (const body of [{}, { isActive: "false" }, { isPublic: true }]) {
                const rejected = await managementRequest("patch", categoryUrl, owner, body);

                expect(rejected.status).toBe(400);
            }
            expect(categoryService.updateCategory).toHaveBeenCalledTimes(1);
        });

        it("should delete empty categories and surface safe-delete conflicts", async () => {
            const deleted = await managementRequest("delete", categoryUrl, owner);

            expect(deleted.status).toBe(204);
            expect(categoryService.deleteCategory).toHaveBeenCalledWith(restaurant, categoryId);

            categoryService.deleteCategory.mockRejectedValue(
                new AppError(409, "Remove the category's items before deleting it")
            );

            const conflicted = await managementRequest("delete", categoryUrl, owner);

            expect(conflicted.status).toBe(409);
        });
    });

    describe("Menu item management", () => {
        const regularPayload = {
            type: "regular",
            categoryId,
            name: "Burger",
            price: 25.5,
        };
        const comboPayload = {
            type: "combo",
            categoryId,
            name: "Family Meal",
            price: 60,
            comboComponents: [
                { itemId: "64b000000000000000000014", quantity: 1 },
                { itemId: "64b000000000000000000015", quantity: 2 },
            ],
        };

        it("should let the owner create regular and combo items", async () => {
            const regular = await managementRequest(
                "post",
                `${menuUrl}/management/items`,
                owner,
                regularPayload
            );

            expect(regular.status).toBe(201);
            expect(itemService.createItem).toHaveBeenCalledWith(restaurant, regularPayload);

            const combo = await managementRequest(
                "post",
                `${menuUrl}/management/items`,
                owner,
                comboPayload
            );

            expect(combo.status).toBe(201);
            expect(itemService.createItem).toHaveBeenLastCalledWith(restaurant, comboPayload);
        });

        it("should accept an optional public image URL when creating and updating items", async () => {
            const imageUrl = "https://media.example.test/restaurants/r-1/menu-items/burger.png";
            const created = await managementRequest(
                "post",
                `${menuUrl}/management/items`,
                owner,
                { ...regularPayload, imageUrl }
            );
            const updated = await managementRequest("patch", itemUrl, owner, { imageUrl: null });

            expect(created.status).toBe(201);
            expect(itemService.createItem).toHaveBeenCalledWith(restaurant, {
                ...regularPayload,
                imageUrl,
            });
            expect(updated.status).toBe(200);
            expect(itemService.updateItem).toHaveBeenCalledWith(restaurant, itemId, {
                imageUrl: null,
            });
        });

        it("should reject invalid item payloads before the service", async () => {
            for (const body of [
                { ...regularPayload, imageUrl: "javascript:alert(1)" },
                { ...regularPayload, type: "special" },
                { ...comboPayload, comboComponents: [{ itemId: "64b000000000000000000014" }] },
                { ...regularPayload, price: 0 },
                { ...regularPayload, isAvailable: false },
                { ...comboPayload, comboComponents: [{ itemId: "64b000000000000000000014" }, { itemId: "64b000000000000000000014" }] },
            ]) {
                const response = await managementRequest(
                    "post",
                    `${menuUrl}/management/items`,
                    owner,
                    body
                );

                expect(response.status).toBe(400);
            }
            expect(itemService.createItem).not.toHaveBeenCalled();
        });

        it("should apply the manager-only RBAC matrix to item creation", async () => {
            assignStaffRole(cashier, "cashier");
            const cashierResponse = await managementRequest(
                "post",
                `${menuUrl}/management/items`,
                cashier,
                regularPayload
            );

            assignStaffRole(kitchen, "kitchen");
            const kitchenResponse = await managementRequest(
                "post",
                `${menuUrl}/management/items`,
                kitchen,
                regularPayload
            );

            expect(cashierResponse.status).toBe(403);
            expect(kitchenResponse.status).toBe(403);
            expect(itemService.createItem).not.toHaveBeenCalled();
        });

        it("should list managed items with scoped filters", async () => {
            const response = await managementRequest(
                "get",
                `${menuUrl}/management/items?categoryId=${categoryId}&type=combo`,
                owner
            );

            expect(response.status).toBe(200);
            expect(itemService.listItemsForManagement).toHaveBeenCalledWith(restaurant, {
                categoryId,
                type: "combo",
            });
        });

        it("should let owners and managers update items", async () => {
            const response = await managementRequest(
                "patch",
                itemUrl,
                owner,
                { price: 30 }
            );

            expect(response.status).toBe(200);
            expect(itemService.updateItem).toHaveBeenCalledWith(restaurant, itemId, {
                price: 30,
            });

            assignStaffRole(manager, "manager");
            const managerResponse = await managementRequest(
                "patch",
                itemUrl,
                manager,
                { name: "Double Burger" }
            );

            expect(managerResponse.status).toBe(200);
        });

        it("should reject protected fields in item updates", async () => {
            for (const body of [
                { type: "regular" },
                { categoryId: "64b000000000000000000014" },
                { isAvailable: true },
                {},
            ]) {
                const response = await managementRequest("patch", itemUrl, owner, body);

                expect(response.status).toBe(400);
            }
            expect(itemService.updateItem).not.toHaveBeenCalled();
        });

        it("should let owners and active managers toggle availability", async () => {
            const ownerResponse = await managementRequest(
                "patch",
                `${itemUrl}/availability`,
                owner,
                { isAvailable: false }
            );

            expect(ownerResponse.status).toBe(200);
            expect(ownerResponse.body.data.item.isAvailable).toBe(false);
            expect(itemService.setItemAvailability).toHaveBeenCalledWith(
                restaurant,
                itemId,
                false
            );

            assignStaffRole(manager, "manager");
            const managerResponse = await managementRequest(
                "patch",
                `${itemUrl}/availability`,
                manager,
                { isAvailable: true }
            );

            expect(managerResponse.status).toBe(200);
            expect(staffRepo.getActiveStaffMember).toHaveBeenCalledWith(restaurantId, manager._id);
        });

        it("should reject availability toggles from cashiers, kitchen, and outsiders", async () => {
            for (const account of [cashier, kitchen, customer, otherOwner]) {
                const response = await managementRequest(
                    "patch",
                    `${itemUrl}/availability`,
                    account,
                    { isAvailable: true }
                );

                expect(response.status).toBe(403);
            }

            expect(itemService.setItemAvailability).not.toHaveBeenCalled();
        });

        it("should validate availability payloads", async () => {
            for (const body of [{}, { isAvailable: "true" }, { isAvailable: null }]) {
                const response = await managementRequest(
                    "patch",
                    `${itemUrl}/availability`,
                    owner,
                    body
                );

                expect(response.status).toBe(400);
            }
            expect(itemService.setItemAvailability).not.toHaveBeenCalled();
        });

        it("should delete items and surface combo-reference conflicts", async () => {
            const deleted = await managementRequest("delete", itemUrl, owner);

            expect(deleted.status).toBe(204);
            expect(itemService.deleteItem).toHaveBeenCalledWith(restaurant, itemId);

            itemService.deleteItem.mockRejectedValue(
                new AppError(409, "Item is a component of an existing combo")
            );

            const conflicted = await managementRequest("delete", itemUrl, owner);

            expect(conflicted.status).toBe(409);
        });
    });

    describe("POST /api/restaurants/:restaurantId/menu/management/items/images/presign", () => {
        const presignUrl = `${menuUrl}/management/items/images/presign`;
        const payload = {
            contentType: "image/webp",
            sizeBytes: 4096,
        };

        it("should require authentication", async () => {
            const response = await request(app).post(presignUrl).send(payload);

            expect(response.status).toBe(401);
            expect(itemService.createItemImageUploadUrl).not.toHaveBeenCalled();
        });

        it("should let the owner and active managers request a menu item image upload URL", async () => {
            itemService.createItemImageUploadUrl.mockResolvedValue({
                url: "https://upload.example.test/signed",
                publicUrl: "https://media.example.test/restaurants/r-1/menu-items/burger.webp",
            });

            const ownerResponse = await managementRequest(
                "post",
                presignUrl,
                owner,
                payload
            );

            assignStaffRole(manager, "manager");
            const managerResponse = await managementRequest(
                "post",
                presignUrl,
                manager,
                payload
            );

            expect(ownerResponse.status).toBe(200);
            expect(managerResponse.status).toBe(200);
            expect(ownerResponse.body.data.publicUrl).toBe(
                "https://media.example.test/restaurants/r-1/menu-items/burger.webp"
            );
            expect(itemService.createItemImageUploadUrl).toHaveBeenCalledWith(
                restaurant,
                payload
            );
        });

        it("should reject cashiers, kitchen staff, outsiders, and other owners", async () => {
            assignStaffRole(cashier, "cashier");
            assignStaffRole(kitchen, "kitchen");

            for (const account of [cashier, kitchen, customer, otherOwner]) {
                const response = await managementRequest(
                    "post",
                    presignUrl,
                    account,
                    payload
                );

                expect(response.status).toBe(403);
            }
            expect(itemService.createItemImageUploadUrl).not.toHaveBeenCalled();
        });

        it("should validate item image upload payloads before the service", async () => {
            for (const body of [
                { ...payload, contentType: "image/gif" },
                { ...payload, contentType: "application/pdf" },
                { ...payload, sizeBytes: 0 },
                { ...payload, sizeBytes: 5 * 1024 * 1024 + 1 },
                { ...payload, key: "restaurants/other/item.webp" },
            ]) {
                const response = await managementRequest(
                    "post",
                    presignUrl,
                    owner,
                    body
                );

                expect(response.status).toBe(400);
            }
            expect(itemService.createItemImageUploadUrl).not.toHaveBeenCalled();
        });
    });

    describe("Cross-restaurant isolation", () => {
        const foreignVerbs = () => [
            ["post", `${menuUrl}/management/categories`, { name: "Grills" }],
            ["get", `${menuUrl}/management/categories`, undefined],
            ["patch", categoryUrl, { name: "Grills" }],
            ["delete", categoryUrl, undefined],
            ["post", `${menuUrl}/management/items`, { type: "regular", categoryId, name: "Burger", price: 5 }],
            ["get", `${menuUrl}/management/items`, undefined],
            ["patch", itemUrl, { price: 10 }],
            ["patch", `${itemUrl}/availability`, { isAvailable: true }],
            ["delete", itemUrl, undefined],
        ];

        it("should block every management verb for owners of other restaurants", async () => {
            for (const [method, url, body] of foreignVerbs()) {
                const response = await managementRequest(method, url, otherOwner, body);

                expect(response.status).toBe(403);
            }
        });

        it("should scope every management verb to the target restaurant for staff", async () => {
            assignStaffRole(manager, "manager", true);

            const foreignMenu = `/api/restaurants/${otherRestaurantId}/menu`;
            const response = await managementRequest(
                "post",
                `${foreignMenu}/management/categories`,
                manager,
                { name: "Grills" }
            );

            expect(response.status).toBe(403);
            expect(staffRepo.getActiveStaffMember).toHaveBeenCalledWith(
                otherRestaurantId,
                manager._id
            );
        });
    });
});
