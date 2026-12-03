const catchAsync = require("../../core/utils/catchAsync");
const service = require("./restaurantApplication.service");

const getDraftCredentials = req => ({
    user: req.user || null,
    draftToken: req.get("x-application-draft-token"),
});

exports.createGuestDraft = catchAsync(async (req, res) => {
    const result = await service.createGuestDraft(req.body);

    return res.status(201).json({
        success: true,
        data: result,
    });
});

exports.createAuthenticatedDraft = catchAsync(async (req, res) => {
    const result = await service.createAuthenticatedDraft(req.user, req.body);

    return res.status(201).json({
        success: true,
        data: result,
    });
});

exports.getMyApplications = catchAsync(async (req, res) => {
    const applications = await service.getMyApplications(req.user._id);

    return res.status(200).json({
        success: true,
        data: { applications },
    });
});

exports.createDocumentUploadUrl = catchAsync(async (req, res) => {
    const result = await service.createDocumentUploadUrl(
        req.params.applicationId,
        req.params.documentId,
        getDraftCredentials(req)
    );

    return res.status(200).json({
        success: true,
        data: result,
    });
});

exports.submitApplication = catchAsync(async (req, res) => {
    const application = await service.submitApplication(
        req.params.applicationId,
        getDraftCredentials(req)
    );

    return res.status(200).json({
        success: true,
        data: { application },
    });
});

exports.deleteDraft = catchAsync(async (req, res) => {
    await service.deleteDraft(
        req.params.applicationId,
        getDraftCredentials(req)
    );

    return res.status(204).end();
});

exports.listApplications = catchAsync(async (req, res) => {
    const applications = await service.listApplications(req.query);

    return res.status(200).json({
        success: true,
        results: applications.length,
        data: { applications },
    });
});

exports.getApplication = catchAsync(async (req, res) => {
    const application = await service.getApplicationForAdmin(
        req.params.applicationId
    )

    return res.status(200).json({
        success: true,
        data: { application },
    });
});

exports.createDocumentDownloadUrl = catchAsync(async (req, res) => {
    const downloadUrl = await service.createDocumentDownloadUrl(
        req.params.applicationId,
        req.params.documentId
    );

    return res.status(200).json({
        success: true,
        data: { downloadUrl, expiresIn: 60 },
    });
});

exports.approveApplication = catchAsync(async (req, res) => {
    const result = await service.approveApplication(
        req.params.applicationId,
        req.user._id
    );

    const statusCode = result.activationEmailStatus === "retry_required"
        ? 202
        : 200;
    return res.status(statusCode).json({
        success: true,
        data: result,
    });
});

exports.rejectApplication = catchAsync(async (req, res) => {
    const application = await service.rejectApplication(
        req.params.applicationId,
        req.user._id,
        req.body.reason
    );

    return res.status(200).json({
        success: true,
        data: { application },
    });
});
