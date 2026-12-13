const mongoose = require("mongoose");

const service = require("../../../../src/modules/offer/offer.service");
const offerRepo = require("../../../../src/modules/offer/offer.repository");
const itemRepo = require("../../../../src/modules/menu/menuItem.repository");
const categoryRepo = require("../../../../src/modules/menu/menuCategory.repository");
const restaurantService = require("../../../../src/modules/restaurant/restaurant.service");
const AppError = require("../../../../src/core/utils/AppError");

jest.mock("../../../../src/modules/offer/offer.repository", () => ({
    createOffer: jest.fn(),
    getOfferForRestaurant: jest.fn(),
    listOffers: jest.fn(),
    listActiveOffers: jest.fn(),
    listActiveOffersForTargets: jest.fn(),
    updateOffer: jest.fn(),
    deleteOffer: jest.fn(),
}));
jest.mock("../../../../src/modules/menu/menuItem.repository", () => ({
    getItemForRestaurant: jest.fn(),
}));
jest.mock("../../../../src/modules/menu/menuCategory.repository", () => ({
    getCategoryForRestaurant: jest.fn(),
}));
jest.mock("../../../../src/modules/restaurant/restaurant.service", () => ({
    getPublicRestaurant: jest.fn(),
}));

describe("Offer Service", () => {
    const restaurantId = new mongoose.Types.ObjectId();
    const offerId = new mongoose.Types.ObjectId();
    const itemId = new mongoose.Types.ObjectId();
    const categoryId = new mongoose.Types.ObjectId();

    const restaurant = { _id: restaurantId, ownerId: new mongoose.Types.ObjectId() };

    const makeOffer = (overrides = {}) => ({
        _id: offerId,
        restaurantId,
        title: "Weekend Special",
        description: null,
        targetType: "restaurant",
        itemId: null,
        categoryId: null,
        discountType: "percentage",
        discountValue: 10,
        startsAt: null,
        endsAt: null,
        priority: 0,
        isActive: true,
        createdAt: new Date("2026-05-01T10:00:00.000Z"),
        updatedAt: new Date("2026-05-01T10:00:00.000Z"),
        ...overrides,
    });

    beforeEach(() => {
        jest.clearAllMocks();
        restaurantService.getPublicRestaurant.mockResolvedValue({
            _id: restaurantId,
            name: "Nubaria Grill",
        });
        itemRepo.getItemForRestaurant.mockResolvedValue({ _id: itemId, restaurantId });
        categoryRepo.getCategoryForRestaurant.mockResolvedValue({
            _id: categoryId,
            restaurantId,
        });
        offerRepo.createOffer.mockImplementation(async data => ({
            _id: offerId,
            isActive: true,
            createdAt: new Date("2026-05-01T10:00:00.000Z"),
            updatedAt: new Date("2026-05-01T10:00:00.000Z"),
            ...data,
        }));
        offerRepo.updateOffer.mockResolvedValue(makeOffer());
        offerRepo.deleteOffer.mockResolvedValue(makeOffer());
    });

    describe("createOffer", () => {
        it("should create a restaurant-wide offer without menu target lookups", async () => {
            const created = await service.createOffer(restaurant, {
                targetType: "restaurant",
                title: "Eid Discount",
                discountType: "percentage",
                discountValue: 15,
                priority: 2,
            });

            expect(itemRepo.getItemForRestaurant).not.toHaveBeenCalled();
            expect(categoryRepo.getCategoryForRestaurant).not.toHaveBeenCalled();
            expect(offerRepo.createOffer).toHaveBeenCalledWith(
                expect.objectContaining({
                    restaurantId,
                    targetType: "restaurant",
                    itemId: null,
                    categoryId: null,
                    title: "Eid Discount",
                    discountType: "percentage",
                    discountValue: 15,
                    priority: 2,
                })
            );
            expect(created.title).toBe("Eid Discount");
        });

        it("should validate item ownership when targetType is item", async () => {
            await service.createOffer(restaurant, {
                targetType: "item",
                itemId: itemId.toString(),
                title: "Burger Promo",
                discountType: "fixed",
                discountValue: 10,
                priority: 0,
            });

            expect(itemRepo.getItemForRestaurant).toHaveBeenCalledWith(
                restaurantId,
                itemId.toString()
            );

            await expect(
                service.createOffer(restaurant, {
                    targetType: "item",
                    itemId: "bad-id",
                    title: "Burger Promo",
                    discountType: "fixed",
                    discountValue: 10,
                })
            ).rejects.toMatchObject({ status: 400, message: "Invalid menu item id" });

            itemRepo.getItemForRestaurant.mockResolvedValueOnce(null);
            await expect(
                service.createOffer(restaurant, {
                    targetType: "item",
                    itemId: itemId.toString(),
                    title: "Burger Promo",
                    discountType: "fixed",
                    discountValue: 10,
                })
            ).rejects.toMatchObject({ status: 404, message: "Menu item not found" });
        });

        it("should validate category ownership when targetType is category", async () => {
            await service.createOffer(restaurant, {
                targetType: "category",
                categoryId: categoryId.toString(),
                title: "Grills Deal",
                discountType: "fixed",
                discountValue: 10,
                priority: 0,
            });

            expect(categoryRepo.getCategoryForRestaurant).toHaveBeenCalledWith(
                restaurantId,
                categoryId.toString()
            );

            await expect(
                service.createOffer(restaurant, {
                    targetType: "category",
                    categoryId: "bad-id",
                    title: "Grills Deal",
                    discountType: "fixed",
                    discountValue: 10,
                })
            ).rejects.toMatchObject({ status: 400, message: "Invalid category id" });

            categoryRepo.getCategoryForRestaurant.mockResolvedValueOnce(null);
            await expect(
                service.createOffer(restaurant, {
                    targetType: "category",
                    categoryId: categoryId.toString(),
                    title: "Grills Deal",
                    discountType: "fixed",
                    discountValue: 10,
                })
            ).rejects.toMatchObject({ status: 404, message: "Category not found" });
        });

        it("should reject percentage discounts above 100 and invalid date windows", async () => {
            await expect(
                service.createOffer(restaurant, {
                    targetType: "restaurant",
                    title: "Invalid Pct",
                    discountType: "percentage",
                    discountValue: 120,
                })
            ).rejects.toMatchObject({ status: 400 });

            const startsAt = new Date("2026-05-05T10:00:00.000Z");
            await expect(
                service.createOffer(restaurant, {
                    targetType: "restaurant",
                    title: "Invalid Window",
                    discountType: "fixed",
                    discountValue: 10,
                    startsAt,
                    endsAt: startsAt,
                })
            ).rejects.toMatchObject({ status: 400 });
        });
    });

    describe("listOffersForManagement", () => {
        it("should filter managed offers and reject invalid filters", async () => {
            offerRepo.listOffers.mockResolvedValue([makeOffer()]);

            const result = await service.listOffersForManagement(restaurant, {
                targetType: "restaurant",
                isActive: "true",
            });

            expect(offerRepo.listOffers).toHaveBeenCalledWith({
                restaurantId,
                targetType: "restaurant",
                isActive: true,
            });
            expect(result).toHaveLength(1);

            await service.listOffersForManagement(restaurant, {});
            expect(offerRepo.listOffers).toHaveBeenLastCalledWith({ restaurantId });

            await expect(
                service.listOffersForManagement(restaurant, { targetType: "invalid" })
            ).rejects.toMatchObject({ status: 400, message: "Invalid offer filters" });
        });
    });

    describe("listPublicOffers", () => {
        it("should gate on public restaurant status and return public offer views", async () => {
            restaurantService.getPublicRestaurant.mockRejectedValueOnce(
                new AppError(404, "Restaurant not found")
            );

            await expect(
                service.listPublicOffers(restaurantId.toString())
            ).rejects.toMatchObject({ status: 404 });
            expect(offerRepo.listActiveOffers).not.toHaveBeenCalled();

            offerRepo.listActiveOffers.mockResolvedValueOnce([
                makeOffer({ targetType: "item", itemId }),
            ]);
            const [offer] = await service.listPublicOffers(restaurantId.toString());

            expect(offer).toEqual({
                _id: offerId,
                title: "Weekend Special",
                description: null,
                targetType: "item",
                itemId,
                categoryId: null,
                discountType: "percentage",
                discountValue: 10,
                startsAt: null,
                endsAt: null,
                priority: 0,
            });
        });
    });

    describe("updateOffer", () => {
        it("should reject invalid ids, empty updates, missing offers, and merged invariant violations", async () => {
            await expect(
                service.updateOffer(restaurant, "bad-id", { title: "New" })
            ).rejects.toMatchObject({ status: 400, message: "Invalid offer id" });

            await expect(
                service.updateOffer(restaurant, offerId.toString(), { targetType: "item" })
            ).rejects.toMatchObject({ status: 400, message: "No valid fields provided for update" });

            offerRepo.getOfferForRestaurant.mockResolvedValueOnce(null);
            await expect(
                service.updateOffer(restaurant, offerId.toString(), { title: "New" })
            ).rejects.toMatchObject({ status: 404, message: "Offer not found" });

            offerRepo.getOfferForRestaurant.mockResolvedValueOnce(
                makeOffer({ discountType: "percentage", discountValue: 10 })
            );
            await expect(
                service.updateOffer(restaurant, offerId.toString(), { discountValue: 150 })
            ).rejects.toMatchObject({ status: 400 });

            offerRepo.getOfferForRestaurant.mockResolvedValueOnce(
                makeOffer({
                    startsAt: new Date("2026-05-10T10:00:00.000Z"),
                    endsAt: new Date("2026-05-12T10:00:00.000Z"),
                })
            );
            await expect(
                service.updateOffer(restaurant, offerId.toString(), {
                    endsAt: new Date("2026-05-09T10:00:00.000Z"),
                })
            ).rejects.toMatchObject({ status: 400 });
        });

        it("should update valid offer fields scoped to the restaurant", async () => {
            offerRepo.getOfferForRestaurant.mockResolvedValueOnce(makeOffer());
            offerRepo.updateOffer.mockResolvedValueOnce(makeOffer({ title: "Updated Title" }));

            const updated = await service.updateOffer(restaurant, offerId.toString(), {
                title: "Updated Title",
                targetType: "item",
            });

            expect(offerRepo.updateOffer).toHaveBeenCalledWith(
                { _id: offerId.toString(), restaurantId },
                { $set: { title: "Updated Title" } }
            );
            expect(updated.title).toBe("Updated Title");

            offerRepo.getOfferForRestaurant.mockResolvedValueOnce(makeOffer());
            offerRepo.updateOffer.mockResolvedValueOnce(null);
            await expect(
                service.updateOffer(restaurant, offerId.toString(), { title: "Updated Title" })
            ).rejects.toMatchObject({ status: 404, message: "Offer not found" });
        });
    });

    describe("setOfferStatus and deleteOffer", () => {
        it("should toggle offer status and delete offers scoped to the restaurant", async () => {
            offerRepo.updateOffer.mockResolvedValueOnce(makeOffer({ isActive: false }));
            const toggled = await service.setOfferStatus(restaurant, offerId.toString(), false);
            expect(toggled.isActive).toBe(false);

            offerRepo.updateOffer.mockResolvedValueOnce(null);
            await expect(
                service.setOfferStatus(restaurant, offerId.toString(), false)
            ).rejects.toMatchObject({ status: 404 });

            await service.deleteOffer(restaurant, offerId.toString());
            expect(offerRepo.deleteOffer).toHaveBeenCalledWith({
                _id: offerId.toString(),
                restaurantId,
            });

            offerRepo.deleteOffer.mockResolvedValueOnce(null);
            await expect(
                service.deleteOffer(restaurant, offerId.toString())
            ).rejects.toMatchObject({ status: 404 });
        });
    });

    describe("resolveBestOfferForItem and precedence", () => {
        const now = new Date("2026-05-01T12:00:00.000Z");

        it("should return zero discount when no active offers apply", async () => {
            offerRepo.listActiveOffersForTargets.mockResolvedValue([]);

            const result = await service.resolveBestOfferForItem({
                restaurantId,
                itemId,
                categoryId,
                price: 49.99,
            });

            expect(result).toEqual({
                originalPrice: 49.99,
                discountAmount: 0,
                finalPrice: 49.99,
                offer: null,
            });
        });

        it("should enforce specificity precedence: item > category > restaurant", () => {
            const restaurantOffer = makeOffer({
                _id: new mongoose.Types.ObjectId(),
                targetType: "restaurant",
                discountType: "fixed",
                discountValue: 50,
                priority: 100,
            });
            const categoryOffer = makeOffer({
                _id: new mongoose.Types.ObjectId(),
                targetType: "category",
                categoryId,
                discountType: "fixed",
                discountValue: 30,
                priority: 50,
            });
            const itemOffer = makeOffer({
                _id: new mongoose.Types.ObjectId(),
                targetType: "item",
                itemId,
                discountType: "fixed",
                discountValue: 5,
                priority: 0,
            });

            const itemWins = service.selectBestOffer(
                [restaurantOffer, categoryOffer, itemOffer],
                { itemId, categoryId, price: 100, now }
            );
            expect(itemWins.offer._id).toEqual(itemOffer._id);
            expect(itemWins.discountAmount).toBe(5);
            expect(itemWins.finalPrice).toBe(95);

            const categoryWins = service.selectBestOffer(
                [restaurantOffer, categoryOffer],
                { itemId, categoryId, price: 100, now }
            );
            expect(categoryWins.offer._id).toEqual(categoryOffer._id);
            expect(categoryWins.discountAmount).toBe(30);
        });

        it("should break ties within specificity by priority, then monetary discount, then createdAt desc", () => {
            const lowPriority = makeOffer({
                _id: new mongoose.Types.ObjectId(),
                targetType: "category",
                categoryId,
                discountType: "fixed",
                discountValue: 40,
                priority: 1,
                createdAt: new Date("2026-05-01T11:00:00.000Z"),
            });
            const highPriority = makeOffer({
                _id: new mongoose.Types.ObjectId(),
                targetType: "category",
                categoryId,
                discountType: "fixed",
                discountValue: 10,
                priority: 5,
                createdAt: new Date("2026-05-01T09:00:00.000Z"),
            });

            expect(
                service.selectBestOffer([lowPriority, highPriority], {
                    itemId,
                    categoryId,
                    price: 100,
                    now,
                }).offer._id
            ).toEqual(highPriority._id);

            const pctOffer = makeOffer({
                _id: new mongoose.Types.ObjectId(),
                targetType: "restaurant",
                discountType: "percentage",
                discountValue: 10,
                priority: 2,
                createdAt: new Date("2026-05-01T11:00:00.000Z"),
            });
            const fixedOffer = makeOffer({
                _id: new mongoose.Types.ObjectId(),
                targetType: "restaurant",
                discountType: "fixed",
                discountValue: 20,
                priority: 2,
                createdAt: new Date("2026-05-01T09:00:00.000Z"),
            });

            expect(
                service.selectBestOffer([pctOffer, fixedOffer], {
                    itemId,
                    categoryId,
                    price: 100,
                    now,
                }).offer._id
            ).toEqual(fixedOffer._id);

            expect(
                service.selectBestOffer([pctOffer, fixedOffer], {
                    itemId,
                    categoryId,
                    price: 300,
                    now,
                }).offer._id
            ).toEqual(pctOffer._id);

            const olderTie = makeOffer({
                _id: new mongoose.Types.ObjectId(),
                targetType: "restaurant",
                discountType: "fixed",
                discountValue: 15,
                priority: 3,
                createdAt: new Date("2026-05-01T08:00:00.000Z"),
            });
            const newerTie = makeOffer({
                _id: new mongoose.Types.ObjectId(),
                targetType: "restaurant",
                discountType: "fixed",
                discountValue: 15,
                priority: 3,
                createdAt: new Date("2026-05-01T10:00:00.000Z"),
            });

            expect(
                service.selectBestOffer([olderTie, newerTie], {
                    itemId,
                    categoryId,
                    price: 100,
                    now,
                }).offer._id
            ).toEqual(newerTie._id);
        });

        it("should use cent-accurate arithmetic, clamp finalPrice at zero, and ignore inactive or expired offers", () => {
            const pctOffer = makeOffer({
                _id: new mongoose.Types.ObjectId(),
                targetType: "restaurant",
                discountType: "percentage",
                discountValue: 15,
            });
            const pctResult = service.selectBestOffer([pctOffer], {
                itemId,
                categoryId,
                price: 19.99,
                now,
            });
            expect(pctResult.originalPrice).toBe(19.99);
            expect(pctResult.discountAmount).toBe(3);
            expect(pctResult.finalPrice).toBe(16.99);

            const bigFixed = makeOffer({
                _id: new mongoose.Types.ObjectId(),
                targetType: "restaurant",
                discountType: "fixed",
                discountValue: 50,
            });
            const clampedResult = service.selectBestOffer([bigFixed], {
                itemId,
                categoryId,
                price: 25,
                now,
            });
            expect(clampedResult.discountAmount).toBe(25);
            expect(clampedResult.finalPrice).toBe(0);

            const inactive = makeOffer({ isActive: false });
            const future = makeOffer({ startsAt: new Date("2026-05-02T00:00:00.000Z") });
            const expired = makeOffer({ endsAt: now });
            const otherItem = makeOffer({
                targetType: "item",
                itemId: new mongoose.Types.ObjectId(),
            });
            const otherCategory = makeOffer({
                targetType: "category",
                categoryId: new mongoose.Types.ObjectId(),
            });
            expect(
                service.selectBestOffer(
                    [inactive, future, expired, otherItem, otherCategory],
                    {
                        itemId,
                        categoryId,
                        price: 50,
                        now,
                    }
                ).offer
            ).toBeNull();

            const noCreatedA = makeOffer({
                _id: new mongoose.Types.ObjectId(),
                createdAt: undefined,
            });
            const noCreatedB = makeOffer({
                _id: new mongoose.Types.ObjectId(),
                createdAt: undefined,
            });
            expect(
                service.selectBestOffer([noCreatedA, noCreatedB], {
                    itemId,
                    categoryId,
                    price: 50,
                }).offer
            ).not.toBeNull();
        });
    });
});
