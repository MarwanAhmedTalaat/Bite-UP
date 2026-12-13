const catchAsync = require("../../core/utils/catchAsync");
const offerService = require("./offer.service");

exports.listPublicOffers = catchAsync(async (req, res) => {
    const offers = await offerService.listPublicOffers(req.params.restaurantId);

    return res.status(200).json({
        success: true,
        results: offers.length,
        data: { offers },
    });
});

exports.createOffer = catchAsync(async (req, res) => {
    const offer = await offerService.createOffer(req.restaurant, req.body);

    return res.status(201).json({
        success: true,
        data: { offer },
    });
});

exports.listOffersForManagement = catchAsync(async (req, res) => {
    const offers = await offerService.listOffersForManagement(
        req.restaurant,
        req.query
    );

    return res.status(200).json({
        success: true,
        results: offers.length,
        data: { offers },
    });
});

exports.updateOffer = catchAsync(async (req, res) => {
    const offer = await offerService.updateOffer(
        req.restaurant,
        req.params.offerId,
        req.body
    );

    return res.status(200).json({
        success: true,
        data: { offer },
    });
});

exports.setOfferStatus = catchAsync(async (req, res) => {
    const offer = await offerService.setOfferStatus(
        req.restaurant,
        req.params.offerId,
        req.body.isActive
    );

    return res.status(200).json({
        success: true,
        data: { offer },
    });
});

exports.deleteOffer = catchAsync(async (req, res) => {
    await offerService.deleteOffer(req.restaurant, req.params.offerId);

    return res.status(204).end();
});
