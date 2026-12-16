const mongoose = require("mongoose");

const service = require("../../../../src/modules/restaurant/restaurant.service");
const restaurantRepo = require("../../../../src/modules/restaurant/restaurant.repository");
const publicStorage = require("../../../../src/core/storage/publicStorage");

jest.mock("../../../../src/modules/restaurant/restaurant.repository", () => ({
    getRestaurantById: jest.fn(),
    getPublicRestaurantById: jest.fn(),
    listPublicRestaurants: jest.fn(),
    countPublicRestaurants: jest.fn(),
    getRestaurantsByOwner: jest.fn(),
    updateRestaurant: jest.fn(),
}));
jest.mock("../../../../src/core/storage/publicStorage", () => ({
    buildPublicImageKey: jest.requireActual(
        "../../../../src/core/storage/publicStorage"
    ).buildPublicImageKey,
    createImageUploadUrl: jest.fn(),
    removePublicImages: jest.fn(),
}));

describe("Restaurant Service", () => {
    const restaurantId = new mongoose.Types.ObjectId();
    const ownerId = new mongoose.Types.ObjectId();
    const adminId = new mongoose.Types.ObjectId();
    const address = {
        city: "New Nubaria City",
        district: "Central",
        street: "Market Road",
    };

    const makeRestaurant = (overrides = {}) => ({
        _id: restaurantId,
        applicationId: new mongoose.Types.ObjectId(),
        ownerId,
        name: "Nubaria Grill",
        description: "Local grilled food",
        contactPhone: "+201012345678",
        address,
        adminStatus: "active",
        isOpen: false,
        isPublic: true,
        suspendedAt: null,
        suspendedBy: null,
        suspensionReason: null,
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        updatedAt: new Date("2026-01-01T00:00:00.000Z"),
        ...overrides,
    });

    beforeEach(() => {
        jest.clearAllMocks();
        restaurantRepo.listPublicRestaurants.mockResolvedValue([]);
        restaurantRepo.countPublicRestaurants.mockResolvedValue(0);
        restaurantRepo.getRestaurantsByOwner.mockResolvedValue([]);
        restaurantRepo.updateRestaurant.mockResolvedValue(makeRestaurant());
    });

    describe("listPublicRestaurants", () => {
        it("should request the first page of active public restaurants", async () => {
            restaurantRepo.listPublicRestaurants.mockResolvedValue([
                makeRestaurant({ isOpen: true }),
            ]);
            restaurantRepo.countPublicRestaurants.mockResolvedValue(21);

            const result = await service.listPublicRestaurants({});

            expect(restaurantRepo.listPublicRestaurants).toHaveBeenCalledWith({
                isOpen: undefined,
                skip: 0,
                limit: 20,
            });
            expect(restaurantRepo.countPublicRestaurants).toHaveBeenCalledWith({
                isOpen: undefined,
            });
            expect(result.restaurants).toHaveLength(1);
            expect(result.pagination).toEqual({ page: 1, limit: 20, total: 21 });
        });

        it("should honour the open-only filter and later pages", async () => {
            await service.listPublicRestaurants({ isOpen: "true", page: "3", limit: "5" });

            expect(restaurantRepo.listPublicRestaurants).toHaveBeenCalledWith({
                isOpen: true,
                skip: 10,
                limit: 5,
            });
            expect(restaurantRepo.countPublicRestaurants).toHaveBeenCalledWith({ isOpen: true });
        });

        it("should keep a false open filter instead of dropping it", async () => {
            await service.listPublicRestaurants({ isOpen: "false" });

            const { isOpen } = restaurantRepo.listPublicRestaurants.mock.calls[0][0];

            expect(isOpen).toBe(false);
            expect(restaurantRepo.countPublicRestaurants).toHaveBeenCalledWith({ isOpen: false });
        });

        it("should reject filters outside the public contract", async () => {
            for (const query of [
                { isPublic: "false" },
                { adminStatus: "suspended" },
                { isOpen: "yes" },
                { page: "0" },
                { limit: "101" },
            ]) {
                await expect(service.listPublicRestaurants(query)).rejects.toMatchObject({
                    status: 400,
                });
            }

            expect(restaurantRepo.listPublicRestaurants).not.toHaveBeenCalled();
        });

        it("should expose only public profile fields", async () => {
            restaurantRepo.listPublicRestaurants.mockResolvedValue([
                makeRestaurant({ ownerId, suspendedBy: adminId }),
            ]);

            const { restaurants } = await service.listPublicRestaurants({});

            expect(restaurants[0]).toMatchObject({ name: "Nubaria Grill", isOpen: false });
            expect(Object.keys(restaurants[0]).sort()).toEqual([
                "_id",
                "address",
                "contactPhone",
                "coverImageUrl",
                "description",
                "isOpen",
                "logoUrl",
                "name",
            ]);
        });
    });

    describe("getPublicRestaurant", () => {
        it("should return the public profile of an active public restaurant", async () => {
            restaurantRepo.getPublicRestaurantById.mockResolvedValue(makeRestaurant({ isOpen: true }));

            const restaurant = await service.getPublicRestaurant(restaurantId.toString());

            expect(restaurantRepo.getPublicRestaurantById).toHaveBeenCalledWith(
                restaurantId.toString()
            );
            expect(restaurant).toEqual({
                _id: restaurantId,
                name: "Nubaria Grill",
                description: "Local grilled food",
                contactPhone: "+201012345678",
                address,
                logoUrl: null,
                coverImageUrl: null,
                isOpen: true,
            });
        });

        it("should hide suspended and unactivated restaurants", async () => {
            restaurantRepo.getPublicRestaurantById.mockResolvedValue(null);

            await expect(
                service.getPublicRestaurant(restaurantId.toString())
            ).rejects.toMatchObject({
                status: 404,
                message: "Restaurant not found",
            });
        });

        it("should reject malformed restaurant ids", async () => {
            await expect(service.getPublicRestaurant("not-an-id")).rejects.toMatchObject({
                status: 400,
                message: "Invalid restaurant id",
            });

            expect(restaurantRepo.getPublicRestaurantById).not.toHaveBeenCalled();
        });
    });

    describe("getMyRestaurants", () => {
        it("should list every restaurant owned by the caller", async () => {
            restaurantRepo.getRestaurantsByOwner.mockResolvedValue([makeRestaurant()]);

            const restaurants = await service.getMyRestaurants(ownerId);

            expect(restaurantRepo.getRestaurantsByOwner).toHaveBeenCalledWith(ownerId);
            expect(restaurants).toHaveLength(1);
        });

        it("should return owned restaurants without internal ownership or admin references", async () => {
            restaurantRepo.getRestaurantsByOwner.mockResolvedValue([
                makeRestaurant({
                    adminStatus: "suspended",
                    isOpen: false,
                    suspendedAt: new Date("2026-01-02T00:00:00.000Z"),
                    suspendedBy: adminId,
                    suspensionReason: "Hygiene violation",
                }),
            ]);

            const [restaurant] = await service.getMyRestaurants(ownerId);

            expect(restaurant).toMatchObject({
                adminStatus: "suspended",
                isOpen: false,
                suspensionReason: "Hygiene violation",
            });
            expect(restaurant).not.toHaveProperty("suspendedBy");
            expect(restaurant).not.toHaveProperty("ownerId");
            expect(restaurant).not.toHaveProperty("applicationId");
        });
    });

    describe("updateMyRestaurant", () => {
        it("should let the owner update core profile fields only", async () => {
            const nextAddress = { ...address, building: "12" };
            restaurantRepo.updateRestaurant.mockResolvedValue(
                makeRestaurant({ name: "Nubaria Grill & More", address: nextAddress })
            );

            const restaurant = await service.updateMyRestaurant(
                restaurantId.toString(),
                ownerId,
                {
                    name: "Nubaria Grill & More",
                    description: "Local grilled food and grills",
                    contactPhone: "01012345678",
                    address: nextAddress,
                }
            );

            expect(restaurantRepo.updateRestaurant).toHaveBeenCalledWith(
                { _id: restaurantId.toString(), ownerId },
                {
                    $set: {
                        name: "Nubaria Grill & More",
                        description: "Local grilled food and grills",
                        contactPhone: "01012345678",
                        address: nextAddress,
                    },
                }
            );
            expect(restaurant.name).toBe("Nubaria Grill & More");
        });

        it("should strip protected fields even when they bypass validation", async () => {
            await service.updateMyRestaurant(restaurantId, ownerId, {
                name: "Nubaria Grill & More",
                applicationId: new mongoose.Types.ObjectId(),
                ownerId: adminId,
                adminStatus: "active",
                isPublic: true,
                isOpen: true,
                suspendedAt: null,
                suspendedBy: null,
                suspensionReason: null,
            });

            const [filter, update] = restaurantRepo.updateRestaurant.mock.calls[0];

            expect(filter).toEqual({ _id: restaurantId, ownerId });
            expect(update).toEqual({ $set: { name: "Nubaria Grill & More" } });
        });

        it("should reject an update without any profile field", async () => {
            await expect(
                service.updateMyRestaurant(restaurantId, ownerId, { adminStatus: "active" })
            ).rejects.toMatchObject({
                status: 400,
                message: "No valid fields provided for update",
            });

            expect(restaurantRepo.updateRestaurant).not.toHaveBeenCalled();
        });

        it("should report a missing restaurant when the caller does not own it", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(null);

            await expect(
                service.updateMyRestaurant(restaurantId, ownerId, { name: "Nubaria Grill & More" })
            ).rejects.toMatchObject({
                status: 404,
                message: "Restaurant not found",
            });
        });

        it("should update branding image URLs and expose them in owner views", async () => {
            const logoUrl = "https://media.example.test/restaurants/r-1/logo.png";
            const coverImageUrl = "https://media.example.test/restaurants/r-1/cover.webp";
            restaurantRepo.updateRestaurant.mockResolvedValue(
                makeRestaurant({ logoUrl, coverImageUrl })
            );

            const restaurant = await service.updateMyRestaurant(
                restaurantId,
                ownerId,
                { logoUrl, coverImageUrl }
            );

            expect(restaurantRepo.updateRestaurant).toHaveBeenCalledWith(
                { _id: restaurantId, ownerId },
                { $set: { logoUrl, coverImageUrl } }
            );
            expect(restaurant.logoUrl).toBe(logoUrl);
            expect(restaurant.coverImageUrl).toBe(coverImageUrl);
        });

        it("should delete replaced managed branding images after an update", async () => {
            const oldLogo = "https://media.example.test/assets/restaurants/r-1/old-logo.png";
            const newLogo = "https://media.example.test/assets/restaurants/r-1/new-logo.png";
            const coverImageUrl = "https://media.example.test/assets/restaurants/r-1/cover.webp";
            restaurantRepo.getRestaurantById.mockResolvedValue(
                makeRestaurant({ logoUrl: oldLogo, coverImageUrl })
            );
            restaurantRepo.updateRestaurant.mockResolvedValue(
                makeRestaurant({ logoUrl: newLogo, coverImageUrl: null })
            );
            await service.updateMyRestaurant(restaurantId, ownerId, {
                logoUrl: newLogo,
                coverImageUrl: null,
            });

            expect(publicStorage.removePublicImages).toHaveBeenCalledWith([
                oldLogo,
                coverImageUrl,
            ]);
        });
    });

    describe("createImageUploadUrl", () => {
        it("should presign logo and cover uploads under the restaurant prefix", async () => {
            const restaurant = makeRestaurant();
            publicStorage.createImageUploadUrl.mockResolvedValue({
                url: "https://upload.example.test/signed",
                publicUrl: "https://media.example.test/restaurants/r-1/logo.png",
            });

            const result = await service.createImageUploadUrl(restaurant, {
                kind: "cover",
                contentType: "image/png",
                sizeBytes: 2048,
            });

            expect(publicStorage.createImageUploadUrl).toHaveBeenCalledWith({
                key: expect.stringMatching(
                    /^restaurants\/[0-9a-f]+\/cover\/[0-9a-f-]+\.png$/
                ),
                contentType: "image/png",
                sizeBytes: 2048,
            });
            expect(result.url).toBe("https://upload.example.test/signed");
        });
    });

    describe("setAvailability", () => {
        it("should open a restaurant only while it is administratively active", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(makeRestaurant({ isOpen: true }));

            const restaurant = await service.setAvailability(restaurantId.toString(), true);

            expect(restaurantRepo.updateRestaurant).toHaveBeenCalledWith(
                { _id: restaurantId.toString(), adminStatus: "active" },
                { $set: { isOpen: true } }
            );
            expect(restaurant.isOpen).toBe(true);
        });

        it("should refuse to open a suspended restaurant", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(null);
            restaurantRepo.getRestaurantById.mockResolvedValue(
                makeRestaurant({ adminStatus: "suspended", isOpen: false })
            );

            await expect(service.setAvailability(restaurantId.toString(), true)).rejects.toMatchObject({
                status: 409,
            });

            expect(restaurantRepo.updateRestaurant).toHaveBeenCalledWith(
                { _id: restaurantId.toString(), adminStatus: "active" },
                { $set: { isOpen: true } }
            );
        });

        it("should report a missing restaurant instead of a suspension", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(null);
            restaurantRepo.getRestaurantById.mockResolvedValue(null);

            await expect(service.setAvailability(restaurantId.toString(), true)).rejects.toMatchObject({
                status: 404,
                message: "Restaurant not found",
            });
        });

        it("should allow closing a suspended restaurant", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(
                makeRestaurant({ adminStatus: "suspended", isOpen: false })
            );

            const restaurant = await service.setAvailability(restaurantId.toString(), false);

            const [filter, update] = restaurantRepo.updateRestaurant.mock.calls[0];

            expect(filter).toEqual({ _id: restaurantId.toString() });
            expect(update).toEqual({ $set: { isOpen: false } });
            expect(restaurant.isOpen).toBe(false);
        });
    });

    describe("suspendRestaurant", () => {
        it("should atomically suspend, close, and record the acting admin", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(
                makeRestaurant({ adminStatus: "suspended", isOpen: false, suspendedBy: adminId })
            );

            const restaurant = await service.suspendRestaurant(
                restaurantId.toString(),
                adminId,
                "Hygiene violation"
            );

            const [filter, update] = restaurantRepo.updateRestaurant.mock.calls[0];

            expect(filter).toEqual({ _id: restaurantId.toString(), adminStatus: "active" });
            expect(update).toEqual({
                $set: {
                    adminStatus: "suspended",
                    isOpen: false,
                    suspendedAt: expect.any(Date),
                    suspendedBy: adminId,
                    suspensionReason: "Hygiene violation",
                },
            });
            expect(restaurant.adminStatus).toBe("suspended");
        });

        it("should suspend without a reason when none is provided", async () => {
            await service.suspendRestaurant(restaurantId.toString(), adminId);

            const [, update] = restaurantRepo.updateRestaurant.mock.calls[0];

            expect(update.$set.suspensionReason).toBeNull();
        });

        it("should reject suspending a restaurant that is already suspended", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(null);
            restaurantRepo.getRestaurantById.mockResolvedValue(
                makeRestaurant({ adminStatus: "suspended" })
            );

            await expect(service.suspendRestaurant(restaurantId.toString(), adminId)).rejects.toMatchObject({
                status: 409,
                message: "Restaurant is already suspended",
            });
        });

        it("should report a missing restaurant", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(null);
            restaurantRepo.getRestaurantById.mockResolvedValue(null);

            await expect(service.suspendRestaurant(restaurantId.toString(), adminId)).rejects.toMatchObject({
                status: 404,
                message: "Restaurant not found",
            });
        });

        it("should reject malformed restaurant ids", async () => {
            await expect(service.suspendRestaurant("not-an-id", adminId)).rejects.toMatchObject({
                status: 400,
            });

            expect(restaurantRepo.updateRestaurant).not.toHaveBeenCalled();
        });
    });

    describe("reactivateRestaurant", () => {
        it("should reactivate a suspended restaurant while keeping it closed", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(
                makeRestaurant({ adminStatus: "active", isOpen: false })
            );

            const restaurant = await service.reactivateRestaurant(restaurantId.toString());

            const [filter, update] = restaurantRepo.updateRestaurant.mock.calls[0];

            expect(filter).toEqual({ _id: restaurantId.toString(), adminStatus: "suspended" });
            expect(update).toEqual({
                $set: { adminStatus: "active", isOpen: false },
                $unset: { suspendedAt: 1, suspendedBy: 1, suspensionReason: 1 },
            });
            expect(restaurant.adminStatus).toBe("active");
            expect(restaurant.isOpen).toBe(false);
        });

        it("should reject reactivating a restaurant that is not suspended", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(null);
            restaurantRepo.getRestaurantById.mockResolvedValue(makeRestaurant());

            await expect(service.reactivateRestaurant(restaurantId.toString())).rejects.toMatchObject({
                status: 409,
                message: "Restaurant is not suspended",
            });
        });

        it("should report a missing restaurant", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(null);
            restaurantRepo.getRestaurantById.mockResolvedValue(null);

            await expect(service.reactivateRestaurant(restaurantId.toString())).rejects.toMatchObject({
                status: 404,
                message: "Restaurant not found",
            });
        });
    });
});
