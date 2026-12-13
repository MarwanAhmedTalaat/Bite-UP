const {
    createOfferSchema,
    updateOfferSchema,
    offerStatusSchema,
    managedOfferListQuerySchema,
} = require("../../../../src/modules/offer/offer.validation");

describe("Offer Validation", () => {
    const itemId = "64b000000000000000000001";
    const categoryId = "64b000000000000000000002";

    describe("createOfferSchema", () => {
        it("should accept valid restaurant, category, and item offers with defaults", () => {
            const restaurantOffer = createOfferSchema.safeParse({
                targetType: "restaurant",
                title: "  Eid Discount  ",
                discountType: "percentage",
                discountValue: 20,
            });
            expect(restaurantOffer.success).toBe(true);
            expect(restaurantOffer.data).toEqual({
                targetType: "restaurant",
                title: "Eid Discount",
                discountType: "percentage",
                discountValue: 20,
                priority: 0,
            });

            const categoryOffer = createOfferSchema.safeParse({
                targetType: "category",
                categoryId,
                title: "Grills Deal",
                discountType: "fixed",
                discountValue: 15.5,
                priority: "3",
                startsAt: "2026-05-01T10:00:00.000Z",
                endsAt: "2026-05-02T10:00:00.000Z",
            });
            expect(categoryOffer.success).toBe(true);
            expect(categoryOffer.data.priority).toBe(3);

            const itemOffer = createOfferSchema.safeParse({
                targetType: "item",
                itemId,
                title: "Burger Promo",
                description: "Limited time",
                discountType: "percentage",
                discountValue: 100,
            });
            expect(itemOffer.success).toBe(true);
        });

        it("should reject mismatched target references and unknown fields", () => {
            for (const payload of [
                {
                    targetType: "item",
                    title: "Missing item",
                    discountType: "fixed",
                    discountValue: 5,
                },
                {
                    targetType: "item",
                    itemId,
                    categoryId,
                    title: "Extra category",
                    discountType: "fixed",
                    discountValue: 5,
                },
                {
                    targetType: "category",
                    title: "Missing category",
                    discountType: "fixed",
                    discountValue: 5,
                },
                {
                    targetType: "category",
                    categoryId,
                    itemId,
                    title: "Extra item",
                    discountType: "fixed",
                    discountValue: 5,
                },
                {
                    targetType: "restaurant",
                    itemId,
                    title: "Restaurant with item",
                    discountType: "fixed",
                    discountValue: 5,
                },
                {
                    targetType: "restaurant",
                    categoryId,
                    title: "Restaurant with category",
                    discountType: "fixed",
                    discountValue: 5,
                },
                {
                    targetType: "restaurant",
                    title: "Unknown field",
                    discountType: "fixed",
                    discountValue: 5,
                    isActive: false,
                },
            ]) {
                expect(createOfferSchema.safeParse(payload).success).toBe(false);
            }
        });

        it("should reject percentage discounts above 100 and invalid date ranges", () => {
            const over100 = createOfferSchema.safeParse({
                targetType: "restaurant",
                title: "Too High",
                discountType: "percentage",
                discountValue: 101,
            });
            expect(over100.success).toBe(false);
            expect(over100.error.issues[0].message).toBe(
                "Percentage discount cannot exceed 100"
            );

            const badDates = createOfferSchema.safeParse({
                targetType: "restaurant",
                title: "Bad Window",
                discountType: "fixed",
                discountValue: 10,
                startsAt: "2026-05-02T10:00:00.000Z",
                endsAt: "2026-05-01T10:00:00.000Z",
            });
            expect(badDates.success).toBe(false);
            expect(badDates.error.issues[0].message).toBe(
                "Offer end date must be after start date"
            );
        });
    });

    describe("updateOfferSchema", () => {
        it("should accept partial updates and reject empty or invalid updates", () => {
            expect(updateOfferSchema.safeParse({ title: "Updated" }).success).toBe(true);
            expect(updateOfferSchema.safeParse({ isActive: false }).success).toBe(true);
            expect(updateOfferSchema.safeParse({}).success).toBe(false);
            expect(
                updateOfferSchema.safeParse({
                    discountType: "percentage",
                    discountValue: 120,
                }).success
            ).toBe(false);
            expect(
                updateOfferSchema.safeParse({
                    startsAt: "2026-05-05T10:00:00.000Z",
                    endsAt: "2026-05-04T10:00:00.000Z",
                }).success
            ).toBe(false);
            expect(
                updateOfferSchema.safeParse({ targetType: "item" }).success
            ).toBe(false);
        });
    });

    describe("offerStatusSchema", () => {
        it("should require boolean isActive and reject unknown keys", () => {
            expect(offerStatusSchema.safeParse({ isActive: true }).success).toBe(true);
            expect(offerStatusSchema.safeParse({ isActive: "true" }).success).toBe(false);
            expect(offerStatusSchema.safeParse({ isActive: true, extra: 1 }).success).toBe(false);
        });
    });

    describe("managedOfferListQuerySchema", () => {
        it("should parse targetType and boolean string isActive", () => {
            expect(managedOfferListQuerySchema.safeParse({}).data).toEqual({});
            expect(
                managedOfferListQuerySchema.safeParse({
                    targetType: "category",
                    isActive: "true",
                }).data
            ).toEqual({
                targetType: "category",
                isActive: true,
            });
            expect(
                managedOfferListQuerySchema.safeParse({ isActive: "false" }).data
            ).toEqual({
                isActive: false,
            });
            expect(
                managedOfferListQuerySchema.safeParse({ targetType: "invalid" }).success
            ).toBe(false);
            expect(
                managedOfferListQuerySchema.safeParse({ isActive: "yes" }).success
            ).toBe(false);
        });
    });
});
