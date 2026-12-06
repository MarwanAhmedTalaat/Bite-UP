const mongoose = require("mongoose");

const service = require("../../../../src/modules/restaurant-staff/restaurantStaff.service");
const staffRepo = require("../../../../src/modules/restaurant-staff/restaurantStaff.repository");
const userRepo = require("../../../../src/modules/user/user.repository");

jest.mock("../../../../src/modules/restaurant-staff/restaurantStaff.repository", () => ({
    createStaffMember: jest.fn(),
    getActiveStaffMember: jest.fn(),
    listStaffMembers: jest.fn(),
    updateStaffMember: jest.fn(),
    deleteStaffMember: jest.fn(),
}));
jest.mock("../../../../src/modules/user/user.repository", () => ({
    getUser: jest.fn(),
}));

describe("Restaurant Staff Service", () => {
    const restaurantId = new mongoose.Types.ObjectId();
    const ownerId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();
    const staffId = new mongoose.Types.ObjectId();

    const restaurant = { _id: restaurantId, ownerId };

    const makeStaffMember = (overrides = {}) => ({
        _id: staffId,
        restaurantId,
        userId,
        role: "manager",
        isActive: true,
        ...overrides,
    });

    beforeEach(() => {
        jest.clearAllMocks();
        userRepo.getUser.mockResolvedValue({
            _id: userId,
            role: "customer",
            accountStatus: "active",
            isDeleted: false,
        });
        staffRepo.createStaffMember.mockImplementation(async data => ({
            _id: staffId,
            isActive: true,
            ...data,
        }));
    });

    describe("addStaffMember", () => {
        it("should add an existing user to the restaurant staff", async () => {
            const staffMember = await service.addStaffMember(restaurant, {
                userId: userId.toString(),
                role: "manager",
            });

            expect(userRepo.getUser).toHaveBeenCalledWith(userId);
            expect(staffRepo.createStaffMember).toHaveBeenCalledWith({
                restaurantId,
                userId,
                role: "manager",
            });
            expect(staffMember).toMatchObject({
                restaurantId,
                userId,
                role: "manager",
                isActive: true,
            });
        });

        it("should reject the restaurant owner as a staff member", async () => {
            await expect(
                service.addStaffMember(restaurant, {
                    userId: ownerId.toString(),
                    role: "manager",
                })
            ).rejects.toMatchObject({
                status: 400,
                message: "Restaurant owner cannot be added as a staff member",
            });

            expect(userRepo.getUser).not.toHaveBeenCalled();
            expect(staffRepo.createStaffMember).not.toHaveBeenCalled();
        });

        it("should reject users that do not exist", async () => {
            userRepo.getUser.mockResolvedValue(null);

            await expect(
                service.addStaffMember(restaurant, { userId: userId.toString(), role: "cashier" })
            ).rejects.toMatchObject({ status: 404, message: "User not found" });

            expect(staffRepo.createStaffMember).not.toHaveBeenCalled();
        });

        it("should reject deleted users", async () => {
            userRepo.getUser.mockResolvedValue({ _id: userId, isDeleted: true });

            await expect(
                service.addStaffMember(restaurant, { userId: userId.toString(), role: "cashier" })
            ).rejects.toMatchObject({ status: 404 });

            expect(staffRepo.createStaffMember).not.toHaveBeenCalled();
        });

        it("should reject accounts that are not active without revealing their status", async () => {
            for (const accountStatus of ["suspended", "blocked", "pending_activation"]) {
                userRepo.getUser.mockResolvedValue({ _id: userId, accountStatus });

                await expect(
                    service.addStaffMember(restaurant, { userId: userId.toString(), role: "cashier" })
                ).rejects.toMatchObject({ status: 404, message: "User not found" });
            }

            expect(staffRepo.createStaffMember).not.toHaveBeenCalled();
        });

        it("should report a duplicate membership as a conflict", async () => {
            staffRepo.createStaffMember.mockRejectedValue({ code: 11000 });

            await expect(
                service.addStaffMember(restaurant, { userId: userId.toString(), role: "cashier" })
            ).rejects.toMatchObject({
                status: 409,
                message: "User is already a staff member of this restaurant",
            });
        });

        it("should reject malformed user ids", async () => {
            await expect(
                service.addStaffMember(restaurant, { userId: "not-an-id", role: "cashier" })
            ).rejects.toMatchObject({ status: 400, message: "Invalid user id" });

            expect(userRepo.getUser).not.toHaveBeenCalled();
        });

        it("should pass through unexpected storage failures", async () => {
            const failure = new Error("database unavailable");
            staffRepo.createStaffMember.mockRejectedValue(failure);

            await expect(
                service.addStaffMember(restaurant, { userId: userId.toString(), role: "cashier" })
            ).rejects.toBe(failure);
        });
    });

    describe("listStaffMembers", () => {
        it("should list the staff of the verified restaurant only", async () => {
            staffRepo.listStaffMembers.mockResolvedValue([makeStaffMember()]);

            const staffMembers = await service.listStaffMembers(restaurant);

            expect(staffRepo.listStaffMembers).toHaveBeenCalledWith(restaurantId);
            expect(staffMembers).toHaveLength(1);
        });
    });

    describe("updateStaffMember", () => {
        it("should update the role and activation of a staff member", async () => {
            staffRepo.updateStaffMember.mockResolvedValue(
                makeStaffMember({ role: "cashier", isActive: false })
            );

            const staffMember = await service.updateStaffMember(restaurant, staffId.toString(), {
                role: "cashier",
                isActive: false,
            });

            expect(staffRepo.updateStaffMember).toHaveBeenCalledWith(
                { _id: staffId.toString(), restaurantId },
                { $set: { role: "cashier", isActive: false } }
            );
            expect(staffMember).toMatchObject({ role: "cashier", isActive: false });
        });

        it("should strip fields the owner cannot change through an update", async () => {
            await service.updateStaffMember(restaurant, staffId, {
                isActive: false,
                userId: ownerId,
                restaurantId: new mongoose.Types.ObjectId(),
                ownerId,
            });

            expect(staffRepo.updateStaffMember).toHaveBeenCalledWith(
                { _id: staffId, restaurantId },
                { $set: { isActive: false } }
            );
        });

        it("should reject an update without a role or activation flag", async () => {
            await expect(
                service.updateStaffMember(restaurant, staffId, { userId: ownerId })
            ).rejects.toMatchObject({
                status: 400,
                message: "No valid fields provided for update",
            });

            expect(staffRepo.updateStaffMember).not.toHaveBeenCalled();
        });

        it("should report a staff member that is not part of the restaurant", async () => {
            staffRepo.updateStaffMember.mockResolvedValue(null);

            await expect(
                service.updateStaffMember(restaurant, staffId, { role: "cashier" })
            ).rejects.toMatchObject({ status: 404, message: "Staff member not found" });
        });

        it("should reject malformed staff ids", async () => {
            await expect(
                service.updateStaffMember(restaurant, "not-an-id", { role: "cashier" })
            ).rejects.toMatchObject({ status: 400, message: "Invalid staff member id" });

            expect(staffRepo.updateStaffMember).not.toHaveBeenCalled();
        });
    });

    describe("removeStaffMember", () => {
        it("should remove a staff member scoped to the verified restaurant", async () => {
            staffRepo.deleteStaffMember.mockResolvedValue(makeStaffMember());

            await service.removeStaffMember(restaurant, staffId.toString());

            expect(staffRepo.deleteStaffMember).toHaveBeenCalledWith({
                _id: staffId.toString(),
                restaurantId,
            });
        });

        it("should report a staff member that is not part of the restaurant", async () => {
            staffRepo.deleteStaffMember.mockResolvedValue(null);

            await expect(service.removeStaffMember(restaurant, staffId)).rejects.toMatchObject({
                status: 404,
                message: "Staff member not found",
            });
        });

        it("should reject malformed staff ids", async () => {
            await expect(service.removeStaffMember(restaurant, "not-an-id")).rejects.toMatchObject({
                status: 400,
            });

            expect(staffRepo.deleteStaffMember).not.toHaveBeenCalled();
        });
    });
});
