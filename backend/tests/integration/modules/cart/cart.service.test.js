const mongoose = require("mongoose");

const service = require("../../../../src/modules/cart/cart.service");
const cartRepo = require("../../../../src/modules/cart/cart.repository");
const itemRepo = require("../../../../src/modules/menu/menuItem.repository");
const categoryRepo = require("../../../../src/modules/menu/menuCategory.repository");
const offerRepo = require("../../../../src/modules/offer/offer.repository");
const restaurantService = require("../../../../src/modules/restaurant/restaurant.service");
const AppError = require("../../../../src/core/utils/AppError");

jest.mock("../../../../src/modules/cart/cart.repository", () => ({
    createCart: jest.fn(),
    getCartForOwner: jest.fn(),
    getActiveCartForOwner: jest.fn(),
    getCartByShareToken: jest.fn(),
    updateCart: jest.fn(),
}));
jest.mock("../../../../src/modules/menu/menuItem.repository", () => ({
    getItemForRestaurant: jest.fn(),
}));
jest.mock("../../../../src/modules/menu/menuCategory.repository", () => ({
    getCategoryForRestaurant: jest.fn(),
}));
jest.mock("../../../../src/modules/offer/offer.repository", () => ({
    listActiveOffers: jest.fn(),
}));
jest.mock("../../../../src/modules/restaurant/restaurant.service", () => ({
    getPublicRestaurant: jest.fn(),
}));

describe("Cart Service", () => {
    const restaurantId = new mongoose.Types.ObjectId();
    const cartId = new mongoose.Types.ObjectId();
    const ownerId = new mongoose.Types.ObjectId();
    const friendId = new mongoose.Types.ObjectId();
    const itemId = new mongoose.Types.ObjectId();
    const otherItemId = new mongoose.Types.ObjectId();
    const categoryId = new mongoose.Types.ObjectId();
    const offerId = new mongoose.Types.ObjectId();
    const shareToken = "a".repeat(32);

    const owner = { _id: ownerId };
    const friend = { _id: friendId };

    const makeOffer = (overrides = {}) => ({
        _id: offerId,
        restaurantId,
        title: "Weekend Deal",
        targetType: "restaurant",
        itemId: null,
        categoryId: null,
        discountType: "fixed",
        discountValue: 3,
        startsAt: null,
        endsAt: null,
        priority: 0,
        isActive: true,
        createdAt: new Date("2026-05-01T10:00:00.000Z"),
        ...overrides,
    });

    const makeLine = (overrides = {}) => ({
        itemId,
        participantId: ownerId,
        name: "Beef Burger",
        quantity: 2,
        unitOriginalPriceCents: 1999,
        unitDiscountCents: 300,
        unitFinalPriceCents: 1699,
        offerId,
        offerTitle: "Weekend Deal",
        addedAt: new Date("2026-05-01T11:00:00.000Z"),
        ...overrides,
    });

    const makeCart = (overrides = {}) => ({
        _id: cartId,
        restaurantId,
        ownerId,
        status: "active",
        isGroup: false,
        shareToken: null,
        participants: [{ userId: ownerId, joinedAt: new Date("2026-05-01T10:00:00.000Z") }],
        items: [makeLine()],
        lockedAt: null,
        createdAt: new Date("2026-05-01T10:00:00.000Z"),
        updatedAt: new Date("2026-05-01T11:00:00.000Z"),
        ...overrides,
    });

    const menuItem = (overrides = {}) => ({
        _id: itemId,
        restaurantId,
        categoryId,
        type: "regular",
        name: "Beef Burger",
        price: 19.99,
        isAvailable: true,
        ...overrides,
    });

    beforeEach(() => {
        jest.clearAllMocks();
        restaurantService.getPublicRestaurant.mockResolvedValue({
            _id: restaurantId,
            name: "Nubaria Grill",
        });
        itemRepo.getItemForRestaurant.mockResolvedValue(menuItem());
        categoryRepo.getCategoryForRestaurant.mockResolvedValue({
            _id: categoryId,
            restaurantId,
            isActive: true,
        });
        offerRepo.listActiveOffers.mockResolvedValue([makeOffer()]);
        cartRepo.getCartForOwner.mockResolvedValue(makeCart());
        cartRepo.getActiveCartForOwner.mockResolvedValue(makeCart());
        cartRepo.getCartByShareToken.mockResolvedValue(null);
        cartRepo.createCart.mockImplementation(async data => makeCart(data));
        cartRepo.updateCart.mockImplementation(async (filter, update) =>
            makeCart({ ...update.$set })
        );
    });

    describe("createCart", () => {
        it("should gate on the public restaurant and create a solo cart for the owner", async () => {
            cartRepo.getActiveCartForOwner.mockResolvedValueOnce(null);

            const result = await service.createCart(restaurantId.toString(), owner, {
                isGroup: false,
            });

            expect(restaurantService.getPublicRestaurant).toHaveBeenCalledWith(
                restaurantId.toString()
            );
            expect(cartRepo.createCart).toHaveBeenCalledWith(
                expect.objectContaining({
                    restaurantId: restaurantId.toString(),
                    ownerId,
                    status: "active",
                    isGroup: false,
                    shareToken: null,
                    items: [],
                    participants: [
                        expect.objectContaining({ userId: ownerId }),
                    ],
                })
            );
            expect(result.created).toBe(true);
            expect(result.cart.status).toBe("active");
            expect(result.cart.isGroup).toBe(false);
            expect(result.cart.shareToken).toBeNull();
        });

        it("should return the existing active cart without creating a new one", async () => {
            const result = await service.createCart(restaurantId.toString(), owner, {
                isGroup: false,
            });

            expect(cartRepo.createCart).not.toHaveBeenCalled();
            expect(result.created).toBe(false);
            expect(result.cart._id).toEqual(cartId);
        });

        it("should generate a 32-character hex share token for group carts", async () => {
            cartRepo.getActiveCartForOwner.mockResolvedValueOnce(null);

            const { cart } = await service.createCart(restaurantId.toString(), owner, {
                isGroup: true,
            });

            expect(cart.isGroup).toBe(true);
            expect(cart.shareToken).toMatch(/^[0-9a-f]{32}$/);
            expect(cart.participants).toHaveLength(1);
        });

        it("should reject hidden restaurants before touching the cart repository", async () => {
            restaurantService.getPublicRestaurant.mockRejectedValueOnce(
                new AppError(404, "Restaurant not found")
            );

            await expect(
                service.createCart(restaurantId.toString(), owner, { isGroup: false })
            ).rejects.toMatchObject({ status: 404, message: "Restaurant not found" });
            expect(cartRepo.getActiveCartForOwner).not.toHaveBeenCalled();
        });
    });

    describe("getMyCart", () => {
        it("should return the newest cart with participant and cart totals", async () => {
            const cart = await service.getMyCart(restaurantId.toString(), owner);

            expect(cart.totals).toEqual({
                itemCount: 1,
                quantity: 2,
                subtotalCents: 3998,
                discountCents: 600,
                totalCents: 3398,
            });
            expect(cart.participants).toEqual([
                {
                    userId: ownerId,
                    itemCount: 1,
                    quantity: 2,
                    subtotalCents: 3998,
                    discountCents: 600,
                    totalCents: 3398,
                },
            ]);
            expect(cart.items[0]).toEqual(
                expect.objectContaining({
                    itemId,
                    participantId: ownerId,
                    name: "Beef Burger",
                    quantity: 2,
                    unitOriginalPriceCents: 1999,
                    unitDiscountCents: 300,
                    unitFinalPriceCents: 1699,
                    lineOriginalPriceCents: 3998,
                    lineDiscountCents: 600,
                    lineFinalPriceCents: 3398,
                    offer: { _id: offerId, title: "Weekend Deal" },
                })
            );
        });

        it("should 404 when the customer has no cart in this restaurant", async () => {
            cartRepo.getCartForOwner.mockResolvedValueOnce(null);

            await expect(
                service.getMyCart(restaurantId.toString(), owner)
            ).rejects.toMatchObject({ status: 404, message: "Cart not found" });
        });
    });

    describe("addItem", () => {
        const command = { itemId: itemId.toString(), quantity: 2 };

        it("should price the item on the server in integer cents", async () => {
            cartRepo.getCartForOwner.mockResolvedValueOnce(
                makeCart({ items: [], participants: [{ userId: ownerId }] })
            );

            await service.addItem(restaurantId.toString(), owner, command);

            const update = cartRepo.updateCart.mock.calls[0][1];
            expect(update.$set.items).toEqual([
                expect.objectContaining({
                    itemId: itemId.toString(),
                    participantId: ownerId,
                    name: "Beef Burger",
                    quantity: 2,
                    unitOriginalPriceCents: 1999,
                    unitDiscountCents: 300,
                    unitFinalPriceCents: 1699,
                    offerId,
                    offerTitle: "Weekend Deal",
                }),
            ]);
        });

        it("should merge repeated items of the same participant and refresh the snapshot", async () => {
            await service.addItem(restaurantId.toString(), owner, {
                itemId: itemId.toString(),
                quantity: 1,
            });

            const update = cartRepo.updateCart.mock.calls[0][1];
            expect(update.$set.items).toHaveLength(1);
            expect(update.$set.items[0].quantity).toBe(3);
            expect(update.$set.items[0].unitFinalPriceCents).toBe(1699);
        });

        it("should reject invalid or unknown menu items", async () => {
            await expect(
                service.addItem(restaurantId.toString(), owner, {
                    itemId: "bad-id",
                    quantity: 1,
                })
            ).rejects.toMatchObject({ status: 400, message: "Invalid menu item id" });

            itemRepo.getItemForRestaurant.mockResolvedValueOnce(null);
            await expect(
                service.addItem(restaurantId.toString(), owner, command)
            ).rejects.toMatchObject({ status: 404, message: "Menu item not found" });
        });

        it("should reject unavailable items and inactive categories", async () => {
            itemRepo.getItemForRestaurant.mockResolvedValueOnce(
                menuItem({ isAvailable: false })
            );
            await expect(
                service.addItem(restaurantId.toString(), owner, command)
            ).rejects.toMatchObject({ status: 409, message: "Menu item is not available" });

            categoryRepo.getCategoryForRestaurant.mockResolvedValueOnce({
                _id: categoryId,
                isActive: false,
            });
            await expect(
                service.addItem(restaurantId.toString(), owner, command)
            ).rejects.toMatchObject({ status: 409, message: "Menu item is not available" });
        });

        it("should block adding items when the cart is not active", async () => {
            cartRepo.getCartForOwner.mockResolvedValueOnce(
                makeCart({ status: "locked", lockedAt: new Date() })
            );

            await expect(
                service.addItem(restaurantId.toString(), owner, command)
            ).rejects.toMatchObject({ status: 409, message: "Cart is not editable" });
            expect(cartRepo.updateCart).not.toHaveBeenCalled();
        });

        it("should reject quantities above the per-line maximum", async () => {
            cartRepo.getCartForOwner.mockResolvedValueOnce(
                makeCart({ items: [makeLine({ quantity: 99 })] })
            );

            await expect(
                service.addItem(restaurantId.toString(), owner, command)
            ).rejects.toMatchObject({
                status: 400,
                message: "Quantity exceeds the maximum allowed",
            });
        });

        it("should 404 when no cart exists yet", async () => {
            cartRepo.getCartForOwner.mockResolvedValueOnce(null);

            await expect(
                service.addItem(restaurantId.toString(), owner, command)
            ).rejects.toMatchObject({ status: 404, message: "Cart not found" });
        });
    });

    describe("updateItemQuantity and removeItem", () => {
        it("should update only the caller's line quantity", async () => {
            cartRepo.getCartForOwner.mockResolvedValueOnce(
                makeCart({
                    items: [
                        makeLine(),
                        makeLine({ itemId: otherItemId, participantId: friendId }),
                    ],
                    participants: [
                        { userId: ownerId },
                        { userId: friendId },
                    ],
                })
            );

            await service.updateItemQuantity(
                restaurantId.toString(),
                owner,
                itemId.toString(),
                5
            );

            const update = cartRepo.updateCart.mock.calls[0][1];
            expect(update.$set.items[0].quantity).toBe(5);
            expect(update.$set.items[1].quantity).toBe(2);
        });

        it("should 404 for lines that belong to another participant or do not exist", async () => {
            cartRepo.getCartForOwner.mockResolvedValueOnce(
                makeCart({ items: [makeLine({ participantId: friendId })] })
            );

            await expect(
                service.updateItemQuantity(
                    restaurantId.toString(),
                    owner,
                    itemId.toString(),
                    3
                )
            ).rejects.toMatchObject({ status: 404, message: "Cart item not found" });

            await expect(
                service.removeItem(restaurantId.toString(), owner, otherItemId.toString())
            ).rejects.toMatchObject({ status: 404, message: "Cart item not found" });
        });

        it("should remove the caller's line from the cart", async () => {
            await service.removeItem(restaurantId.toString(), owner, itemId.toString());

            const update = cartRepo.updateCart.mock.calls[0][1];
            expect(update.$set.items).toEqual([]);
        });
    });

    describe("shareCart", () => {
        it("should attach a share token to an existing solo cart", async () => {
            const cart = await service.shareCart(restaurantId.toString(), owner);

            const update = cartRepo.updateCart.mock.calls[0][1];
            expect(update.$set.isGroup).toBe(true);
            expect(update.$set.shareToken).toMatch(/^[0-9a-f]{32}$/);
            expect(cart.shareToken).toMatch(/^[0-9a-f]{32}$/);
        });

        it("should keep the existing token when the cart is already shared", async () => {
            cartRepo.getCartForOwner.mockResolvedValueOnce(
                makeCart({ isGroup: true, shareToken })
            );

            const cart = await service.shareCart(restaurantId.toString(), owner);

            expect(cartRepo.updateCart).not.toHaveBeenCalled();
            expect(cart.shareToken).toBe(shareToken);
        });
    });

    describe("shared cart flows", () => {
        const sharedCart = () =>
            makeCart({
                isGroup: true,
                shareToken,
                participants: [
                    { userId: ownerId, joinedAt: new Date("2026-05-01T10:00:00.000Z") },
                ],
            });

        it("should reject malformed and unknown share tokens uniformly", async () => {
            await expect(
                service.getSharedCart(restaurantId.toString(), friend, "short")
            ).rejects.toMatchObject({ status: 404, message: "Shared cart not found" });

            cartRepo.getCartByShareToken.mockResolvedValueOnce(null);
            await expect(
                service.getSharedCart(restaurantId.toString(), friend, shareToken)
            ).rejects.toMatchObject({ status: 404, message: "Shared cart not found" });
        });

        it("should forbid non-members from viewing or editing a shared cart", async () => {
            cartRepo.getCartByShareToken.mockResolvedValue(sharedCart());

            await expect(
                service.getSharedCart(restaurantId.toString(), friend, shareToken)
            ).rejects.toMatchObject({
                status: 403,
                message: "You are not a member of this cart",
            });
            await expect(
                service.addSharedItem(restaurantId.toString(), friend, shareToken, {
                    itemId: itemId.toString(),
                    quantity: 1,
                })
            ).rejects.toMatchObject({ status: 403 });
        });

        it("should let a member view the shared cart with the same totals", async () => {
            cartRepo.getCartByShareToken.mockResolvedValueOnce(sharedCart());

            const cart = await service.getSharedCart(
                restaurantId.toString(),
                owner,
                shareToken
            );

            expect(cart.shareToken).toBe(shareToken);
            expect(cart.totals.totalCents).toBe(3398);
        });

        it("should join a shared cart once and stay idempotent", async () => {
            cartRepo.getCartByShareToken.mockResolvedValue(sharedCart());

            await service.joinSharedCart(restaurantId.toString(), friend, shareToken);
            const update = cartRepo.updateCart.mock.calls[0][1];
            expect(update.$set.participants).toEqual([
                expect.objectContaining({ userId: ownerId }),
                expect.objectContaining({ userId: friendId }),
            ]);

            cartRepo.updateCart.mockClear();
            await service.joinSharedCart(restaurantId.toString(), owner, shareToken);
            expect(cartRepo.updateCart).not.toHaveBeenCalled();
        });

        it("should add, update, and remove the member's own shared items", async () => {
            cartRepo.getCartByShareToken.mockResolvedValue(
                makeCart({
                    isGroup: true,
                    shareToken,
                    items: [],
                    participants: [{ userId: ownerId }, { userId: friendId }],
                })
            );

            await service.addSharedItem(restaurantId.toString(), friend, shareToken, {
                itemId: itemId.toString(),
                quantity: 1,
            });
            const addUpdate = cartRepo.updateCart.mock.calls[0][1];
            expect(addUpdate.$set.items[0].participantId).toBe(friendId);

            cartRepo.getCartByShareToken.mockResolvedValue(
                makeCart({
                    isGroup: true,
                    shareToken,
                    items: [makeLine({ participantId: friendId })],
                    participants: [{ userId: ownerId }, { userId: friendId }],
                })
            );
            await service.updateSharedItemQuantity(
                restaurantId.toString(),
                friend,
                shareToken,
                itemId.toString(),
                4
            );
            expect(cartRepo.updateCart.mock.calls[1][1].$set.items[0].quantity).toBe(4);

            await service.removeSharedItem(
                restaurantId.toString(),
                friend,
                shareToken,
                itemId.toString()
            );
            expect(cartRepo.updateCart.mock.calls[2][1].$set.items).toEqual([]);
        });

        it("should block shared mutations after the cart is locked", async () => {
            cartRepo.getCartByShareToken.mockResolvedValue(
                makeCart({
                    isGroup: true,
                    shareToken,
                    status: "locked",
                    lockedAt: new Date(),
                    participants: [{ userId: ownerId }, { userId: friendId }],
                })
            );

            await expect(
                service.addSharedItem(restaurantId.toString(), friend, shareToken, {
                    itemId: itemId.toString(),
                    quantity: 1,
                })
            ).rejects.toMatchObject({ status: 409, message: "Cart is not editable" });
            expect(cartRepo.updateCart).not.toHaveBeenCalled();
        });
    });

    describe("checkout", () => {
        it("should reject empty carts", async () => {
            cartRepo.getCartForOwner.mockResolvedValueOnce(makeCart({ items: [] }));

            await expect(
                service.checkout(restaurantId.toString(), owner)
            ).rejects.toMatchObject({ status: 400, message: "Cart is empty" });
            expect(cartRepo.updateCart).not.toHaveBeenCalled();
        });

        it("should reject carts that are already locked", async () => {
            cartRepo.getCartForOwner.mockResolvedValueOnce(
                makeCart({ status: "locked", lockedAt: new Date() })
            );

            await expect(
                service.checkout(restaurantId.toString(), owner)
            ).rejects.toMatchObject({ status: 409, message: "Cart is not editable" });
        });

        it("should atomically lock the cart and return a deterministic summary", async () => {
            const summary = await service.checkout(restaurantId.toString(), owner);

            expect(cartRepo.updateCart).toHaveBeenCalledWith(
                { _id: cartId, status: "active" },
                expect.objectContaining({
                    $set: expect.objectContaining({ status: "locked" }),
                })
            );
            expect(summary.status).toBe("locked");
            expect(summary.lockedAt).toBeInstanceOf(Date);
            expect(summary.totals).toEqual({
                itemCount: 1,
                quantity: 2,
                subtotalCents: 3998,
                discountCents: 600,
                totalCents: 3398,
            });
            expect(summary.participants[0].totalCents).toBe(3398);
        });

        it("should return 409 when a concurrent checkout wins the lock", async () => {
            cartRepo.updateCart.mockResolvedValueOnce(null);

            await expect(
                service.checkout(restaurantId.toString(), owner)
            ).rejects.toMatchObject({ status: 409, message: "Cart is not editable" });
        });

        it("should 404 when the customer has no cart", async () => {
            cartRepo.getCartForOwner.mockResolvedValueOnce(null);

            await expect(
                service.checkout(restaurantId.toString(), owner)
            ).rejects.toMatchObject({ status: 404, message: "Cart not found" });
        });
    });
});
