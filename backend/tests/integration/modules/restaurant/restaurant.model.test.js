const mongoose = require("mongoose");

const Restaurant = require("../../../../src/modules/restaurant/restaurant.model");

describe("Restaurant model", () => {
    const validRestaurant = () => ({
        applicationId: new mongoose.Types.ObjectId(),
        ownerId: new mongoose.Types.ObjectId(),
        name: "Nubaria Grill",
        description: "Local grilled food",
        contactPhone: "+201012345678",
        address: {
            city: "New Nubaria City",
            district: "Central",
            street: "Market Road",
        },
    });

    it("should keep approved restaurants closed and hidden by default", async () => {
        const restaurant = new Restaurant(validRestaurant());

        await expect(restaurant.validate()).resolves.toBeUndefined();
        expect(restaurant.adminStatus).toBe("active");
        expect(restaurant.isOpen).toBe(false);
        expect(restaurant.isPublic).toBe(false);
        expect(restaurant.suspendedAt).toBeNull();
        expect(restaurant.suspendedBy).toBeNull();
        expect(restaurant.suspensionReason).toBeNull();
    });

    it("should throw on fields outside the approved restaurant shape", () => {
        expect(() =>
            new Restaurant({ ...validRestaurant(), isFeatured: true })
        ).toThrow();
    });

    it("should reject unsupported statuses, cities, and oversized values", async () => {
        const address = validRestaurant().address;

        await expect(
            new Restaurant({ ...validRestaurant(), adminStatus: "closed" }).validate()
        ).rejects.toThrow();
        await expect(
            new Restaurant({
                ...validRestaurant(),
                address: { ...address, city: "Alexandria" },
            }).validate()
        ).rejects.toThrow();
        await expect(
            new Restaurant({ ...validRestaurant(), contactPhone: "1".repeat(21) }).validate()
        ).rejects.toThrow();
        await expect(
            new Restaurant({ name: "Nubaria Grill" }).validate()
        ).rejects.toThrow();
    });

    it("should keep the public listing and owner dashboard indexes", () => {
        const indexes = Restaurant.schema.indexes();

        expect(indexes).toEqual(
            expect.arrayContaining([
                expect.arrayContaining([
                    { adminStatus: 1, isPublic: 1, name: 1 },
                    expect.any(Object),
                ]),
                expect.arrayContaining([
                    { ownerId: 1, adminStatus: 1 },
                    expect.any(Object),
                ]),
            ])
        );
    });
});
