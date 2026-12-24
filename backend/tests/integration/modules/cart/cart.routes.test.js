jest.mock("../../../../src/modules/user/user.repository", () => ({
    getUser: jest.fn(),
}));
jest.mock("../../../../src/modules/session/session.service.js", () => ({
    isAccessSessionActive: jest.fn(),
}));
jest.mock("../../../../src/core/utils/token", () => ({
    verifyAccessToken: jest.fn(),
}));
jest.mock("../../../../src/modules/cart/cart.service");

const request = require("supertest");
const app = require("../../../../src/app");
const cartService = require("../../../../src/modules/cart/cart.service");
const userRepo = require("../../../../src/modules/user/user.repository");
const sessionService = require("../../../../src/modules/session/session.service.js");
const token = require("../../../../src/core/utils/token");
const AppError = require("../../../../src/core/utils/AppError");

describe("Cart Routes", () => {
    const restaurantId = "64b000000000000000000010";
    const itemId = "64b000000000000000000013";
    const shareToken = "a".repeat(32);

    const cartUrl = `/api/restaurants/${restaurantId}/cart`;
    const itemUrl = `${cartUrl}/items/${itemId}`;
    const sharedUrl = `${cartUrl}/shared/${shareToken}`;

    const customer = {
        _id: "customer-1",
        role: "customer",
        accountStatus: "active",
        isDeleted: false,
    };

    const cart = {
        _id: "cart-1",
        restaurantId,
        status: "active",
        isGroup: false,
        shareToken: null,
        participants: [],
        items: [],
        totals: {
            itemCount: 0,
            quantity: 0,
            subtotalCents: 0,
            discountCents: 0,
            totalCents: 0,
        },
    };

    const authenticate = () => {
        token.verifyAccessToken.mockReturnValue({
            userId: customer._id,
            sessionId: "session-1",
        });
        userRepo.getUser.mockResolvedValue(customer);
    };

    const authenticatedRequest = (method, url, body) => {
        authenticate();
        const prepared = request(app)[method](url).set(
            "Authorization",
            "Bearer valid-token"
        );
        return body === undefined ? prepared : prepared.send(body);
    };

    beforeEach(() => {
        jest.clearAllMocks();
        sessionService.isAccessSessionActive.mockResolvedValue(true);
        cartService.createCart.mockResolvedValue({ cart, created: true });
        cartService.getMyCart.mockResolvedValue(cart);
        cartService.addItem.mockResolvedValue(cart);
        cartService.updateItemQuantity.mockResolvedValue(cart);
        cartService.removeItem.mockResolvedValue(cart);
        cartService.shareCart.mockResolvedValue(cart);
        cartService.getSharedCart.mockResolvedValue(cart);
        cartService.joinSharedCart.mockResolvedValue(cart);
        cartService.addSharedItem.mockResolvedValue(cart);
        cartService.updateSharedItemQuantity.mockResolvedValue(cart);
        cartService.removeSharedItem.mockResolvedValue(cart);
        cartService.checkout.mockResolvedValue({ ...cart, status: "locked" });
    });

    describe("Authentication", () => {
        it("should return 401 for every cart route without a token", async () => {
            for (const [method, url] of [
                ["post", cartUrl],
                ["get", cartUrl],
                ["post", `${cartUrl}/items`],
                ["patch", itemUrl],
                ["delete", itemUrl],
                ["post", `${cartUrl}/share`],
                ["post", `${cartUrl}/checkout`],
                ["get", sharedUrl],
                ["post", `${sharedUrl}/join`],
                ["post", `${sharedUrl}/items`],
                ["patch", `${sharedUrl}/items/${itemId}`],
                ["delete", `${sharedUrl}/items/${itemId}`],
            ]) {
                const response = await request(app)[method](url).send({});
                expect(response.status).toBe(401);
            }
        });
    });

    describe("Solo cart routes", () => {
        it("should create a cart with 201 and return 200 for an existing one", async () => {
            const created = await authenticatedRequest("post", cartUrl, {});
            expect(created.status).toBe(201);
            expect(created.body).toEqual({ success: true, data: { cart } });
            expect(cartService.createCart).toHaveBeenCalledWith(
                restaurantId,
                customer,
                { isGroup: false }
            );

            cartService.createCart.mockResolvedValueOnce({ cart, created: false });
            const existing = await authenticatedRequest("post", cartUrl, {
                isGroup: true,
            });
            expect(existing.status).toBe(200);
            expect(cartService.createCart).toHaveBeenLastCalledWith(
                restaurantId,
                customer,
                { isGroup: true }
            );
        });

        it("should fetch the current cart", async () => {
            const response = await authenticatedRequest("get", cartUrl);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({ success: true, data: { cart } });
            expect(cartService.getMyCart).toHaveBeenCalledWith(restaurantId, customer);
        });

        it("should add, update, and remove items", async () => {
            const added = await authenticatedRequest("post", `${cartUrl}/items`, {
                itemId,
                quantity: 2,
            });
            expect(added.status).toBe(200);
            expect(cartService.addItem).toHaveBeenCalledWith(restaurantId, customer, {
                itemId,
                quantity: 2,
            });

            const updated = await authenticatedRequest("patch", itemUrl, { quantity: 3 });
            expect(updated.status).toBe(200);
            expect(cartService.updateItemQuantity).toHaveBeenCalledWith(
                restaurantId,
                customer,
                itemId,
                3
            );

            const removed = await authenticatedRequest("delete", itemUrl);
            expect(removed.status).toBe(204);
            expect(removed.body).toEqual({});
            expect(cartService.removeItem).toHaveBeenCalledWith(
                restaurantId,
                customer,
                itemId
            );
        });

        it("should validate bodies before calling the service", async () => {
            const badItem = await authenticatedRequest("post", `${cartUrl}/items`, {
                itemId: "bad-id",
            });
            expect(badItem.status).toBe(400);

            const unknownField = await authenticatedRequest(
                "post",
                `${cartUrl}/items`,
                { itemId, quantity: 1, price: 1 }
            );
            expect(unknownField.status).toBe(400);

            const badQuantity = await authenticatedRequest("patch", itemUrl, {
                quantity: 0,
            });
            expect(badQuantity.status).toBe(400);
            expect(cartService.addItem).not.toHaveBeenCalled();
            expect(cartService.updateItemQuantity).not.toHaveBeenCalled();
        });

        it("should share the cart and run checkout", async () => {
            const shared = await authenticatedRequest("post", `${cartUrl}/share`);
            expect(shared.status).toBe(200);
            expect(cartService.shareCart).toHaveBeenCalledWith(restaurantId, customer);

            const summary = { ...cart, status: "locked" };
            cartService.checkout.mockResolvedValueOnce(summary);
            const checkedOut = await authenticatedRequest("post", `${cartUrl}/checkout`);
            expect(checkedOut.status).toBe(200);
            expect(checkedOut.body).toEqual({ success: true, data: { summary } });
            expect(cartService.checkout).toHaveBeenCalledWith(restaurantId, customer);
        });
    });

    describe("Shared cart routes", () => {
        it("should view and join a shared cart", async () => {
            const viewed = await authenticatedRequest("get", sharedUrl);
            expect(viewed.status).toBe(200);
            expect(viewed.body).toEqual({ success: true, data: { cart } });
            expect(cartService.getSharedCart).toHaveBeenCalledWith(
                restaurantId,
                customer,
                shareToken
            );

            const joined = await authenticatedRequest("post", `${sharedUrl}/join`);
            expect(joined.status).toBe(200);
            expect(cartService.joinSharedCart).toHaveBeenCalledWith(
                restaurantId,
                customer,
                shareToken
            );
        });

        it("should add, update, and remove items through the share token", async () => {
            const added = await authenticatedRequest("post", `${sharedUrl}/items`, {
                itemId,
            });
            expect(added.status).toBe(200);
            expect(cartService.addSharedItem).toHaveBeenCalledWith(
                restaurantId,
                customer,
                shareToken,
                { itemId, quantity: 1 }
            );

            const updated = await authenticatedRequest(
                "patch",
                `${sharedUrl}/items/${itemId}`,
                { quantity: 2 }
            );
            expect(updated.status).toBe(200);
            expect(cartService.updateSharedItemQuantity).toHaveBeenCalledWith(
                restaurantId,
                customer,
                shareToken,
                itemId,
                2
            );

            const removed = await authenticatedRequest(
                "delete",
                `${sharedUrl}/items/${itemId}`
            );
            expect(removed.status).toBe(204);
            expect(cartService.removeSharedItem).toHaveBeenCalledWith(
                restaurantId,
                customer,
                shareToken,
                itemId
            );
        });

        it("should validate shared item bodies", async () => {
            const response = await authenticatedRequest("post", `${sharedUrl}/items`, {
                itemId,
                quantity: 100,
            });

            expect(response.status).toBe(400);
            expect(cartService.addSharedItem).not.toHaveBeenCalled();
        });
    });

    describe("Error mapping", () => {
        it("should pass through 403 and 409 errors from the service", async () => {
            cartService.getSharedCart.mockRejectedValueOnce(
                new AppError(403, "You are not a member of this cart")
            );
            const forbidden = await authenticatedRequest("get", sharedUrl);
            expect(forbidden.status).toBe(403);
            expect(forbidden.body).toEqual({
                success: false,
                message: "You are not a member of this cart",
            });

            cartService.checkout.mockRejectedValueOnce(
                new AppError(409, "Cart is not editable")
            );
            const conflict = await authenticatedRequest("post", `${cartUrl}/checkout`);
            expect(conflict.status).toBe(409);
        });

        it("should map empty checkout carts to 400", async () => {
            cartService.checkout.mockRejectedValueOnce(
                new AppError(400, "Cart is empty")
            );

            const response = await authenticatedRequest("post", `${cartUrl}/checkout`);

            expect(response.status).toBe(400);
        });
    });
});
