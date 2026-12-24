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
jest.mock("../../../../src/modules/restaurant-staff/restaurantStaff.service");

const request = require("supertest");
const app = require("../../../../src/app");
const service = require("../../../../src/modules/restaurant-staff/restaurantStaff.service");
const restaurantRepo = require("../../../../src/modules/restaurant/restaurant.repository");
const userRepo = require("../../../../src/modules/user/user.repository");
const sessionService = require("../../../../src/modules/session/session.service.js");
const token = require("../../../../src/core/utils/token");
const AppError = require("../../../../src/core/utils/AppError");

describe("Restaurant Staff Routes", () => {
    const restaurantId = "64b000000000000000000010";
    const otherRestaurantId = "64b000000000000000000011";
    const staffId = "64b000000000000000000012";
    const newStaffUserId = "64b000000000000000000013";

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

    const staffUrl = `/api/restaurants/${restaurantId}/staff`;
    const memberUrl = `${staffUrl}/${staffId}`;
    const validMember = { userId: newStaffUserId, role: "manager" };

    const authenticateAs = account => {
        token.verifyAccessToken.mockReturnValue({
            userId: account._id,
            sessionId: `${account._id}-session`,
        });
        userRepo.getUser.mockResolvedValue(account);
    };

    beforeEach(() => {
        jest.clearAllMocks();
        sessionService.isAccessSessionActive.mockResolvedValue(true);
        restaurantRepo.getRestaurantById.mockImplementation(
            async id =>
                [restaurant, otherRestaurant].find(item => item._id.toString() === id) || null
        );
    });

    describe("POST /api/restaurants/:restaurantId/staff", () => {
        const addStaff = (account, body = validMember, url = staffUrl) => {
            authenticateAs(account);
            return request(app)
                .post(url)
                .set("Authorization", "Bearer valid-token")
                .send(body);
        };

        it("should require authentication", async () => {
            const response = await request(app).post(staffUrl).send(validMember);

            expect(response.status).toBe(401);
            expect(service.addStaffMember).not.toHaveBeenCalled();
        });

        it("should let the owner add a staff member", async () => {
            const staffMember = { _id: staffId, ...validMember, isActive: true };
            service.addStaffMember.mockResolvedValue(staffMember);

            const response = await addStaff(owner);

            expect(response.status).toBe(201);
            expect(response.body).toEqual({
                success: true,
                data: { staffMember },
            });
            expect(service.addStaffMember).toHaveBeenCalledWith(restaurant, validMember);
        });

        it("should reject anyone who is not the owner of the restaurant", async () => {
            for (const account of [otherOwner, manager, cashier, customer]) {
                const response = await addStaff(account);

                expect(response.status).toBe(403);
            }

            expect(service.addStaffMember).not.toHaveBeenCalled();
        });

        it("should return 404 when the restaurant does not exist", async () => {
            const response = await addStaff(
                owner,
                validMember,
                "/api/restaurants/64b000000000000000000099/staff"
            );

            expect(response.status).toBe(404);
            expect(service.addStaffMember).not.toHaveBeenCalled();
        });

        it("should reject a malformed restaurant id", async () => {
            const response = await addStaff(owner, validMember, "/api/restaurants/not-an-id/staff");

            expect(response.status).toBe(400);
            expect(service.addStaffMember).not.toHaveBeenCalled();
        });

        it("should reject an invalid staff payload", async () => {
            service.addStaffMember.mockResolvedValue({ _id: staffId });

            for (const body of [
                { userId: newStaffUserId, role: "admin" },
                { userId: newStaffUserId },
                { role: "manager" },
                { ...validMember, isActive: true },
                { ...validMember, ownerId: otherOwner._id },
            ]) {
                const response = await addStaff(owner, body);

                expect(response.status).toBe(400);
            }

            expect(service.addStaffMember).not.toHaveBeenCalled();
        });

        it("should report a duplicate membership as a conflict", async () => {
            service.addStaffMember.mockRejectedValue(
                new AppError(409, "User is already a staff member of this restaurant")
            );

            const response = await addStaff(owner);

            expect(response.status).toBe(409);
            expect(response.body).toEqual({
                success: false,
                message: "User is already a staff member of this restaurant",
            });
        });
    });

    describe("GET /api/restaurants/:restaurantId/staff", () => {
        const listStaff = account => {
            authenticateAs(account);
            return request(app).get(staffUrl).set("Authorization", "Bearer valid-token");
        };

        it("should require authentication", async () => {
            const response = await request(app).get(staffUrl);

            expect(response.status).toBe(401);
            expect(service.listStaffMembers).not.toHaveBeenCalled();
        });

        it("should list the staff for the owner", async () => {
            const staffMembers = [{ _id: staffId, role: "manager", isActive: true }];
            service.listStaffMembers.mockResolvedValue(staffMembers);

            const response = await listStaff(owner);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                results: 1,
                data: { staffMembers },
            });
            expect(service.listStaffMembers).toHaveBeenCalledWith(restaurant);
        });

        it("should not let staff or other owners list the staff", async () => {
            for (const account of [otherOwner, manager, cashier, customer]) {
                const response = await listStaff(account);

                expect(response.status).toBe(403);
            }

            expect(service.listStaffMembers).not.toHaveBeenCalled();
        });
    });

    describe("PATCH /api/restaurants/:restaurantId/staff/:staffId", () => {
        const updateStaff = (account, body = { role: "cashier" }, url = memberUrl) => {
            authenticateAs(account);
            return request(app)
                .patch(url)
                .set("Authorization", "Bearer valid-token")
                .send(body);
        };

        it("should require authentication", async () => {
            const response = await request(app).patch(memberUrl).send({ role: "cashier" });

            expect(response.status).toBe(401);
            expect(service.updateStaffMember).not.toHaveBeenCalled();
        });

        it("should let the owner update a staff member", async () => {
            service.updateStaffMember.mockResolvedValue({
                _id: staffId,
                role: "cashier",
                isActive: true,
            });

            const response = await updateStaff(owner, { role: "cashier", isActive: false });

            expect(response.status).toBe(200);
            expect(service.updateStaffMember).toHaveBeenCalledWith(restaurant, staffId.toString(), {
                role: "cashier",
                isActive: false,
            });
        });

        it("should reject non-owners before touching the staff member", async () => {
            for (const account of [otherOwner, manager, cashier, customer]) {
                const response = await updateStaff(account);

                expect(response.status).toBe(403);
            }

            expect(service.updateStaffMember).not.toHaveBeenCalled();
        });

        it("should not let an owner update staff through another restaurant's path", async () => {
            const response = await updateStaff(
                owner,
                { role: "cashier" },
                `/api/restaurants/${otherRestaurantId}/staff/${staffId}`
            );

            expect(response.status).toBe(403);
            expect(service.updateStaffMember).not.toHaveBeenCalled();
        });

        it("should reject an invalid update", async () => {
            service.updateStaffMember.mockResolvedValue({ _id: staffId });

            for (const body of [{}, { isActive: "false" }, { role: "admin" }, { userId: owner._id }]) {
                const response = await updateStaff(owner, body);

                expect(response.status).toBe(400);
            }

            expect(service.updateStaffMember).not.toHaveBeenCalled();
        });

        it("should report a staff member outside the restaurant", async () => {
            service.updateStaffMember.mockRejectedValue(
                new AppError(404, "Staff member not found")
            );

            const response = await updateStaff(owner);

            expect(response.status).toBe(404);
            expect(response.body).toEqual({
                success: false,
                message: "Staff member not found",
            });
        });
    });

    describe("DELETE /api/restaurants/:restaurantId/staff/:staffId", () => {
        const removeStaff = account => {
            authenticateAs(account);
            return request(app)
                .delete(memberUrl)
                .set("Authorization", "Bearer valid-token");
        };

        it("should require authentication", async () => {
            const response = await request(app).delete(memberUrl);

            expect(response.status).toBe(401);
            expect(service.removeStaffMember).not.toHaveBeenCalled();
        });

        it("should let the owner remove a staff member", async () => {
            service.removeStaffMember.mockResolvedValue({ _id: staffId });

            const response = await removeStaff(owner);

            expect(response.status).toBe(204);
            expect(response.body).toEqual({});
            expect(service.removeStaffMember).toHaveBeenCalledWith(restaurant, staffId.toString());
        });

        it("should reject non-owners", async () => {
            for (const account of [otherOwner, manager, cashier, customer]) {
                const response = await removeStaff(account);

                expect(response.status).toBe(403);
            }

            expect(service.removeStaffMember).not.toHaveBeenCalled();
        });
    });
});
