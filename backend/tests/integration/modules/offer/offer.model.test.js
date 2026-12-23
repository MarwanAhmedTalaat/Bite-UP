const mongoose = require("mongoose");

const Offer = require("../../../../src/modules/offer/offer.model");

describe("Offer model", () => {
    const restaurantId = new mongoose.Types.ObjectId();
    const itemId = new mongoose.Types.ObjectId();
    const categoryId = new mongoose.Types.ObjectId();

    const baseOffer = (overrides = {}) => ({
        restaurantId,
        title: "Weekend Special",
        targetType: "restaurant",
        discountType: "percentage",
        discountValue: 15,
        ...overrides,
    });

    it("should default priority to 0, isActive to true, and optional fields to null", async () => {
        const offer = new Offer(baseOffer());

        await expect(offer.validate()).resolves.toBeUndefined();
        expect(offer.priority).toBe(0);
        expect(offer.isActive).toBe(true);
        expect(offer.description).toBeNull();
        expect(offer.itemId).toBeNull();
        expect(offer.categoryId).toBeNull();
        expect(offer.startsAt).toBeNull();
        expect(offer.endsAt).toBeNull();
    });

    it("should reject missing required fields and out-of-range values", async () => {
        await expect(new Offer({}).validate()).rejects.toThrow();

        for (const payload of [
            baseOffer({ title: "A" }),
            baseOffer({ title: "A".repeat(101) }),
            baseOffer({ targetType: "bundle" }),
            baseOffer({ discountType: "bogo" }),
            baseOffer({ discountValue: 0 }),
            baseOffer({ discountValue: -5 }),
            baseOffer({ discountType: "percentage", discountValue: 100.01 }),
            baseOffer({ priority: -1 }),
            baseOffer({ priority: 1001 }),
        ]) {
            await expect(new Offer(payload).validate()).rejects.toThrow();
        }
    });

    it("should enforce target reference invariants for item, category, and restaurant offers", async () => {
        await expect(
            new Offer(baseOffer({ targetType: "item", itemId })).validate()
        ).resolves.toBeUndefined();

        await expect(
            new Offer(baseOffer({ targetType: "category", categoryId })).validate()
        ).resolves.toBeUndefined();

        for (const invalid of [
            baseOffer({ targetType: "item" }),
            baseOffer({ targetType: "item", itemId, categoryId }),
            baseOffer({ targetType: "category" }),
            baseOffer({ targetType: "category", categoryId, itemId }),
            baseOffer({ targetType: "restaurant", itemId }),
            baseOffer({ targetType: "restaurant", categoryId }),
        ]) {
            await expect(new Offer(invalid).validate()).rejects.toThrow();
        }
    });

    it("should reject offers where endsAt is not after startsAt", async () => {
        const startsAt = new Date("2026-05-01T10:00:00.000Z");

        await expect(
            new Offer(baseOffer({ startsAt, endsAt: startsAt })).validate()
        ).rejects.toThrow();

        await expect(
            new Offer(
                baseOffer({
                    startsAt,
                    endsAt: new Date("2026-05-01T09:59:59.000Z"),
                })
            ).validate()
        ).rejects.toThrow();

        await expect(
            new Offer(
                baseOffer({
                    startsAt,
                    endsAt: new Date("2026-05-01T11:00:00.000Z"),
                })
            ).validate()
        ).resolves.toBeUndefined();
    });

    it("should define ESR-aligned compound indexes for active lookups and management listing", () => {
        const indexes = Offer.schema.indexes().map(([fields, options]) => ({
            fields,
            name: options.name,
        }));

        expect(indexes).toContainEqual({
            fields: { restaurantId: 1, isActive: 1, targetType: 1, startsAt: 1, endsAt: 1 },
            name: "offer_active_lookup",
        });
        expect(indexes).toContainEqual({
            fields: { restaurantId: 1, createdAt: -1 },
            name: "offer_management_listing",
        });
    });

    it("should skip document-only cross-field validators on query updates without document context", async () => {
        const query = Offer.findOneAndUpdate(
            { _id: new mongoose.Types.ObjectId(), restaurantId },
            {
                $set: {
                    itemId,
                    categoryId,
                    discountValue: 15,
                    endsAt: new Date("2026-05-02T10:00:00.000Z"),
                },
            },
            { runValidators: true }
        );

        await expect(
            query.validate(query._castUpdate(query.getUpdate()), {}, false)
        ).resolves.toBeUndefined();
    });
});
