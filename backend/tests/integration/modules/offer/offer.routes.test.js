jest.mock("../../../../src/modules/user/user.repository", () => ({
    getUser: jest.fn(),
}));
jest.mock("../../../../src/modules/session/session.service.js", () => ({
    isAccessSessionActive: jest.fn(),
}));
jest.mock("../../../../src/core/utils/token", () => ({
    verifyAccessToken: jest.fn(),
}));
jest.mock("../../../../src/modules/restaurant/restaurant.repository", () => ({
    getRestaurantById: jest.fn(),
}));
jest.mock(
    "../../../../src/modules/restaurant-staff/restaurantStaff.repository",
    () => ({
        getActiveStaffMember: jest.fn(),
    })
);
jest.mock("../../../../src/modules/offer/offer.service");

const request = require("supertest");
const app = require("../../../../src/app");
const offerService = require("../../../../src/modules/offer/offer.service");
const restaurantRepo = require("../../../../src/modules/restaurant/restaurant.repository");
const staffRepo = require(
    "../../../../src/modules/restaurant-staff/restaurantStaff.repository"
);
const userRepo = require("../../../../src/modules/user/user.repository");
const sessionService = require("../../../../src/modules/session/session.service.js");
const token = require("../../../../src/core/utils/token");
const AppError = require("../../../../src/core/utils/AppError");

describe("Offer Routes", () => {
    const restaurantId = "64b000000000000000000010";
    const otherRestaurantId = "64b000000000000000000011";
    const offerId = "64b000000000000000000012";
    const itemId = "64b000000000000000000013";

    const offersUrl = `/api/restaurants/${restaurantId}/offers`;
    const offerUrl = `${offersUrl}/${offerId}`;

    const user = (id, role) => ({
        _id: id,
        role,
        accountStatus: "active",
        isDeleted: false,
    });
    const owner = user("owner-1", "owner");
    const otherOwner = user("owner-2", "owner");
    const manager = user("manager-1", "customer");
    const cashier = user("cashier-1", "customer");
    const kitchen = user("kitchen-1", "customer");
    const customer = user("customer-1", "customer");

    const restaurant = {
        _id: restaurantId,
        ownerId: owner._id,
        adminStatus: "active",
        isOpen: false,
        isPublic: true,
    };
    const otherRestaurant = {
        _id: otherRestaurantId,
        ownerId: otherOwner._id,
        adminStatus: "active",
        isOpen: false,
        isPublic: true,
    };

    const authenticateAs = account => {
        token.verifyAccessToken.mockReturnValue({
            userId: account._id,
            sessionId: `${account._id}-session`,
        });
        userRepo.getUser.mockResolvedValue(account);
    };

    const findRestaurants = (...restaurants) => {
        restaurantRepo.getRestaurantById.mockImplementation(
            async id =>
                restaurants.find(item => item._id.toString() === id.toString()) || null
        );
    };

    const assignStaffRole = (member, role, isActive = true) => {
        staffRepo.getActiveStaffMember.mockImplementation(async (targetRestaurantId, userId) =>
            targetRestaurantId.toString() === restaurantId && userId === member._id
                ? {
                      _id: "staff-1",
                      restaurantId: targetRestaurantId,
                      userId,
                      role,
                      isActive,
                  }
                : null
        );
    };

    const managedRequest = (method, url, account, body) => {
        authenticateAs(account);
        const prepared = request(app)[method](url).set(
            "Authorization",
            "Bearer valid-token"
        );
        return body === undefined ? prepared : prepared.send(body);
    };

    beforeEach(() => {
        jest.clearAllMocks();
        sessionService.isAccessSessionActive.mockResolvedValue(true);
        staffRepo.getActiveStaffMember.mockResolvedValue(null);
        findRestaurants(restaurant, otherRestaurant);
    });

    describe("Public offer routes", () => {
        it("should list active offers for a public restaurant", async () => {
            const offers = [{ _id: offerId, title: "Weekend Special" }];
            offerService.listPublicOffers.mockResolvedValue(offers);

            const response = await request(app).get(`${offersUrl}/public`);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                results: 1,
                data: { offers },
            });
            expect(offerService.listPublicOffers).toHaveBeenCalledWith(restaurantId);
        });

        it("should return 404 when the restaurant is not publicly visible", async () => {
            offerService.listPublicOffers.mockRejectedValue(
                new AppError(404, "Restaurant not found")
            );

            const response = await request(app).get(`${offersUrl}/public`);

            expect(response.status).toBe(404);
        });
    });

    describe("Managed offer routes", () => {
        const validPayload = {
            targetType: "item",
            itemId,
            title: "Burger Deal",
            discountType: "percentage",
            discountValue: 20,
        };

        it("should require authentication for offer management", async () => {
            const response = await request(app).post(offersUrl).send(validPayload);

            expect(response.status).toBe(401);
            expect(offerService.createOffer).not.toHaveBeenCalled();
        });

        it("should allow the restaurant owner and active managers to create offers", async () => {
            const created = { _id: offerId, title: "Burger Deal" };
            offerService.createOffer.mockResolvedValue(created);

            const ownerResponse = await managedRequest("post", offersUrl, owner, validPayload);
            expect(ownerResponse.status).toBe(201);
            expect(ownerResponse.body).toEqual({
                success: true,
                data: { offer: created },
            });
            expect(offerService.createOffer).toHaveBeenCalledWith(restaurant, {
                ...validPayload,
                priority: 0,
            });

            assignStaffRole(manager, "manager");
            const managerResponse = await managedRequest(
                "post",
                offersUrl,
                manager,
                validPayload
            );
            expect(managerResponse.status).toBe(201);
        });

        it("should forbid cashiers, kitchen staff, inactive managers, customers, and other restaurant owners", async () => {
            assignStaffRole(cashier, "cashier");
            expect((await managedRequest("post", offersUrl, cashier, validPayload)).status).toBe(403);

            assignStaffRole(kitchen, "kitchen");
            expect((await managedRequest("post", offersUrl, kitchen, validPayload)).status).toBe(403);

            assignStaffRole(manager, "manager", false);
            expect((await managedRequest("post", offersUrl, manager, validPayload)).status).toBe(403);

            expect((await managedRequest("post", offersUrl, customer, validPayload)).status).toBe(403);
            expect(
                (await managedRequest("post", offersUrl, otherOwner, validPayload)).status
            ).toBe(403);
            expect(
                (
                    await managedRequest(
                        "post",
                        `/api/restaurants/${otherRestaurantId}/offers`,
                        owner,
                        validPayload
                    )
                ).status
            ).toBe(403);
            expect(offerService.createOffer).not.toHaveBeenCalled();
        });

        it("should validate offer payloads before calling the service", async () => {
            const response = await managedRequest("post", offersUrl, owner, {
                targetType: "restaurant",
                title: "Bad Pct",
                discountType: "percentage",
                discountValue: 150,
            });

            expect(response.status).toBe(400);
            expect(offerService.createOffer).not.toHaveBeenCalled();
        });

        it("should list managed offers with query filters for managers", async () => {
            const offers = [{ _id: offerId, title: "Burger Deal" }];
            offerService.listOffersForManagement.mockResolvedValue(offers);
            assignStaffRole(manager, "manager");

            const response = await managedRequest(
                "get",
                `${offersUrl}?targetType=item&isActive=true`,
                manager
            );

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                results: 1,
                data: { offers },
            });
            expect(offerService.listOffersForManagement).toHaveBeenCalledWith(restaurant, {
                targetType: "item",
                isActive: "true",
            });
        });

        it("should update offers, toggle status, and delete offers for managers", async () => {
            const updated = { _id: offerId, title: "Updated Deal", isActive: false };
            offerService.updateOffer.mockResolvedValue(updated);
            offerService.setOfferStatus.mockResolvedValue(updated);
            offerService.deleteOffer.mockResolvedValue(updated);

            const updateResponse = await managedRequest("patch", offerUrl, owner, {
                title: "Updated Deal",
            });
            expect(updateResponse.status).toBe(200);
            expect(updateResponse.body).toEqual({
                success: true,
                data: { offer: updated },
            });
            expect(offerService.updateOffer).toHaveBeenCalledWith(restaurant, offerId, {
                title: "Updated Deal",
            });

            const statusResponse = await managedRequest(
                "patch",
                `${offerUrl}/status`,
                owner,
                { isActive: false }
            );
            expect(statusResponse.status).toBe(200);
            expect(offerService.setOfferStatus).toHaveBeenCalledWith(
                restaurant,
                offerId,
                false
            );

            const deleteResponse = await managedRequest("delete", offerUrl, owner);
            expect(deleteResponse.status).toBe(204);
            expect(offerService.deleteOffer).toHaveBeenCalledWith(restaurant, offerId);
        });

        it("should return 404 when an offer does not belong to the restaurant", async () => {
            offerService.updateOffer.mockRejectedValue(new AppError(404, "Offer not found"));

            const response = await managedRequest("patch", offerUrl, owner, {
                title: "Updated Deal",
            });

            expect(response.status).toBe(404);
        });
    });
});
