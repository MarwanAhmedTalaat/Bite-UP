const crypto = require("crypto");
const mongoose = require("mongoose");

const applicationRepo = require("./restaurantApplication.repository");
const userAuthRepo = require("../auth/userAuth.repository");
const userRepo = require("../user/user.repository");
const restaurantRepo = require("../restaurant/restaurant.repository");
const authService = require("../auth/auth.service");
const storage = require("../../core/storage/privateStorage");
const AppError = require("../../core/utils/AppError");
const { applicationListQuerySchema } = require("./restaurantApplication.validation");
const { emitNotification } = require("../notification/notification.service");

const DRAFT_EXPIRY_HOURS = 48;
const MAX_DOCUMENTS = 8;
const MAX_DOCUMENT_SIZE = 10 * 1024 * 1024;
const MAX_PHOTO_SIZE = 5 * 1024 * 1024;
const REQUIRED_DOCUMENT_KINDS = [
    "business_document",
    "owner_identity_document",
];
const ALLOWED_DOCUMENT_KINDS = new Set([
    ...REQUIRED_DOCUMENT_KINDS,
    "restaurant_photo",
]);
const ALLOWED_CONTENT_TYPES = new Set([
    "application/pdf",
    "image/jpeg",
    "image/png",
]);

const normalizeEmail = email => email.trim().toLowerCase();

const assertObjectId = id => {
    if (!mongoose.Types.ObjectId.isValid(id)) {
        throw new AppError(400, "Invalid application id");
    }
};

const getApplication = async (id, session = null) => {
    assertObjectId(id);
    const application = await applicationRepo.getApplicationById(id, session);
    if (!application) throw new AppError(404, "Restaurant application not found");
    return application;
};

const secureHash = value => crypto.createHash("sha256").update(value).digest("hex");

const hashMatches = (value, hash) => {
    if (!value || !hash) return false;
    const providedHash = Buffer.from(secureHash(value), "hex");
    const expectedHash = Buffer.from(hash, "hex");

    return (
        providedHash.length === expectedHash.length &&
        crypto.timingSafeEqual(providedHash, expectedHash)
    );
};

const assertDraftAccess = (application, { user, draftToken }, allowExpired = false) => {
    if (!["draft", "deleting"].includes(application.status)) {
        throw new AppError(409, "Application draft is no longer available");
    }

    if (
        !allowExpired &&
        (!application.draftExpiresAt || application.draftExpiresAt <= new Date())
    ) {
        throw new AppError(410, "Application draft has expired");
    }

    if (application.applicantUserId) {
        if (
            !user ||
            application.applicantUserId.toString() !== user._id.toString()
        ) {
            throw new AppError(404, "Restaurant application not found");
        }
        return;
    }

    if (user || !hashMatches(draftToken, application.draftTokenHash)) {
        throw new AppError(403, "Invalid application draft token");
    }
};

const sanitizeFileName = fileName => {
    const safeName = fileName
        .replace(/[\\/]/g, "_")
        .replace(/[\x00-\x1f\x7f]/g, "")
        .trim()
        .slice(0, 150);

    if (!safeName) throw new AppError(400, "A valid document filename is required");
    return safeName;
};

const validateUploads = uploads => {
    if (!Array.isArray(uploads) || uploads.length < 2 || uploads.length > MAX_DOCUMENTS) {
        throw new AppError(400, "Provide between 2 and 8 application documents");
    }

    for (const upload of uploads) {
        if (
            !ALLOWED_DOCUMENT_KINDS.has(upload.kind) ||
            !ALLOWED_CONTENT_TYPES.has(upload.contentType)
        ) {
            throw new AppError(400, "Unsupported application document type");
        }

        const maxSize = upload.kind === "restaurant_photo"
            ? MAX_PHOTO_SIZE
            : MAX_DOCUMENT_SIZE;
        if (
            !Number.isInteger(upload.sizeBytes) ||
            upload.sizeBytes < 1 ||
            upload.sizeBytes > maxSize
        ) {
            throw new AppError(400, "Application document size is invalid");
        }

        if (
            upload.kind === "restaurant_photo" &&
            !upload.contentType.startsWith("image/")
        ) {
            throw new AppError(400, "Restaurant photos must be image files");
        }
    }
};

const hasValidFileSignature = (contentType, prefix) => {
    if (contentType === "application/pdf") {
        return prefix.subarray(0, 5).equals(Buffer.from("%PDF-"));
    }
    if (contentType === "image/jpeg") {
        return prefix.length >= 3 &&
            prefix[0] === 0xff &&
            prefix[1] === 0xd8 &&
            prefix[2] === 0xff;
    }
    if (contentType === "image/png") {
        return prefix.subarray(0, 8).equals(
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        );
    }
    return false;
};

const createDraft = async (data, applicantUserId = null) => {
    const email = normalizeEmail(data.applicant.email);
    const existingAuth = await userAuthRepo.getUserAuthByEmail(email);

    if (applicantUserId) {
        if (
            !existingAuth ||
            existingAuth.userId.toString() !== applicantUserId.toString()
        ) {
            throw new AppError(400, "Application email must match the signed-in account");
        }
    } else if (existingAuth) {
        throw new AppError(409, "Sign in with the existing account to apply");
    }

    validateUploads(data.documents);

    const applicationId = new mongoose.Types.ObjectId();
    const draftToken = applicantUserId ? null : crypto.randomBytes(32).toString("hex");
    const draftExpiresAt = new Date(
        Date.now() + DRAFT_EXPIRY_HOURS * 60 * 60 * 1000
    );
    const documents = data.documents.map(upload => {
        const documentId = new mongoose.Types.ObjectId();

        return {
            _id: documentId,
            kind: upload.kind,
            objectKey: `restaurant-application-drafts/${applicationId}/${documentId}`,
            originalName: sanitizeFileName(upload.originalName),
            contentType: upload.contentType,
            sizeBytes: upload.sizeBytes,
            status: "pending_upload",
        };
    });

    try {
        const application = await applicationRepo.createApplication({
            _id: applicationId,
            applicantUserId: applicantUserId || null,
            applicant: {
                ...data.applicant,
                email,
            },
            restaurant: data.restaurant,
            documents,
            status: "draft",
            openApplicantEmail: email,
            ...(draftToken && { draftTokenHash: secureHash(draftToken) }),
            draftExpiresAt,
        });

        return {
            applicationId: application._id.toString(),
            ...(draftToken && { draftToken }),
        };
    } catch (error) {
        if (error.code === 11000) {
            throw new AppError(409, "An open application already exists for this email");
        }
        throw error;
    }
};

exports.createGuestDraft = async data => createDraft(data);

exports.createAuthenticatedDraft = async (user, data) => {
    if (!user || user.accountStatus !== "active" || user.isDeleted) {
        throw new AppError(403, "Account is not available");
    }

    return createDraft(data, user._id);
};

exports.createDocumentUploadUrl = async (
    applicationId,
    documentId,
    credentials
) => {
    const application = await getApplication(applicationId);
    assertDraftAccess(application, credentials);

    const document = application.documents.find(
        item => item._id.toString() === documentId
    );
    if (!document) throw new AppError(404, "Application document not found");
    if (document.status !== "pending_upload") {
        throw new AppError(409, "Application document has already been uploaded");
    }

    return storage.createUploadUrl({
        key: document.objectKey,
        contentType: document.contentType,
        contentLength: document.sizeBytes,
    });
};

exports.submitApplication = async (applicationId, credentials) => {
    const application = await getApplication(applicationId);
    assertDraftAccess(application, credentials);

    const presentKinds = new Set(application.documents.map(document => document.kind));
    if (REQUIRED_DOCUMENT_KINDS.some(kind => !presentKinds.has(kind))) {
        throw new AppError(400, "Required business and owner identity documents are missing");
    }

    const uploadedAt = new Date();
    for (const document of application.documents) {
        const object = await storage.headObject(document.objectKey);
        if (
            object.ContentLength !== document.sizeBytes ||
            object.ContentType !== document.contentType
        ) {
            throw new AppError(400, "Uploaded document does not match its declared metadata");
        }
        const prefix = await storage.getObjectPrefix(document.objectKey);
        if (!hasValidFileSignature(document.contentType, prefix)) {
            throw new AppError(400, "Uploaded document content does not match its file type");
        }
        document.status = "uploaded";
        document.uploadedAt = uploadedAt;
    }

    const ownershipFilter = application.applicantUserId
        ? { applicantUserId: application.applicantUserId }
        : { draftTokenHash: application.draftTokenHash };
    const submitted = await applicationRepo.updateApplication(
        {
            _id: application._id,
            status: "draft",
            draftExpiresAt: { $gt: new Date() },
            ...ownershipFilter,
        },
        {
            $set: {
                status: "pending",
                submittedAt: uploadedAt,
                documents: application.documents,
            },
            $unset: {
                draftTokenHash: 1,
                draftExpiresAt: 1,
            },
        }
    );

    if (!submitted) throw new AppError(409, "Application draft is no longer available");
    return submitted;
};

exports.deleteDraft = async (applicationId, credentials) => {
    const application = await getApplication(applicationId);
    assertDraftAccess(application, credentials, true);

    if (application.status === "draft") {
        const ownershipFilter = application.applicantUserId
            ? { applicantUserId: application.applicantUserId }
            : { draftTokenHash: application.draftTokenHash };
        const deleting = await applicationRepo.updateApplication(
            {
                _id: application._id,
                status: "draft",
                ...ownershipFilter,
            },
            { $set: { status: "deleting" } }
        );
        if (!deleting) throw new AppError(409, "Application draft is no longer available");
    }

    await storage.deleteObjects(
        application.documents.map(document => document.objectKey)
    );

    const deleted = await applicationRepo.deleteApplication({
        _id: application._id,
        status: "deleting",
    });
    if (!deleted) throw new AppError(409, "Application draft cleanup is incomplete");

    return { message: "Application draft deleted successfully" };
};

exports.cleanupExpiredDrafts = async (cutoff = new Date(), limit = 100) => {
    const expiredDrafts = await applicationRepo.getExpiredDrafts(cutoff, limit);
    let deletedCount = 0;

    for (const application of expiredDrafts) {
        if (application.status === "draft") {
            const deleting = await applicationRepo.updateApplication(
                {
                    _id: application._id,
                    status: "draft",
                    draftExpiresAt: { $lte: cutoff },
                },
                { $set: { status: "deleting" } }
            );
            if (!deleting) continue;
        }

        await storage.deleteObjects(
            application.documents.map(document => document.objectKey)
        );
        const deleted = await applicationRepo.deleteApplication({
            _id: application._id,
            status: "deleting",
        });
        if (deleted) deletedCount += 1;
    }

    return { deletedCount };
};

exports.getMyApplications = async applicantUserId => {
    return applicationRepo.getApplicationsByUser(applicantUserId);
};

exports.listApplications = async query => {
    const parsedQuery = applicationListQuerySchema.safeParse(query);
    if (!parsedQuery.success) {
        throw new AppError(400, "Invalid application list filters");
    }
    const { page, limit, status } = parsedQuery.data;

    return applicationRepo.listApplications({
        status,
        skip: (page - 1) * limit,
        limit,
    });
};

exports.getApplicationForAdmin = async applicationId => {
    const application = await getApplication(applicationId);
    return {
        _id: application._id,
        applicantUserId: application.applicantUserId,
        applicant: application.applicant,
        restaurant: application.restaurant,
        documents: application.documents.map(document => ({
            _id: document._id,
            kind: document.kind,
            originalName: document.originalName,
            contentType: document.contentType,
            sizeBytes: document.sizeBytes,
            status: document.status,
            uploadedAt: document.uploadedAt,
        })),
        status: application.status,
        submittedAt: application.submittedAt,
        reviewedBy: application.reviewedBy,
        reviewedAt: application.reviewedAt,
        rejectionReason: application.rejectionReason,
        restaurantId: application.restaurantId,
        createdAt: application.createdAt,
    };
};

exports.createDocumentDownloadUrl = async (applicationId, documentId) => {
    const application = await getApplication(applicationId);
    const document = application.documents.find(
        item => item._id.toString() === documentId
    );

    if (!document || document.status !== "uploaded") {
        throw new AppError(404, "Application document not found");
    }

    return storage.createDownloadUrl(document.objectKey, document.originalName);
};

exports.approveApplication = async (applicationId, adminId) => {
    assertObjectId(applicationId);
    const mongoSession = await mongoose.startSession();
    let approvedApplication;
    let restaurant;
    let provisionedOwner;
    let ownerId = null;

    try {
        await mongoSession.withTransaction(async () => {
            const application = await getApplication(applicationId, mongoSession);
            if (application.status !== "pending") {
                throw new AppError(409, "Application has already been reviewed");
            }

            const existingAuth = await userAuthRepo.getUserAuthByEmail(
                application.applicant.email,
                mongoSession
            );
            let owner;
            let ownerWasAlreadyActive = false;

            if (existingAuth) {
                if (
                    !application.applicantUserId ||
                    existingAuth.userId.toString() !== application.applicantUserId.toString()
                ) {
                    throw new AppError(
                        409,
                        "Applicant email belongs to an existing account; submit while signed in"
                    );
                }

                const existingUser = await userRepo.getUser(
                    existingAuth.userId,
                    null,
                    mongoSession
                );
                if (
                    !existingUser ||
                    existingUser.role !== "customer" ||
                    existingUser.accountStatus !== "active" ||
                    existingUser.isDeleted
                ) {
                    throw new AppError(409, "Applicant account is not eligible for approval");
                }

                owner = await userRepo.updateUser(
                    {
                        _id: existingUser._id,
                        role: "customer",
                        accountStatus: "active",
                        isDeleted: false,
                    },
                    { $set: { role: "owner" } },
                    mongoSession
                );
                if (!owner) throw new AppError(409, "Applicant account changed during approval");
                ownerId = owner._id;
                ownerWasAlreadyActive = true;
            } else {
                if (application.applicantUserId) {
                    throw new AppError(409, "Applicant account authentication data is unavailable");
                }

                provisionedOwner = await authService.provisionPendingOwner(
                    {
                        firstName: application.applicant.firstName,
                        lastName: application.applicant.lastName,
                        email: application.applicant.email,
                    },
                    mongoSession
                );
                owner = provisionedOwner.user;
                ownerId = owner._id;
            }

            restaurant = await restaurantRepo.createRestaurant(
                {
                    applicationId: application._id,
                    ownerId: owner._id,
                    ...application.restaurant,
                    adminStatus: "active",
                    isOpen: false,
                    isPublic: ownerWasAlreadyActive,
                },
                mongoSession
            );

            approvedApplication = await applicationRepo.updateApplication(
                {
                    _id: application._id,
                    status: "pending",
                },
                {
                    $set: {
                        status: "approved",
                        reviewedBy: adminId,
                        reviewedAt: new Date(),
                        restaurantId: restaurant._id,
                    },
                    $unset: {
                        openApplicantEmail: 1,
                        draftTokenHash: 1,
                        draftExpiresAt: 1,
                    },
                },
                mongoSession
            );

            if (!approvedApplication) {
                throw new AppError(409, "Application has already been reviewed");
            }
        });
    } catch (error) {
        if (error.code === 11000) {
            throw new AppError(409, "Application or applicant account already exists");
        }
        throw error;
    } finally {
        await mongoSession.endSession();
    }

    let activationEmailStatus = "not_required";
    if (provisionedOwner) {
        try {
            await authService.sendOwnerActivationEmail(
                approvedApplication.applicant.email,
                provisionedOwner.activationToken
            );
            activationEmailStatus = "sent";
        } catch (error) {
            await userAuthRepo.updateUserAuth(
                {
                    userId: provisionedOwner.user._id,
                    activationTokenHash: provisionedOwner.activationTokenHash,
                },
                {
                    $unset: {
                        activationTokenHash: 1,
                        activationTokenExpiresAt: 1,
                    },
                }
            );
            console.error("Owner activation email delivery failed", error.message);
            activationEmailStatus = "retry_required";
        }
    }

    if (ownerId) {
        emitNotification({
            recipientUserId: ownerId.toString(),
            type: "application_approved",
            title: "Application approved",
            message: `Your restaurant application for "${approvedApplication.restaurant.name}" was approved.`,
            refType: "restaurant_application",
            refId: approvedApplication._id.toString(),
        });
    }

    return {
        application: approvedApplication,
        restaurant,
        activationEmailStatus,
    };
};

exports.rejectApplication = async (applicationId, adminId, reason) => {
    assertObjectId(applicationId);
    const rejected = await applicationRepo.updateApplication(
        {
            _id: applicationId,
            status: "pending",
        },
        {
            $set: {
                status: "rejected",
                reviewedBy: adminId,
                reviewedAt: new Date(),
                rejectionReason: reason.trim(),
            },
            $unset: {
                openApplicantEmail: 1,
                draftTokenHash: 1,
                draftExpiresAt: 1,
            },
        }
    );

    if (!rejected) throw new AppError(409, "Application has already been reviewed");

    if (rejected.applicantUserId) {
        emitNotification({
            recipientUserId: rejected.applicantUserId.toString(),
            type: "application_rejected",
            title: "Application rejected",
            message: `Your restaurant application was rejected. Reason: ${reason.trim()}`,
            refType: "restaurant_application",
            refId: rejected._id.toString(),
        });
    }

    return rejected;
};
