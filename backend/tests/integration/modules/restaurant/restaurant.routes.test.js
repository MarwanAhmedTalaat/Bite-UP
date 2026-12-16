jest.mock("../../../../src/modules/user/user.repository", () => ({
    getUser: jest.fn(),
}));
jest.mock("../../../../src/modules/session/session.service.js", () => ({
    isAccessSessionActive: jest.fn(),
}));
jest.mock("../../../../src/core/utils/token", () => ({
    verifyAccessToken: jest.fn(),
}));
jest.mock("../../../../src/modules/restaurant/restaurant.service");
jest.mock("../../../../src/modules/restaurant/restaurant.repository", () => ({
    getRestaurantById: jest.fn(),
}));
jest.mock(
    "../../../../src/modules/restaurant-staff/restaurantStaff.repository",
    () => ({
        getActiveStaffMember: jest.fn(),
    })
);

const request = require("supertest");
const app = require("../../../../src/app");
const service = require("../../../../src/modules/restaurant/restaurant.service");
const restaurantRepo = require("../../../../src/modules/restaurant/restaurant.repository");
const staffRepo = require("../../../../src/modules/restaurant-staff/restaurantStaff.repository");
const userRepo = require("../../../../src/modules/user/user.repository");
const sessionService = require("../../../../src/modules/session/session.service.js");
const token = require("../../../../src/core/utils/token");
const AppError = require("../../../../src/core/utils/AppError");

describe("Restaurant Routes", () => {
    const restaurantId = "64b000000000000000000010";
    const otherRestaurantId = "64b000000000000000000011";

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
    const customer = user("customer-1", "customer");
    const admin = user("admin-1", "admin");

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
            userId === member._id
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

    beforeEach(() => {
        jest.clearAllMocks();
        sessionService.isAccessSessionActive.mockResolvedValue(true);
        staffRepo.getActiveStaffMember.mockResolvedValue(null);
        findRestaurants(restaurant, otherRestaurant);
    });

    describe("GET /api/restaurants", () => {
        it("should list public restaurants without authentication", async () => {
            const restaurants = [{ _id: restaurantId, name: "Nubaria Grill", isOpen: true }];
            const pagination = { page: 2, limit: 5, total: 11 };
            service.listPublicRestaurants.mockResolvedValue({ restaurants, pagination });

            const response = await request(app).get(
                "/api/restaurants?isOpen=true&page=2&limit=5"
            );

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                results: 1,
                data: { restaurants, pagination },
            });
            expect(service.listPublicRestaurants).toHaveBeenCalledWith({
                isOpen: "true",
                page: "2",
                limit: "5",
            });
        });

        it("should reject filters that try to override public visibility", async () => {
            service.listPublicRestaurants.mockRejectedValue(
                new AppError(400, "Invalid restaurant list filters")
            );

            const response = await request(app).get("/api/restaurants?isPublic=false");

            expect(response.status).toBe(400);
            expect(response.body).toEqual({
                success: false,
                message: "Invalid restaurant list filters",
            });
        });

        it("should return a single public restaurant", async () => {
            const publicRestaurant = { _id: restaurantId, name: "Nubaria Grill" };
            service.getPublicRestaurant.mockResolvedValue(publicRestaurant);

            const response = await request(app).get(`/api/restaurants/${restaurantId}`);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                data: { restaurant: publicRestaurant },
            });
            expect(service.getPublicRestaurant).toHaveBeenCalledWith(restaurantId.toString());
        });

        it("should hide restaurants that are not publicly available", async () => {
            service.getPublicRestaurant.mockRejectedValue(
                new AppError(404, "Restaurant not found")
            );

            const response = await request(app).get(`/api/restaurants/${restaurantId}`);

            expect(response.status).toBe(404);
            expect(response.body).toEqual({
                success: false,
                message: "Restaurant not found",
            });
        });
    });

    describe("GET /api/restaurants/mine", () => {
        it("should require authentication", async () => {
            const response = await request(app).get("/api/restaurants/mine");

            expect(response.status).toBe(401);
            expect(service.getMyRestaurants).not.toHaveBeenCalled();
        });

        it("should list the restaurants owned by the signed-in user", async () => {
            authenticateAs(owner);
            service.getMyRestaurants.mockResolvedValue([restaurant]);

            const response = await request(app)
                .get("/api/restaurants/mine")
                .set("Authorization", "Bearer valid-token");

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                results: 1,
                data: { restaurants: [restaurant] },
            });
            expect(service.getMyRestaurants).toHaveBeenCalledWith(owner._id);
        });

        it("should not treat the literal id mine as a restaurant id", async () => {
            authenticateAs(owner);
            service.getMyRestaurants.mockResolvedValue([]);

            const response = await request(app)
                .get("/api/restaurants/mine")
                .set("Authorization", "Bearer valid-token");

            expect(response.status).toBe(200);
            expect(service.getMyRestaurants).toHaveBeenCalledWith(owner._id);
            expect(service.getPublicRestaurant).not.toHaveBeenCalled();
        });
    });

    describe("PATCH /api/restaurants/:restaurantId", () => {
        it("should require authentication", async () => {
            const response = await request(app)
                .patch(`/api/restaurants/${restaurantId}`)
                .send({ name: "Nubaria Grill & More" });

            expect(response.status).toBe(401);
            expect(service.updateMyRestaurant).not.toHaveBeenCalled();
        });

        it("should reject a user who does not own the restaurant", async () => {
            authenticateAs(otherOwner);

            const response = await request(app)
                .patch(`/api/restaurants/${restaurantId}`)
                .set("Authorization", "Bearer valid-token")
                .send({ name: "Nubaria Grill & More" });

            expect(response.status).toBe(403);
            expect(service.updateMyRestaurant).not.toHaveBeenCalled();
        });

        it("should return 404 when the restaurant does not exist", async () => {
            authenticateAs(owner);
            findRestaurants();

            const response = await request(app)
                .patch(`/api/restaurants/${restaurantId}`)
                .set("Authorization", "Bearer valid-token")
                .send({ name: "Nubaria Grill & More" });

            expect(response.status).toBe(404);
            expect(service.updateMyRestaurant).not.toHaveBeenCalled();
        });

        it("should reject protected fields in the payload", async () => {
            authenticateAs(owner);

            const response = await request(app)
                .patch(`/api/restaurants/${restaurantId}`)
                .set("Authorization", "Bearer valid-token")
                .send({
                    name: "Nubaria Grill & More",
                    ownerId: otherOwner._id,
                    adminStatus: "active",
                    isPublic: true,
                });

            expect(response.status).toBe(400);
            expect(service.updateMyRestaurant).not.toHaveBeenCalled();
        });

        it("should reject an empty update", async () => {
            authenticateAs(owner);

            const response = await request(app)
                .patch(`/api/restaurants/${restaurantId}`)
                .set("Authorization", "Bearer valid-token")
                .send({});

            expect(response.status).toBe(400);
            expect(service.updateMyRestaurant).not.toHaveBeenCalled();
        });

        it("should update the profile of an owned restaurant", async () => {
            authenticateAs(owner);
            service.updateMyRestaurant.mockResolvedValue({
                ...restaurant,
                name: "Nubaria Grill & More",
            });

            const response = await request(app)
                .patch(`/api/restaurants/${restaurantId}`)
                .set("Authorization", "Bearer valid-token")
                .send({ name: "Nubaria Grill & More" });

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                data: { restaurant: { ...restaurant, name: "Nubaria Grill & More" } },
            });
            expect(service.updateMyRestaurant).toHaveBeenCalledWith(
                restaurantId,
                owner._id,
                { name: "Nubaria Grill & More" }
            );
        });

        it("should update restaurant branding image URLs for the owner", async () => {
            authenticateAs(owner);
            const logoUrl = "https://media.example.test/restaurants/r-1/logo.png";
            const coverImageUrl = "https://media.example.test/restaurants/r-1/cover.webp";
            service.updateMyRestaurant.mockResolvedValue({
                ...restaurant,
                logoUrl,
                coverImageUrl,
            });

            const response = await request(app)
                .patch(`/api/restaurants/${restaurantId}`)
                .set("Authorization", "Bearer valid-token")
                .send({ logoUrl, coverImageUrl });

            expect(response.status).toBe(200);
            expect(response.body.data.restaurant).toMatchObject({ logoUrl, coverImageUrl });
            expect(service.updateMyRestaurant).toHaveBeenCalledWith(
                restaurantId,
                owner._id,
                { logoUrl, coverImageUrl }
            );
        });

        it("should reject invalid branding image URLs", async () => {
            authenticateAs(owner);

            const response = await request(app)
                .patch(`/api/restaurants/${restaurantId}`)
                .set("Authorization", "Bearer valid-token")
                .send({ logoUrl: "javascript:alert(1)" });

            expect(response.status).toBe(400);
            expect(service.updateMyRestaurant).not.toHaveBeenCalled();
        });
    });

    describe("POST /api/restaurants/:restaurantId/images/presign", () => {
        const presignUrl = `/api/restaurants/${restaurantId}/images/presign`;
        const payload = {
            kind: "logo",
            contentType: "image/png",
            sizeBytes: 1024,
        };

        it("should require authentication", async () => {
            const response = await request(app).post(presignUrl).send(payload);

            expect(response.status).toBe(401);
            expect(service.createImageUploadUrl).not.toHaveBeenCalled();
        });

        it("should let the restaurant owner request a branding upload URL", async () => {
            authenticateAs(owner);
            service.createImageUploadUrl.mockResolvedValue({
                url: "https://upload.example.test/signed",
                publicUrl: "https://media.example.test/restaurants/r-1/logo.png",
            });

            const response = await request(app)
                .post(presignUrl)
                .set("Authorization", "Bearer valid-token")
                .send(payload);

            expect(response.status).toBe(200);
            expect(response.body.data.publicUrl).toBe(
                "https://media.example.test/restaurants/r-1/logo.png"
            );
            expect(service.createImageUploadUrl).toHaveBeenCalledWith(restaurant, payload);
        });

        it("should reject users who do not own the restaurant and inactive managers", async () => {
            authenticateAs(otherOwner);
            const otherResponse = await request(app)
                .post(presignUrl)
                .set("Authorization", "Bearer valid-token")
                .send(payload);

            authenticateAs(manager);
            assignStaffRole(manager, "manager");
            const managerResponse = await request(app)
                .post(presignUrl)
                .set("Authorization", "Bearer valid-token")
                .send(payload);

            expect(otherResponse.status).toBe(403);
            expect(managerResponse.status).toBe(403);
            expect(service.createImageUploadUrl).not.toHaveBeenCalled();
        });

        it("should validate branding upload payloads before the service", async () => {
            authenticateAs(owner);

            for (const body of [
                { ...payload, kind: "banner" },
                { ...payload, contentType: "image/gif" },
                { ...payload, sizeBytes: 0 },
                { ...payload, sizeBytes: 5 * 1024 * 1024 + 1 },
                { ...payload, key: "restaurants/other/logo.png" },
            ]) {
                const response = await request(app)
                    .post(presignUrl)
                    .set("Authorization", "Bearer valid-token")
                    .send(body);

                expect(response.status).toBe(400);
            }
            expect(service.createImageUploadUrl).not.toHaveBeenCalled();
        });
    });

    describe("PATCH /api/restaurants/:restaurantId/availability", () => {
        const toggleAvailability = async (body = { isOpen: true }) =>
            request(app)
                .patch(`/api/restaurants/${restaurantId}/availability`)
                .set("Authorization", "Bearer valid-token")
                .send(body);

        beforeEach(() => {
            service.setAvailability.mockResolvedValue({ ...restaurant, isOpen: true });
        });

        it("should require authentication", async () => {
            const response = await request(app)
                .patch(`/api/restaurants/${restaurantId}/availability`)
                .send({ isOpen: true });

            expect(response.status).toBe(401);
            expect(service.setAvailability).not.toHaveBeenCalled();
        });

        it("should let the owner open the restaurant", async () => {
            authenticateAs(owner);

            const response = await toggleAvailability();

            expect(response.status).toBe(200);
            expect(response.body.data.restaurant.isOpen).toBe(true);
            expect(service.setAvailability).toHaveBeenCalledWith(restaurantId, true);
        });

        it("should let an active manager close the restaurant", async () => {
            authenticateAs(manager);
            assignStaffRole(manager, "manager");

            const response = await toggleAvailability({ isOpen: false });

            expect(response.status).toBe(200);
            expect(service.setAvailability).toHaveBeenCalledWith(restaurantId, false);
        });

        it("should reject staff whose role cannot manage availability", async () => {
            authenticateAs(cashier);
            assignStaffRole(cashier, "cashier");

            const response = await toggleAvailability();

            expect(response.status).toBe(403);
            expect(service.setAvailability).not.toHaveBeenCalled();
        });

        it("should reject a manager whose membership is deactivated", async () => {
            authenticateAs(manager);
            assignStaffRole(manager, "manager", false);

            const response = await toggleAvailability();

            expect(response.status).toBe(403);
            expect(service.setAvailability).not.toHaveBeenCalled();
        });

        it("should reject users without any relation to the restaurant", async () => {
            authenticateAs(customer);

            const response = await toggleAvailability();

            expect(response.status).toBe(403);
            expect(service.setAvailability).not.toHaveBeenCalled();
        });

        it("should not grant access from the global owner role alone", async () => {
            authenticateAs(otherOwner);

            const response = await toggleAvailability();

            expect(response.status).toBe(403);
            expect(service.setAvailability).not.toHaveBeenCalled();
        });

        it("should scope the staff lookup to the target restaurant and signed-in user", async () => {
            authenticateAs(manager);
            assignStaffRole(manager, "manager");

            await toggleAvailability();

            expect(staffRepo.getActiveStaffMember).toHaveBeenCalledWith(
                restaurantId,
                manager._id
            );
        });

        it("should reject an invalid availability payload", async () => {
            authenticateAs(owner);

            for (const body of [{}, { isOpen: "true" }, { isOpen: true, adminStatus: "active" }]) {
                const response = await toggleAvailability(body);

                expect(response.status).toBe(400);
            }
            expect(service.setAvailability).not.toHaveBeenCalled();
        });

        it("should return 404 when the restaurant does not exist", async () => {
            authenticateAs(owner);
            findRestaurants();

            const response = await toggleAvailability();

            expect(response.status).toBe(404);
            expect(service.setAvailability).not.toHaveBeenCalled();
        });

        it("should report a suspended restaurant that cannot be opened", async () => {
            authenticateAs(owner);
            service.setAvailability.mockRejectedValue(
                new AppError(409, "Suspended restaurants cannot be opened")
            );

            const response = await toggleAvailability();

            expect(response.status).toBe(409);
            expect(response.body).toEqual({
                success: false,
                message: "Suspended restaurants cannot be opened",
            });
        });
    });

    describe("POST /api/restaurants/admin/:restaurantId/suspend", () => {
        const suspend = (account, body) => {
            authenticateAs(account);
            return request(app)
                .post(`/api/restaurants/admin/${restaurantId}/suspend`)
                .set("Authorization", "Bearer valid-token")
                .send(body);
        };

        it("should reject non-admin users", async () => {
            const response = await suspend(owner, { reason: "Hygiene violation" });

            expect(response.status).toBe(403);
            expect(service.suspendRestaurant).not.toHaveBeenCalled();
        });

        it("should let an admin suspend a restaurant without a reason", async () => {
            service.suspendRestaurant.mockResolvedValue({
                ...restaurant,
                adminStatus: "suspended",
                isOpen: false,
            });

            const response = await suspend(admin, {});

            expect(response.status).toBe(200);
            expect(response.body.data.restaurant.adminStatus).toBe("suspended");
            expect(service.suspendRestaurant).toHaveBeenCalledWith(
                restaurantId.toString(),
                admin._id,
                undefined
            );
        });

        it("should accept a suspending request without any body", async () => {
            authenticateAs(admin);
            service.suspendRestaurant.mockResolvedValue(restaurant);

            const response = await request(app)
                .post(`/api/restaurants/admin/${restaurantId}/suspend`)
                .set("Authorization", "Bearer valid-token");

            expect(response.status).toBe(200);
            expect(service.suspendRestaurant).toHaveBeenCalledWith(
                restaurantId.toString(),
                admin._id,
                undefined
            );
        });

        it("should record a trimmed suspension reason", async () => {
            service.suspendRestaurant.mockResolvedValue(restaurant);

            const response = await suspend(admin, { reason: "  Hygiene violation  " });

            expect(response.status).toBe(200);
            expect(service.suspendRestaurant).toHaveBeenCalledWith(
                restaurantId.toString(),
                admin._id,
                "Hygiene violation"
            );
        });

        it("should reject an invalid or unrelated suspension payload", async () => {
            service.suspendRestaurant.mockResolvedValue(restaurant);

            for (const body of [
                { reason: "no" },
                { reason: "r".repeat(501) },
                { reason: "Hygiene violation", isPublic: false },
            ]) {
                const response = await suspend(admin, body);

                expect(response.status).toBe(400);
            }
            expect(service.suspendRestaurant).not.toHaveBeenCalled();
        });
    });

    describe("POST /api/restaurants/admin/:restaurantId/reactivate", () => {
        const reactivate = account => {
            authenticateAs(account);
            return request(app)
                .post(`/api/restaurants/admin/${restaurantId}/reactivate`)
                .set("Authorization", "Bearer valid-token");
        };

        it("should reject non-admin users", async () => {
            const response = await reactivate(owner);

            expect(response.status).toBe(403);
            expect(service.reactivateRestaurant).not.toHaveBeenCalled();
        });

        it("should let an admin reactivate a suspended restaurant", async () => {
            service.reactivateRestaurant.mockResolvedValue({
                ...restaurant,
                adminStatus: "active",
                isOpen: false,
            });

            const response = await reactivate(admin);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                data: { restaurant: { ...restaurant, adminStatus: "active", isOpen: false } },
            });
            expect(service.reactivateRestaurant).toHaveBeenCalledWith(restaurantId.toString());
        });
    });
});
