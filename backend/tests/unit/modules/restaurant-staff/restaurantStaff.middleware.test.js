jest.mock("../../../../src/modules/restaurant/restaurant.repository", () => ({
    getRestaurantById: jest.fn(),
}));
jest.mock(
    "../../../../src/modules/restaurant-staff/restaurantStaff.repository",
    () => ({
        getActiveStaffMember: jest.fn(),
    })
);

const mongoose = require("mongoose");
const restaurantRepo = require("../../../../src/modules/restaurant/restaurant.repository");
const staffRepo = require(
    "../../../../src/modules/restaurant-staff/restaurantStaff.repository"
);
const {
    requireRestaurantOwner,
    requireRestaurantRole,
} = require("../../../../src/modules/restaurant-staff/restaurantStaff.middleware");

describe("Restaurant Staff Middleware", () => {
    const restaurantId = new mongoose.Types.ObjectId();
    const ownerId = new mongoose.Types.ObjectId();
    const managerId = new mongoose.Types.ObjectId();
    const cashierId = new mongoose.Types.ObjectId();
    const outsiderId = new mongoose.Types.ObjectId();

    const restaurant = {
        _id: restaurantId,
        ownerId,
        adminStatus: "active",
        isOpen: false,
        isPublic: true,
    };

    const run = async (middleware, { userId, targetId = restaurantId, ...overrides } = {}) => {
        const req = {
            params: { restaurantId: String(targetId) },
            user: { _id: userId, role: "customer" },
            body: {},
            ...overrides,
        };
        const next = jest.fn();

        await middleware(req, {}, next);
        return { req, next };
    };

    const membership = (userId, role, isActive = true) => ({
        _id: "staff-1",
        restaurantId,
        userId,
        role,
        isActive,
    });

    beforeEach(() => {
        jest.clearAllMocks();
        restaurantRepo.getRestaurantById.mockResolvedValue(restaurant);
        staffRepo.getActiveStaffMember.mockResolvedValue(null);
    });

    describe("requireRestaurantOwner", () => {
        it("should reject a malformed restaurant id before querying", async () => {
            const { next } = await run(requireRestaurantOwner, {
                userId: ownerId,
                targetId: "not-an-id",
            });

            expect(next).toHaveBeenCalledWith(
                expect.objectContaining({ status: 400, message: "Invalid restaurant id" })
            );
            expect(restaurantRepo.getRestaurantById).not.toHaveBeenCalled();
        });

        it("should report a missing restaurant", async () => {
            restaurantRepo.getRestaurantById.mockResolvedValue(null);

            const { next } = await run(requireRestaurantOwner, { userId: ownerId });

            expect(next).toHaveBeenCalledWith(
                expect.objectContaining({ status: 404, message: "Restaurant not found" })
            );
        });

        it("should verify the owner inside the database and expose the restaurant", async () => {
            const { req, next } = await run(requireRestaurantOwner, { userId: ownerId });

            expect(restaurantRepo.getRestaurantById).toHaveBeenCalledWith(restaurantId.toString());
            expect(req.restaurant).toBe(restaurant);
            expect(next).toHaveBeenCalledWith();
        });

        it("should reject anyone who is not the owner of the restaurant", async () => {
            for (const userId of [outsiderId, managerId]) {
                const { req, next } = await run(requireRestaurantOwner, { userId });

                expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
                expect(req.restaurant).toBeUndefined();
            }

            expect(staffRepo.getActiveStaffMember).not.toHaveBeenCalled();
        });

        it("should not trust a global role or client-supplied ownership", async () => {
            const { next } = await run(requireRestaurantOwner, {
                userId: outsiderId,
                user: { _id: outsiderId, role: "admin" },
                body: { ownerId: ownerId.toString() },
            });

            expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
        });
    });

    describe("requireRestaurantRole", () => {
        const manage = requireRestaurantRole("manager");

        it("should reject a malformed or missing restaurant", async () => {
            const malformed = await run(manage, { userId: ownerId, targetId: "not-an-id" });
            expect(malformed.next).toHaveBeenCalledWith(
                expect.objectContaining({ status: 400 })
            );

            restaurantRepo.getRestaurantById.mockResolvedValue(null);
            const missing = await run(manage, { userId: ownerId });
            expect(missing.next).toHaveBeenCalledWith(
                expect.objectContaining({ status: 404, message: "Restaurant not found" })
            );

            expect(staffRepo.getActiveStaffMember).not.toHaveBeenCalled();
        });

        it("should let the owner through every staff role check", async () => {
            for (const roles of [["manager"], ["cashier", "kitchen"]]) {
                const { req, next } = await run(requireRestaurantRole(...roles), {
                    userId: ownerId,
                });

                expect(next).toHaveBeenCalledWith();
                expect(req.restaurant).toBe(restaurant);
            }

            expect(staffRepo.getActiveStaffMember).not.toHaveBeenCalled();
        });

        it("should grant an active staff member with an allowed role", async () => {
            const activeManager = membership(managerId, "manager");
            staffRepo.getActiveStaffMember.mockResolvedValue(activeManager);

            const { req, next } = await run(manage, { userId: managerId });

            expect(staffRepo.getActiveStaffMember).toHaveBeenCalledWith(restaurantId, managerId);
            expect(next).toHaveBeenCalledWith();
            expect(req.restaurant).toBe(restaurant);
            expect(req.staffMember).toBe(activeManager);
        });

        it("should accept any of the allowed roles", async () => {
            staffRepo.getActiveStaffMember.mockResolvedValue(membership(cashierId, "cashier"));

            const { next } = await run(requireRestaurantRole("manager", "cashier"), {
                userId: cashierId,
            });

            expect(next).toHaveBeenCalledWith();
        });

        it("should reject an active staff member without an allowed role", async () => {
            staffRepo.getActiveStaffMember.mockResolvedValue(membership(cashierId, "cashier"));

            const { req, next } = await run(manage, { userId: cashierId });

            expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
            expect(req.staffMember).toBeUndefined();
        });

        it("should reject a staff member whose membership is deactivated", async () => {
            staffRepo.getActiveStaffMember.mockResolvedValue(
                membership(managerId, "manager", false)
            );

            const { next } = await run(manage, { userId: managerId });

            expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
        });

        it("should reject staff whose membership belongs to another restaurant", async () => {
            staffRepo.getActiveStaffMember.mockImplementation(
                async (targetRestaurantId, signedInUserId) =>
                    targetRestaurantId.equals(restaurantId) &&
                    signedInUserId.equals(managerId)
                        ? membership(managerId, "cashier")
                        : null
            );

            const { next } = await run(manage, { userId: managerId });

            expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
            expect(staffRepo.getActiveStaffMember).toHaveBeenCalledWith(restaurantId, managerId);
        });

        it("should not trust the global role or client-supplied roles", async () => {
            for (const role of ["owner", "admin", "manager"]) {
                const { next } = await run(manage, {
                    userId: outsiderId,
                    user: { _id: outsiderId, role },
                    body: {
                        role: "manager",
                        ownerId: ownerId.toString(),
                        restaurantId: restaurantId.toString(),
                    },
                });

                expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
            }

            expect(staffRepo.getActiveStaffMember).toHaveBeenCalledWith(
                restaurantId,
                outsiderId
            );
        });
    });
});
