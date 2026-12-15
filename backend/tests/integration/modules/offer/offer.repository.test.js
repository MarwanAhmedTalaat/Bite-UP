const Offer = require("../../../../src/modules/offer/offer.model");
const repository = require("../../../../src/modules/offer/offer.repository");

jest.mock("../../../../src/modules/offer/offer.model", () => ({
    create: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    findOneAndUpdate: jest.fn(),
    findOneAndDelete: jest.fn(),
    countDocuments: jest.fn(),
}));

const createQuery = (resolvedValue = []) => {
    const query = {};
    for (const method of ["sort", "session"]) {
        query[method] = jest.fn().mockReturnThis();
    }
    query.lean = jest.fn().mockResolvedValue(resolvedValue);
    return query;
};

describe("Offer Repository", () => {
    const restaurantId = "64b000000000000000000001";
    const offerId = "64b000000000000000000002";
    const itemId = "64b000000000000000000003";
    const categoryId = "64b000000000000000000004";
    const session = {};

    afterEach(() => jest.clearAllMocks());

    it("should create offers with and without a transaction session", async () => {
        Offer.create.mockResolvedValue([{ _id: offerId }]);

        const withSession = await repository.createOffer({ restaurantId, title: "Deal" }, session);
        const withoutSession = await repository.createOffer({ restaurantId, title: "Deal 2" });

        expect(withSession).toEqual({ _id: offerId });
        expect(withoutSession).toEqual({ _id: offerId });
        expect(Offer.create).toHaveBeenNthCalledWith(
            1,
            [{ restaurantId, title: "Deal" }],
            { session }
        );
        expect(Offer.create).toHaveBeenNthCalledWith(
            2,
            [{ restaurantId, title: "Deal 2" }],
            {}
        );
    });

    it("should fetch an offer scoped to the restaurant", async () => {
        const query = createQuery({ _id: offerId });
        Offer.findOne.mockReturnValue(query);

        await repository.getOfferForRestaurant(restaurantId, offerId);

        expect(Offer.findOne).toHaveBeenCalledWith({ _id: offerId, restaurantId });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should list offers sorted by priority descending then newest first", async () => {
        const query = createQuery([]);
        Offer.find.mockReturnValue(query);

        await repository.listOffers({ restaurantId, targetType: "item" });

        expect(Offer.find).toHaveBeenCalledWith({ restaurantId, targetType: "item" });
        expect(query.sort).toHaveBeenCalledWith({ priority: -1, createdAt: -1 });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should list currently active and time-valid offers for a restaurant", async () => {
        const now = new Date("2026-05-01T12:00:00.000Z");
        const query = createQuery([]);
        Offer.find.mockReturnValue(query);

        await repository.listActiveOffers(restaurantId, now);
        await repository.listActiveOffers(restaurantId);

        expect(Offer.find).toHaveBeenNthCalledWith(1, {
            restaurantId,
            isActive: true,
            $and: [
                { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
                { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
            ],
        });
        expect(Offer.find).toHaveBeenCalledTimes(2);
        expect(query.sort).toHaveBeenCalledWith({ priority: -1, createdAt: -1 });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should list active offers matching item, category, or restaurant targets", async () => {
        const now = new Date("2026-05-01T12:00:00.000Z");
        const query = createQuery([]);
        Offer.find.mockReturnValue(query);

        await repository.listActiveOffersForTargets(
            restaurantId,
            { itemId, categoryId },
            now
        );
        await repository.listActiveOffersForTargets(restaurantId, { itemId, categoryId });

        expect(Offer.find).toHaveBeenNthCalledWith(1, {
            restaurantId,
            isActive: true,
            $or: [
                { targetType: "item", itemId },
                { targetType: "category", categoryId },
                { targetType: "restaurant" },
            ],
            $and: [
                { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
                { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
            ],
        });
        expect(Offer.find).toHaveBeenCalledTimes(2);
        expect(query.sort).toHaveBeenCalledWith({ priority: -1, createdAt: -1 });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should update offers with validators and optional session", async () => {
        const withSession = createQuery({ _id: offerId });
        const withoutSession = createQuery({ _id: offerId });
        Offer.findOneAndUpdate
            .mockReturnValueOnce(withSession)
            .mockReturnValueOnce(withoutSession);

        await repository.updateOffer(
            { _id: offerId, restaurantId },
            { $set: { title: "Updated" } },
            session
        );
        await repository.updateOffer(
            { _id: offerId, restaurantId },
            { $set: { isActive: false } }
        );

        expect(Offer.findOneAndUpdate).toHaveBeenNthCalledWith(
            1,
            { _id: offerId, restaurantId },
            { $set: { title: "Updated" } },
            { returnDocument: "after", runValidators: true, session }
        );
        expect(Offer.findOneAndUpdate).toHaveBeenNthCalledWith(
            2,
            { _id: offerId, restaurantId },
            { $set: { isActive: false } },
            { returnDocument: "after", runValidators: true }
        );
    });

    it("should delete offers matching the scoped filter", async () => {
        const query = createQuery({ _id: offerId });
        Offer.findOneAndDelete.mockReturnValue(query);

        await repository.deleteOffer({ _id: offerId, restaurantId });

        expect(Offer.findOneAndDelete).toHaveBeenCalledWith({ _id: offerId, restaurantId });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should count offers for one filter", async () => {
        Offer.countDocuments.mockResolvedValue(2);

        await expect(
            repository.countOffers({ restaurantId, isActive: true })
        ).resolves.toBe(2);

        expect(Offer.countDocuments).toHaveBeenCalledWith({
            restaurantId,
            isActive: true,
        });
    });
});
