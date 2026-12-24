const QR_SCHEME = "biteup";
const QR_TYPE = "order";
const QR_VERSION = "1";

const orderReference = order =>
    order._id.toString().slice(-8).toUpperCase();

exports.buildOrderQrCode = order => {
    const params = new URLSearchParams({
        v: QR_VERSION,
        restaurantId: order.restaurantId.toString(),
        reference: orderReference(order),
        status: order.status,
    });

    return `${QR_SCHEME}://${QR_TYPE}/${order._id.toString()}?${params.toString()}`;
};
