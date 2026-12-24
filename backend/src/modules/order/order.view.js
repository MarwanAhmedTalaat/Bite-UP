const { buildOrderQrCode } = require("./order.qr");

exports.toOrderView = order => ({
    _id: order._id,
    restaurantId: order.restaurantId,
    customerId: order.customerId,
    cartId: order.cartId,
    status: order.status,
    isGroup: order.isGroup,
    qrCode: buildOrderQrCode(order),
    items: (order.items || []).map(item => ({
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
    })),
    participants: (order.participants || []).map(participant => ({
        userId: participant.userId,
        itemCount: participant.itemCount,
        quantity: participant.quantity,
        subtotalCents: participant.subtotalCents,
        discountCents: participant.discountCents,
        totalCents: participant.totalCents,
    })),
    totals: {
        itemCount: order.totals.itemCount,
        quantity: order.totals.quantity,
        subtotalCents: order.totals.subtotalCents,
        discountCents: order.totals.discountCents,
        totalCents: order.totals.totalCents,
    },
    statusUpdatedAt: order.statusUpdatedAt,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
});
