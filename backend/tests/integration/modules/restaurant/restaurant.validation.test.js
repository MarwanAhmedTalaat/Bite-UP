const {
    updateRestaurantSchema,
    availabilitySchema,
    suspendRestaurantSchema,
    publicRestaurantListQuerySchema,
} = require("../../../../src/modules/restaurant/restaurant.validation");

describe("Restaurant Validation", () => {
    const address = {
        city: "New Nubaria City",
        district: "Central",
        street: "Market Road",
    };

    describe("updateRestaurantSchema", () => {
        it("should accept core profile fields", () => {
            const result = updateRestaurantSchema.safeParse({
                name: "Nubaria Grill",
                description: "Local grilled food",
                contactPhone: "+201012345678",
                address,
            });

            expect(result.success).toBe(true);
        });

        it("should trim string values", () => {
            const result = updateRestaurantSchema.safeParse({ name: "  Nubaria Grill  " });

            expect(result.data.name).toBe("Nubaria Grill");
        });

        it("should reject an empty object", () => {
            const result = updateRestaurantSchema.safeParse({});

            expect(result.success).toBe(false);
        });

        it("should reject every protected restaurant field", () => {
            const protectedFields = {
                ownerId: "64b000000000000000000001",
                applicationId: "64b000000000000000000002",
                adminStatus: "active",
                isPublic: true,
                isOpen: true,
                suspendedAt: "2026-01-01T00:00:00.000Z",
                suspendedBy: "64b000000000000000000003",
                suspensionReason: "Not relevant",
            };

            for (const [field, value] of Object.entries(protectedFields)) {
                const result = updateRestaurantSchema.safeParse({
                    name: "Nubaria Grill",
                    [field]: value,
                });

                expect(result.success).toBe(false);
            }
        });

        it("should reject invalid names, descriptions, phone numbers, and addresses", () => {
            const invalidPayloads = [
                { name: "N" },
                { name: "N".repeat(101) },
                { description: "" },
                { description: "d".repeat(1001) },
                { contactPhone: "0101234567" },
                { contactPhone: "+201912345678" },
                { address: { ...address, city: "Alexandria" } },
                { address: { ...address, district: "" } },
                { address: { ...address, latitude: 31.05 } },
                { address: { ...address, latitude: 100, longitude: 31.05 } },
                { address: { ...address, isPublic: false } },
            ];

            for (const payload of invalidPayloads) {
                expect(updateRestaurantSchema.safeParse(payload).success).toBe(false);
            }
        });

        it("should accept optional address details", () => {
            const result = updateRestaurantSchema.safeParse({
                address: {
                    ...address,
                    building: "12",
                    landmark: "Near the square",
                    latitude: 30.33,
                    longitude: 30.33,
                },
            });

            expect(result.success).toBe(true);
        });
    });

    describe("availabilitySchema", () => {
        it("should accept a boolean availability flag", () => {
            expect(availabilitySchema.safeParse({ isOpen: true }).success).toBe(true);
            expect(availabilitySchema.safeParse({ isOpen: false }).success).toBe(true);
        });

        it("should reject missing, string, and extra values", () => {
            for (const payload of [{}, { isOpen: "true" }, { isOpen: 1 }, { isOpen: null },
                { isOpen: true, adminStatus: "active" }]) {
                expect(availabilitySchema.safeParse(payload).success).toBe(false);
            }
        });
    });

    describe("suspendRestaurantSchema", () => {
        it("should accept a missing body because the reason is optional", () => {
            const result = suspendRestaurantSchema.safeParse(undefined);

            expect(result.success).toBe(true);
            expect(result.data).toEqual({});
        });

        it("should accept and trim an optional suspension reason", () => {
            expect(suspendRestaurantSchema.safeParse({}).data).toEqual({});
            expect(
                suspendRestaurantSchema.safeParse({ reason: "  Hygiene violation  " }).data
            ).toEqual({ reason: "Hygiene violation" });
        });

        it("should reject empty, oversized, and unrelated values", () => {
            for (const payload of [
                { reason: "no" },
                { reason: "r".repeat(501) },
                { reason: null },
                { reason: "Hygiene violation", isPublic: false },
                { reason: "Hygiene violation", adminStatus: "suspended" },
            ]) {
                expect(suspendRestaurantSchema.safeParse(payload).success).toBe(false);
            }
        });
    });

    describe("publicRestaurantListQuerySchema", () => {
        it("should default to the first page of twenty restaurants", () => {
            const result = publicRestaurantListQuerySchema.safeParse({});

            expect(result.data).toEqual({ page: 1, limit: 20 });
        });

        it("should coerce the open filter from an explicit true or false", () => {
            expect(publicRestaurantListQuerySchema.safeParse({ isOpen: "false" }).data.isOpen).toBe(false);
            expect(publicRestaurantListQuerySchema.safeParse({ isOpen: "true" }).data.isOpen).toBe(true);
        });

        it("should coerce page numbers and limits", () => {
            const result = publicRestaurantListQuerySchema.safeParse({ page: "3", limit: "5" });

            expect(result.data).toEqual({ page: 3, limit: 5 });
        });

        it("should reject filters outside the public contract", () => {
            for (const query of [
                { isOpen: "yes" },
                { isOpen: "" },
                { page: "0" },
                { page: "abc" },
                { page: "1.5" },
                { limit: "101" },
                { isPublic: "false" },
                { adminStatus: "suspended" },
                { ownerId: "64b000000000000000000001" },
            ]) {
                expect(publicRestaurantListQuerySchema.safeParse(query).success).toBe(false);
            }
        });
    });
});
