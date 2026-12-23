const crypto = require("crypto");
const mongoose = require("mongoose");

const cartRepo = require("./cart.repository");
const itemRepo = require("../menu/menuItem.repository");
const categoryRepo = require("../menu/menuCategory.repository");
const offerRepo = require("../offer/offer.repository");
const offerService = require("../offer/offer.service");
const restaurantService = require("../restaurant/restaurant.service");
const AppError = require("../../core/utils/AppError");

const MAX_LINE_QUANTITY = 99;
const SHARE_TOKEN_PATTERN = /^[0-9a-f]{32}$/;

const toCents = amount => Math.round(amount * 100);

const generateShareToken = () => crypto.randomBytes(16).toString("hex");

const sumItems = (items, field) =>
    items.reduce((total, item) => total + item[field], 0);

const assertEditable = cart => {
    if (cart.status !== "active") {
        throw new AppError(409, "Cart is not editable");
    }
};

const isParticipant = (cart, userId) =>
    (cart.participants || []).some(
        participant => participant.userId.toString() === userId.toString()
    );

const buildCartView = cart => {
    const items = (cart.items || []).map(item => ({
        itemId: item.itemId,
        participantId: item.participantId,
        name: item.name,
        quantity: item.quantity,
        unitOriginalPriceCents: item.unitOriginalPriceCents,
        unitDiscountCents: item.unitDiscountCents,
        unitFinalPriceCents: item.unitFinalPriceCents,
        lineOriginalPriceCents: item.unitOriginalPriceCents * item.quantity,
        lineDiscountCents: item.unitDiscountCents * item.quantity,
        lineFinalPriceCents: item.unitFinalPriceCents * item.quantity,
        offer: item.offerId
            ? { _id: item.offerId, title: item.offerTitle }
            : null,
    }));

    const participants = (cart.participants || []).map(participant => {
        const ownItems = items.filter(
            item =>
                item.participantId.toString() === participant.userId.toString()
        );

        return {
            userId: participant.userId,
            itemCount: ownItems.length,
            quantity: sumItems(ownItems, "quantity"),
            subtotalCents: sumItems(ownItems, "lineOriginalPriceCents"),
            discountCents: sumItems(ownItems, "lineDiscountCents"),
            totalCents: sumItems(ownItems, "lineFinalPriceCents"),
        };
    });

    return {
        _id: cart._id,
        restaurantId: cart.restaurantId,
        status: cart.status,
        isGroup: cart.isGroup,
        shareToken: cart.shareToken || null,
        lockedAt: cart.lockedAt || null,
        participants,
        items,
        totals: {
            itemCount: items.length,
            quantity: sumItems(items, "quantity"),
            subtotalCents: sumItems(items, "lineOriginalPriceCents"),
            discountCents: sumItems(items, "lineDiscountCents"),
            totalCents: sumItems(items, "lineFinalPriceCents"),
        },
        createdAt: cart.createdAt,
        updatedAt: cart.updatedAt,
    };
};

const buildPricingSnapshot = (item, offers, now) => {
    const pricing = offerService.selectBestOffer(offers, {
        itemId: item._id,
        categoryId: item.categoryId,
        price: item.price,
        now,
    });

    return {
        unitOriginalPriceCents: toCents(pricing.originalPrice),
        unitDiscountCents: toCents(pricing.discountAmount),
        unitFinalPriceCents: toCents(pricing.finalPrice),
        offerId: pricing.offer ? pricing.offer._id : null,
        offerTitle: pricing.offer ? pricing.offer.title : null,
    };
};

const resolveItemPricing = async (restaurantId, itemId) => {
    if (!mongoose.Types.ObjectId.isValid(itemId)) {
        throw new AppError(400, "Invalid menu item id");
    }

    const item = await itemRepo.getItemForRestaurant(restaurantId, itemId);
    if (!item) throw new AppError(404, "Menu item not found");

    if (!item.isAvailable) {
        throw new AppError(409, "Menu item is not available");
    }

    const category = await categoryRepo.getCategoryForRestaurant(
        restaurantId,
        item.categoryId
    );
    if (!category || !category.isActive) {
        throw new AppError(409, "Menu item is not available");
    }

    const now = new Date();
    const offers = await offerRepo.listActiveOffers(restaurantId, now);

    return {
        item,
        snapshot: buildPricingSnapshot(item, offers, now),
    };
};

const resolveOwnerCart = async (restaurantId, userId) => {
    await restaurantService.getPublicRestaurant(restaurantId);

    const cart = await cartRepo.getCartForOwner(restaurantId, userId);
    if (!cart) throw new AppError(404, "Cart not found");

    return cart;
};

const resolveSharedCart = async (restaurantId, userId, shareToken) => {
    await restaurantService.getPublicRestaurant(restaurantId);

    if (!SHARE_TOKEN_PATTERN.test(shareToken)) {
        throw new AppError(404, "Shared cart not found");
    }

    const cart = await cartRepo.getCartByShareToken(restaurantId, shareToken);
    if (!cart) throw new AppError(404, "Shared cart not found");

    if (!isParticipant(cart, userId)) {
        throw new AppError(403, "You are not a member of this cart");
    }

    return cart;
};

const addItemToCart = async (cart, restaurantId, userId, data) => {
    assertEditable(cart);

    const { item, snapshot } = await resolveItemPricing(
        restaurantId,
        data.itemId
    );

    const items = (cart.items || []).map(line => ({ ...line }));
    const existingIndex = items.findIndex(
        line =>
            line.participantId.toString() === userId.toString() &&
            line.itemId.toString() === data.itemId.toString()
    );

    if (existingIndex >= 0) {
        const nextQuantity = items[existingIndex].quantity + data.quantity;
        if (nextQuantity > MAX_LINE_QUANTITY) {
            throw new AppError(400, "Quantity exceeds the maximum allowed");
        }

        items[existingIndex] = {
            ...items[existingIndex],
            name: item.name,
            quantity: nextQuantity,
            ...snapshot,
        };
    } else {
        items.push({
            itemId: data.itemId,
            participantId: userId,
            name: item.name,
            quantity: data.quantity,
            ...snapshot,
            addedAt: new Date(),
        });
    }

    const updated = await cartRepo.updateCart(
        { _id: cart._id, status: "active" },
        { $set: { items } }
    );
    if (!updated) throw new AppError(409, "Cart is not editable");

    return buildCartView(updated);
};

const changeItemQuantity = async (cart, userId, itemId, quantity) => {
    assertEditable(cart);

    const items = (cart.items || []).map(line => ({ ...line }));
    const lineIndex = items.findIndex(
        line =>
            line.participantId.toString() === userId.toString() &&
            line.itemId.toString() === itemId.toString()
    );
    if (lineIndex < 0) throw new AppError(404, "Cart item not found");

    items[lineIndex] = { ...items[lineIndex], quantity };

    const updated = await cartRepo.updateCart(
        { _id: cart._id, status: "active" },
        { $set: { items } }
    );
    if (!updated) throw new AppError(409, "Cart is not editable");

    return buildCartView(updated);
};

const removeItemFromCart = async (cart, userId, itemId) => {
    assertEditable(cart);

    const items = (cart.items || []).map(line => ({ ...line }));
    const lineIndex = items.findIndex(
        line =>
            line.participantId.toString() === userId.toString() &&
            line.itemId.toString() === itemId.toString()
    );
    if (lineIndex < 0) throw new AppError(404, "Cart item not found");

    items.splice(lineIndex, 1);

    const updated = await cartRepo.updateCart(
        { _id: cart._id, status: "active" },
        { $set: { items } }
    );
    if (!updated) throw new AppError(409, "Cart is not editable");

    return buildCartView(updated);
};

exports.createCart = async (restaurantId, user, data) => {
    await restaurantService.getPublicRestaurant(restaurantId);

    const existing = await cartRepo.getActiveCartForOwner(restaurantId, user._id);
    if (existing) {
        return { cart: buildCartView(existing), created: false };
    }

    const cart = await cartRepo.createCart({
        restaurantId,
        ownerId: user._id,
        status: "active",
        isGroup: data.isGroup,
        shareToken: data.isGroup ? generateShareToken() : null,
        participants: [{ userId: user._id, joinedAt: new Date() }],
        items: [],
    });

    return { cart: buildCartView(cart), created: true };
};

exports.getMyCart = async (restaurantId, user) => {
    const cart = await resolveOwnerCart(restaurantId, user._id);

    return buildCartView(cart);
};

exports.addItem = async (restaurantId, user, data) => {
    const cart = await resolveOwnerCart(restaurantId, user._id);

    return addItemToCart(cart, restaurantId, user._id, data);
};

exports.updateItemQuantity = async (restaurantId, user, itemId, quantity) => {
    const cart = await resolveOwnerCart(restaurantId, user._id);

    return changeItemQuantity(cart, user._id, itemId, quantity);
};

exports.removeItem = async (restaurantId, user, itemId) => {
    const cart = await resolveOwnerCart(restaurantId, user._id);

    return removeItemFromCart(cart, user._id, itemId);
};

exports.shareCart = async (restaurantId, user) => {
    const cart = await resolveOwnerCart(restaurantId, user._id);

    if (cart.shareToken) return buildCartView(cart);
    assertEditable(cart);

    const updated = await cartRepo.updateCart(
        { _id: cart._id, status: "active" },
        { $set: { isGroup: true, shareToken: generateShareToken() } }
    );
    if (!updated) throw new AppError(409, "Cart is not editable");

    return buildCartView(updated);
};

exports.getSharedCart = async (restaurantId, user, shareToken) => {
    const cart = await resolveSharedCart(restaurantId, user._id, shareToken);

    return buildCartView(cart);
};

exports.joinSharedCart = async (restaurantId, user, shareToken) => {
    await restaurantService.getPublicRestaurant(restaurantId);

    if (!SHARE_TOKEN_PATTERN.test(shareToken)) {
        throw new AppError(404, "Shared cart not found");
    }

    const cart = await cartRepo.getCartByShareToken(restaurantId, shareToken);
    if (!cart) throw new AppError(404, "Shared cart not found");

    if (isParticipant(cart, user._id)) return buildCartView(cart);
    assertEditable(cart);

    const participants = [
        ...(cart.participants || []).map(participant => ({ ...participant })),
        { userId: user._id, joinedAt: new Date() },
    ];

    const updated = await cartRepo.updateCart(
        { _id: cart._id, status: "active" },
        { $set: { participants } }
    );
    if (!updated) throw new AppError(409, "Cart is not editable");

    return buildCartView(updated);
};

exports.addSharedItem = async (restaurantId, user, shareToken, data) => {
    const cart = await resolveSharedCart(restaurantId, user._id, shareToken);

    return addItemToCart(cart, restaurantId, user._id, data);
};

exports.updateSharedItemQuantity = async (
    restaurantId,
    user,
    shareToken,
    itemId,
    quantity
) => {
    const cart = await resolveSharedCart(restaurantId, user._id, shareToken);

    return changeItemQuantity(cart, user._id, itemId, quantity);
};

exports.removeSharedItem = async (restaurantId, user, shareToken, itemId) => {
    const cart = await resolveSharedCart(restaurantId, user._id, shareToken);

    return removeItemFromCart(cart, user._id, itemId);
};

exports.checkout = async (restaurantId, user) => {
    const cart = await resolveOwnerCart(restaurantId, user._id);

    assertEditable(cart);
    if (!cart.items || cart.items.length === 0) {
        throw new AppError(400, "Cart is empty");
    }

    const lockedAt = new Date();
    const updated = await cartRepo.updateCart(
        { _id: cart._id, status: "active" },
        { $set: { status: "locked", lockedAt } }
    );
    if (!updated) throw new AppError(409, "Cart is not editable");

    return buildCartView(updated);
};
