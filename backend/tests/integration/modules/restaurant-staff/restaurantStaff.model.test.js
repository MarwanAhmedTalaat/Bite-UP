const mongoose = require("mongoose");

const RestaurantStaff = require(
    "../../../../src/modules/restaurant-staff/restaurantStaff.model"
);

describe("Restaurant Staff model", () => {
    const validStaffMember = () => ({
        restaurantId: new mongoose.Types.ObjectId(),
        userId: new mongoose.Types.ObjectId(),
        role: "manager",
    });

    it("should accept scoped staff roles and activate memberships by default", async () => {
        for (const role of ["manager", "cashier", "kitchen"]) {
            const staffMember = new RestaurantStaff({ ...validStaffMember(), role });

            await expect(staffMember.validate()).resolves.toBeUndefined();
            expect(staffMember.isActive).toBe(true);
        }
    });

    it("should reject roles outside the scoped staff roles", async () => {
        for (const role of ["owner", "admin", "waiter", ""]) {
            const staffMember = new RestaurantStaff({ ...validStaffMember(), role });

            await expect(staffMember.validate()).rejects.toThrow();
        }
    });

    it("should require the restaurant, the user, and the role", async () => {
        const restaurantId = new mongoose.Types.ObjectId();
        const userId = new mongoose.Types.ObjectId();

        await expect(new RestaurantStaff({}).validate()).rejects.toThrow();
        await expect(
            new RestaurantStaff({ userId, role: "manager" }).validate()
        ).rejects.toThrow();
        await expect(
            new RestaurantStaff({ restaurantId, role: "manager" }).validate()
        ).rejects.toThrow();
    });

    it("should throw on fields outside the membership shape", () => {
        expect(() =>
            new RestaurantStaff({
                ...validStaffMember(),
                ownerId: new mongoose.Types.ObjectId(),
            })
        ).toThrow();
    });

    it("should define the unique membership and user membership indexes", () => {
        const indexes = RestaurantStaff.schema.indexes();

        expect(indexes).toEqual(
            expect.arrayContaining([
                [{ restaurantId: 1, userId: 1 }, expect.objectContaining({ unique: true })],
                [{ userId: 1, isActive: 1 }, expect.any(Object)],
            ])
        );
    });
});
