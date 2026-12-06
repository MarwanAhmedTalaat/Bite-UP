const {
    addStaffSchema,
    updateStaffSchema,
} = require("../../../../src/modules/restaurant-staff/restaurantStaff.validation");

describe("Restaurant Staff Validation", () => {
    const userId = "64b000000000000000000001";

    describe("addStaffSchema", () => {
        it("should accept a user with a scoped staff role", () => {
            for (const role of ["manager", "cashier", "kitchen"]) {
                expect(addStaffSchema.safeParse({ userId, role }).success).toBe(true);
            }
        });

        it("should reject roles outside the scoped staff roles", () => {
            for (const role of ["owner", "admin", "waiter", ""]) {
                expect(addStaffSchema.safeParse({ userId, role }).success).toBe(false);
            }
        });

        it("should reject missing fields", () => {
            for (const payload of [{}, { userId }, { role: "manager" }, { userId: "", role: "manager" }]) {
                expect(addStaffSchema.safeParse(payload).success).toBe(false);
            }
        });

        it("should reject privilege fields the owner cannot assign directly", () => {
            for (const payload of [
                { userId, role: "manager", isActive: true },
                { userId, role: "manager", restaurantId: "64b000000000000000000002" },
                { userId, role: "manager", ownerId: "64b000000000000000000003" },
            ]) {
                expect(addStaffSchema.safeParse(payload).success).toBe(false);
            }
        });
    });

    describe("updateStaffSchema", () => {
        it("should accept role and activation updates", () => {
            expect(updateStaffSchema.safeParse({ role: "cashier" }).success).toBe(true);
            expect(updateStaffSchema.safeParse({ isActive: false }).success).toBe(true);
            expect(
                updateStaffSchema.safeParse({ role: "kitchen", isActive: true }).success
            ).toBe(true);
        });

        it("should reject an empty object", () => {
            expect(updateStaffSchema.safeParse({}).success).toBe(false);
        });

        it("should reject string booleans, unknown roles, and protected fields", () => {
            for (const payload of [
                { isActive: "false" },
                { isActive: 0 },
                { role: "admin" },
                { role: "cashier", userId: "64b000000000000000000004" },
                { isActive: false, restaurantId: "64b000000000000000000005" },
            ]) {
                expect(updateStaffSchema.safeParse(payload).success).toBe(false);
            }
        });
    });
});
