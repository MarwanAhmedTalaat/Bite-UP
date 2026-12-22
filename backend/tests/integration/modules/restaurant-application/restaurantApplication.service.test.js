const crypto = require("crypto");
const mongoose = require("mongoose");

const service = require(
    "../../../../src/modules/restaurant-application/restaurantApplication.service"
);
const applicationRepo = require(
    "../../../../src/modules/restaurant-application/restaurantApplication.repository"
);
const userAuthRepo = require("../../../../src/modules/auth/userAuth.repository");
const userRepo = require("../../../../src/modules/user/user.repository");
const restaurantRepo = require("../../../../src/modules/restaurant/restaurant.repository");
const authService = require("../../../../src/modules/auth/auth.service");
const storage = require("../../../../src/core/storage/privateStorage");
const { emitNotification } = require("../../../../src/modules/notification/notification.service");

jest.mock(
    "../../../../src/modules/restaurant-application/restaurantApplication.repository",
    () => ({
        createApplication: jest.fn(),
        getApplicationById: jest.fn(),
        getApplicationsByUser: jest.fn(),
        listApplications: jest.fn(),
        updateApplication: jest.fn(),
        deleteApplication: jest.fn(),
        getExpiredDrafts: jest.fn(),
    }),
    { virtual: true }
);
jest.mock("../../../../src/modules/auth/userAuth.repository");
jest.mock("../../../../src/modules/user/user.repository");
jest.mock("../../../../src/modules/restaurant/restaurant.repository", () => ({
    createRestaurant: jest.fn(),
    makeOwnerRestaurantsPublic: jest.fn(),
}));
jest.mock("../../../../src/modules/auth/auth.service", () => ({
    provisionPendingOwner: jest.fn(),
    sendOwnerActivationEmail: jest.fn(),
}));
jest.mock("../../../../src/core/storage/privateStorage", () => ({
    createUploadUrl: jest.fn(),
    createDownloadUrl: jest.fn(),
    headObject: jest.fn(),
    getObjectPrefix: jest.fn(),
    deleteObjects: jest.fn(),
}));
jest.mock("../../../../src/modules/notification/notification.service", () => ({
    emitNotification: jest.fn(),
}));

describe("Restaurant Application Service", () => {
    const applicationId = new mongoose.Types.ObjectId();
    const documentId = new mongoose.Types.ObjectId();
    let mongoSession;

    const applicationData = () => ({
        applicant: {
            firstName: "Mona",
            lastName: "Hassan",
            email: "mona@example.test",
            phone: "+201012345678",
        },
        restaurant: {
            name: "Nubaria Grill",
            description: "Local grilled food",
            contactPhone: "+201012345679",
            address: {
                city: "New Nubaria City",
                district: "Central",
                street: "Market Road",
            },
        },
        documents: [
            {
                _id: documentId,
                kind: "business_document",
                objectKey: `restaurant-application-drafts/${applicationId}/${documentId}`,
                originalName: "business.pdf",
                contentType: "application/pdf",
                sizeBytes: 1024,
                status: "pending_upload",
            },
            {
                _id: new mongoose.Types.ObjectId(),
                kind: "owner_identity_document",
                objectKey: `restaurant-application-drafts/${applicationId}/identity`,
                originalName: "identity.pdf",
                contentType: "application/pdf",
                sizeBytes: 2048,
                status: "pending_upload",
            },
        ],
    });

    const makeApplication = (overrides = {}) => ({
        _id: applicationId,
        ...applicationData(),
        status: "draft",
        openApplicantEmail: "mona@example.test",
        draftTokenHash: crypto.createHash("sha256").update("claim-token").digest("hex"),
        draftExpiresAt: new Date(Date.now() + 60_000),
        applicantUserId: null,
        ...overrides,
    });

    beforeEach(() => {
        jest.clearAllMocks();
        mongoSession = {
            withTransaction: jest.fn(callback => callback()),
            endSession: jest.fn().mockResolvedValue(undefined),
        };
        jest.spyOn(mongoose, "startSession").mockResolvedValue(mongoSession);
        applicationRepo.createApplication.mockImplementation(async data => ({
            _id: applicationId,
            ...data,
        }));
        userAuthRepo.getUserAuthByEmail.mockResolvedValue(null);
        userRepo.getUser.mockResolvedValue(null);
        applicationRepo.updateApplication.mockImplementation(async (filter, update) => ({
            ...makeApplication(),
            ...update.$set,
        }));
        restaurantRepo.createRestaurant.mockImplementation(async data => ({
            _id: new mongoose.Types.ObjectId(),
            ...data,
        }));
        authService.provisionPendingOwner.mockResolvedValue({
            user: {
                _id: new mongoose.Types.ObjectId(),
                role: "owner",
                accountStatus: "pending_activation",
            },
            activationToken: "private-activation-token",
            activationTokenHash: "activation-token-hash",
        });
        authService.sendOwnerActivationEmail.mockResolvedValue(undefined);
        storage.createUploadUrl.mockResolvedValue({
            url: "https://s3.example.test/upload",
            expiresIn: 300,
            headers: { "Content-Type": "application/pdf" },
        });
        storage.headObject.mockImplementation(async key => ({
            ContentLength: key.endsWith("/identity") ? 2048 : 1024,
            ContentType: "application/pdf",
        }));
        storage.getObjectPrefix.mockResolvedValue(Buffer.from("%PDF-1.7"));
        storage.createDownloadUrl.mockResolvedValue("https://s3.example.test/download");
        storage.deleteObjects.mockResolvedValue({ deletedCount: 2 });
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it("should create a guest draft with only a hashed claim token", async () => {
        const result = await service.createGuestDraft(applicationData());
        const persistedData = applicationRepo.createApplication.mock.calls[0][0];

        expect(result).toMatchObject({
            applicationId: persistedData._id.toString(),
            draftToken: expect.any(String),
        });
        expect(persistedData).toMatchObject({
            status: "draft",
            applicantUserId: null,
            openApplicantEmail: "mona@example.test",
        });
        expect(persistedData.draftTokenHash).not.toBe(result.draftToken);
        expect(persistedData.documents[0].objectKey).toContain(
            "restaurant-application-drafts/"
        );
    });

    it("should prevent a guest from claiming an existing account's email", async () => {
        userAuthRepo.getUserAuthByEmail.mockResolvedValue({ userId: "user-1" });

        await expect(
            service.createGuestDraft(applicationData())
        ).rejects.toMatchObject({ status: 409 });

        expect(applicationRepo.createApplication).not.toHaveBeenCalled();
    });

    it("should issue an upload URL only to the draft applicant", async () => {
        applicationRepo.getApplicationById.mockResolvedValue(makeApplication());

        const result = await service.createDocumentUploadUrl(
            applicationId.toString(),
            documentId.toString(),
            { draftToken: "claim-token" }
        );

        expect(storage.createUploadUrl).toHaveBeenCalledWith(
            expect.objectContaining({
                key: expect.stringContaining(documentId.toString()),
                contentType: "application/pdf",
                contentLength: 1024,
            })
        );
        expect(result.url).toBe("https://s3.example.test/upload");
    });

    it("should submit only after required documents exist in S3 with expected metadata", async () => {
        applicationRepo.getApplicationById.mockResolvedValue(makeApplication());

        const result = await service.submitApplication(
            applicationId.toString(),
            { draftToken: "claim-token" }
        );

        expect(storage.headObject).toHaveBeenCalledTimes(2);
        expect(applicationRepo.updateApplication).toHaveBeenCalledWith(
            expect.objectContaining({
                _id: applicationId,
                status: "draft",
            }),
            expect.objectContaining({
                $set: expect.objectContaining({
                    status: "pending",
                    submittedAt: expect.any(Date),
                }),
                $unset: expect.objectContaining({
                    draftTokenHash: 1,
                    draftExpiresAt: 1,
                }),
            })
        );
        expect(result.status).toBe("pending");
    });

    it("should reject submitting a draft when required documents are missing", async () => {
        applicationRepo.getApplicationById.mockResolvedValue(
            makeApplication({
                documents: [applicationData().documents[0]],
            })
        );

        await expect(
            service.submitApplication(applicationId.toString(), {
                draftToken: "claim-token",
            })
        ).rejects.toMatchObject({ status: 400 });
        expect(storage.headObject).not.toHaveBeenCalled();
    });

    it("should reject a file whose content signature does not match its declared type", async () => {
        applicationRepo.getApplicationById.mockResolvedValue(makeApplication());
        storage.getObjectPrefix.mockResolvedValue(
            Buffer.from("<html>not a PDF")
        );

        await expect(
            service.submitApplication(applicationId.toString(), {
                draftToken: "claim-token",
            })
        ).rejects.toMatchObject({ status: 400 });
        expect(applicationRepo.updateApplication).not.toHaveBeenCalled();
    });

    it("should atomically approve a guest application and provision a pending owner", async () => {
        const pendingApplication = makeApplication({
            status: "pending",
            applicantUserId: null,
        });
        applicationRepo.getApplicationById.mockResolvedValue(pendingApplication);
        applicationRepo.updateApplication.mockResolvedValue({
            ...pendingApplication,
            status: "approved",
        });

        const result = await service.approveApplication(
            applicationId.toString(),
            "admin-1"
        );

        expect(mongoSession.withTransaction).toHaveBeenCalled();
        expect(authService.provisionPendingOwner).toHaveBeenCalledWith(
            expect.objectContaining({
                firstName: "Mona",
                lastName: "Hassan",
                email: "mona@example.test",
            }),
            mongoSession
        );
        expect(restaurantRepo.createRestaurant).toHaveBeenCalledWith(
            expect.objectContaining({
                ownerId: expect.any(mongoose.Types.ObjectId),
                applicationId,
                adminStatus: "active",
                isOpen: false,
                isPublic: false,
            }),
            mongoSession
        );
        expect(authService.sendOwnerActivationEmail).toHaveBeenCalledWith(
            "mona@example.test",
            "private-activation-token"
        );
        expect(JSON.stringify(result)).not.toContain("private-activation-token");
        expect(mongoSession.endSession).toHaveBeenCalled();
        expect(emitNotification).toHaveBeenCalledWith(
            expect.objectContaining({
                recipientUserId: result.restaurant.ownerId.toString(),
                type: "application_approved",
                refType: "restaurant_application",
                refId: applicationId.toString(),
            })
        );
    });

    it("should upgrade the authenticated customer applicant without sending activation mail", async () => {
        const applicantUserId = new mongoose.Types.ObjectId();
        const applicant = makeApplication({
            status: "pending",
            applicantUserId,
        });
        applicationRepo.getApplicationById.mockResolvedValue(applicant);
        userAuthRepo.getUserAuthByEmail.mockResolvedValue({
            userId: applicantUserId,
        });
        userRepo.getUser.mockResolvedValue({
            _id: applicantUserId,
            role: "customer",
            accountStatus: "active",
            isDeleted: false,
        });
        userRepo.updateUser.mockResolvedValue({
            _id: applicantUserId,
            role: "owner",
            accountStatus: "active",
        });

        await service.approveApplication(applicationId.toString(), "admin-1");

        expect(userRepo.updateUser).toHaveBeenCalledWith(
            expect.objectContaining({
                _id: applicantUserId,
                role: "customer",
                accountStatus: "active",
            }),
            { $set: { role: "owner" } },
            mongoSession
        );
        expect(restaurantRepo.createRestaurant).toHaveBeenCalledWith(
            expect.objectContaining({ isOpen: false, isPublic: true }),
            mongoSession
        );
        expect(authService.provisionPendingOwner).not.toHaveBeenCalled();
        expect(authService.sendOwnerActivationEmail).not.toHaveBeenCalled();
        expect(emitNotification).toHaveBeenCalledWith(
            expect.objectContaining({
                recipientUserId: applicantUserId.toString(),
                type: "application_approved",
            })
        );
    });

    it("should reject an application only once and preserve the reason", async () => {
        const pendingApplication = makeApplication({ status: "pending" });
        applicationRepo.updateApplication.mockResolvedValue({
            ...pendingApplication,
            status: "rejected",
            rejectionReason: "Required document is unreadable",
        });

        await service.rejectApplication(
            applicationId.toString(),
            "admin-1",
            "Required document is unreadable"
        );

        expect(applicationRepo.updateApplication).toHaveBeenCalledWith(
            expect.objectContaining({
                _id: applicationId.toString(),
                status: "pending",
            }),
            expect.objectContaining({
                $set: expect.objectContaining({
                    status: "rejected",
                    reviewedBy: "admin-1",
                    rejectionReason: "Required document is unreadable",
                }),
                $unset: expect.objectContaining({ openApplicantEmail: 1 }),
            })
        );
        expect(emitNotification).not.toHaveBeenCalled();
    });

    it("should notify the applicant after rejecting a signed-in application", async () => {
        const applicantUserId = new mongoose.Types.ObjectId();
        applicationRepo.updateApplication.mockResolvedValue({
            ...makeApplication({ status: "pending", applicantUserId }),
            status: "rejected",
        });

        await service.rejectApplication(
            applicationId.toString(),
            "admin-1",
            "Required document is unreadable"
        );

        expect(emitNotification).toHaveBeenCalledWith(
            expect.objectContaining({
                recipientUserId: applicantUserId.toString(),
                type: "application_rejected",
                message: expect.stringContaining("Required document is unreadable"),
                refType: "restaurant_application",
                refId: applicationId.toString(),
            })
        );
    });

    it("should delete draft S3 objects before deleting its application record", async () => {
        const draft = makeApplication();
        applicationRepo.getApplicationById.mockResolvedValue(draft);
        applicationRepo.updateApplication.mockResolvedValue({
            ...draft,
            status: "deleting",
        });
        applicationRepo.deleteApplication.mockResolvedValue(draft);

        await service.deleteDraft(
            applicationId.toString(),
            { draftToken: "claim-token" }
        );

        expect(storage.deleteObjects).toHaveBeenCalledWith(
            draft.documents.map(document => document.objectKey)
        );
        expect(applicationRepo.deleteApplication).toHaveBeenCalledWith(
            expect.objectContaining({
                _id: applicationId,
                status: "deleting",
            })
        );
    });

    it("should reject invalid application ids and missing applications", async () => {
        await expect(
            service.getApplicationForAdmin("not-an-object-id")
        ).rejects.toMatchObject({ status: 400, message: "Invalid application id" });

        applicationRepo.getApplicationById.mockResolvedValue(null);
        await expect(
            service.getApplicationForAdmin(applicationId.toString())
        ).rejects.toMatchObject({ status: 404, message: "Restaurant application not found" });
    });

    it("should validate authenticated draft user status, email ownership, uploads, and duplicate open applications", async () => {
        await expect(
            service.createAuthenticatedDraft(
                { _id: "user-1", accountStatus: "suspended", isDeleted: false },
                applicationData()
            )
        ).rejects.toMatchObject({ status: 403 });

        await expect(
            service.createAuthenticatedDraft(
                { _id: "user-1", accountStatus: "active", isDeleted: true },
                applicationData()
            )
        ).rejects.toMatchObject({ status: 403 });

        const userId = new mongoose.Types.ObjectId();
        userAuthRepo.getUserAuthByEmail.mockResolvedValue(null);
        await expect(
            service.createAuthenticatedDraft(
                { _id: userId, accountStatus: "active", isDeleted: false },
                applicationData()
            )
        ).rejects.toMatchObject({ status: 400 });

        userAuthRepo.getUserAuthByEmail.mockResolvedValue({ userId });
        const invalidUploadCount = applicationData();
        invalidUploadCount.documents = [invalidUploadCount.documents[0]];
        await expect(
            service.createAuthenticatedDraft(
                { _id: userId, accountStatus: "active", isDeleted: false },
                invalidUploadCount
            )
        ).rejects.toMatchObject({ status: 400 });

        const badKind = applicationData();
        badKind.documents[0].kind = "unknown";
        await expect(
            service.createAuthenticatedDraft(
                { _id: userId, accountStatus: "active", isDeleted: false },
                badKind
            )
        ).rejects.toMatchObject({ status: 400 });

        const badSize = applicationData();
        badSize.documents[0].sizeBytes = 0;
        await expect(
            service.createAuthenticatedDraft(
                { _id: userId, accountStatus: "active", isDeleted: false },
                badSize
            )
        ).rejects.toMatchObject({ status: 400 });

        const badPhotoType = applicationData();
        badPhotoType.documents.push({
            kind: "restaurant_photo",
            originalName: "photo.pdf",
            contentType: "application/pdf",
            sizeBytes: 1024,
        });
        await expect(
            service.createAuthenticatedDraft(
                { _id: userId, accountStatus: "active", isDeleted: false },
                badPhotoType
            )
        ).rejects.toMatchObject({ status: 400 });

        const badFilename = applicationData();
        badFilename.documents[0].originalName = "\x00\x01  ";
        await expect(
            service.createAuthenticatedDraft(
                { _id: userId, accountStatus: "active", isDeleted: false },
                badFilename
            )
        ).rejects.toMatchObject({ status: 400 });

        applicationRepo.createApplication.mockRejectedValueOnce({ code: 11000 });
        await expect(
            service.createAuthenticatedDraft(
                { _id: userId, accountStatus: "active", isDeleted: false },
                applicationData()
            )
        ).rejects.toMatchObject({ status: 409 });

        const dbFailure = new Error("storage failure");
        applicationRepo.createApplication.mockRejectedValueOnce(dbFailure);
        await expect(
            service.createAuthenticatedDraft(
                { _id: userId, accountStatus: "active", isDeleted: false },
                applicationData()
            )
        ).rejects.toBe(dbFailure);
    });

    it("should enforce draft status, expiry, ownership, and token checks on draft operations", async () => {
        applicationRepo.getApplicationById.mockResolvedValue(
            makeApplication({ status: "pending" })
        );
        await expect(
            service.createDocumentUploadUrl(applicationId.toString(), documentId.toString(), {
                draftToken: "claim-token",
            })
        ).rejects.toMatchObject({ status: 409 });

        applicationRepo.getApplicationById.mockResolvedValue(
            makeApplication({ draftExpiresAt: new Date(Date.now() - 1000) })
        );
        await expect(
            service.createDocumentUploadUrl(applicationId.toString(), documentId.toString(), {
                draftToken: "claim-token",
            })
        ).rejects.toMatchObject({ status: 410 });

        const ownerId = new mongoose.Types.ObjectId();
        applicationRepo.getApplicationById.mockResolvedValue(
            makeApplication({ applicantUserId: ownerId, draftTokenHash: undefined })
        );
        await expect(
            service.createDocumentUploadUrl(applicationId.toString(), documentId.toString(), {
                user: { _id: new mongoose.Types.ObjectId() },
            })
        ).rejects.toMatchObject({ status: 404 });

        await expect(
            service.createDocumentUploadUrl(applicationId.toString(), documentId.toString(), {
                user: { _id: ownerId },
            })
        ).resolves.toMatchObject({ url: "https://s3.example.test/upload" });

        applicationRepo.getApplicationById.mockResolvedValue(makeApplication());
        await expect(
            service.createDocumentUploadUrl(applicationId.toString(), documentId.toString(), {
                user: { _id: ownerId },
                draftToken: "claim-token",
            })
        ).rejects.toMatchObject({ status: 403 });

        await expect(
            service.createDocumentUploadUrl(applicationId.toString(), documentId.toString(), {
                draftToken: undefined,
            })
        ).rejects.toMatchObject({ status: 403 });

        await expect(
            service.createDocumentUploadUrl(
                applicationId.toString(),
                new mongoose.Types.ObjectId().toString(),
                { draftToken: "claim-token" }
            )
        ).rejects.toMatchObject({ status: 404 });

        const uploadedDraft = makeApplication();
        uploadedDraft.documents[0].status = "uploaded";
        applicationRepo.getApplicationById.mockResolvedValue(uploadedDraft);
        await expect(
            service.createDocumentUploadUrl(applicationId.toString(), documentId.toString(), {
                draftToken: "claim-token",
            })
        ).rejects.toMatchObject({ status: 409 });
    });

    it("should validate image signatures, metadata mismatches, and atomic submit conflicts", async () => {
        const jpegId = new mongoose.Types.ObjectId();
        const pngId = new mongoose.Types.ObjectId();
        const ownerId = new mongoose.Types.ObjectId();
        const imageDraft = makeApplication({
            applicantUserId: ownerId,
            documents: [
                {
                    _id: jpegId,
                    kind: "business_document",
                    objectKey: `restaurant-application-drafts/${applicationId}/${jpegId}`,
                    originalName: "doc.jpg",
                    contentType: "image/jpeg",
                    sizeBytes: 1024,
                    status: "pending_upload",
                },
                {
                    _id: pngId,
                    kind: "owner_identity_document",
                    objectKey: `restaurant-application-drafts/${applicationId}/${pngId}`,
                    originalName: "id.png",
                    contentType: "image/png",
                    sizeBytes: 2048,
                    status: "pending_upload",
                },
            ],
        });
        applicationRepo.getApplicationById.mockResolvedValue(imageDraft);
        storage.headObject.mockImplementation(async key => ({
            ContentLength: key.endsWith(`/${pngId}`) ? 2048 : 1024,
            ContentType: key.endsWith(`/${pngId}`) ? "image/png" : "image/jpeg",
        }));
        storage.getObjectPrefix.mockImplementation(async key =>
            key.endsWith(`/${pngId}`)
                ? Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
                : Buffer.from([0xff, 0xd8, 0xff, 0xe0])
        );

        await expect(
            service.submitApplication(applicationId.toString(), { user: { _id: ownerId } })
        ).resolves.toMatchObject({ status: "pending" });

        storage.headObject.mockResolvedValueOnce({
            ContentLength: 999,
            ContentType: "image/jpeg",
        });
        await expect(
            service.submitApplication(applicationId.toString(), { user: { _id: ownerId } })
        ).rejects.toMatchObject({ status: 400 });

        storage.getObjectPrefix.mockResolvedValueOnce(Buffer.from([0x00, 0x01, 0x02]));
        await expect(
            service.submitApplication(applicationId.toString(), { user: { _id: ownerId } })
        ).rejects.toMatchObject({ status: 400 });

        storage.getObjectPrefix
            .mockResolvedValueOnce(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))
            .mockResolvedValueOnce(Buffer.from([0x00, 0x00, 0x00, 0x00]));
        await expect(
            service.submitApplication(applicationId.toString(), { user: { _id: ownerId } })
        ).rejects.toMatchObject({ status: 400 });

        imageDraft.documents[0].contentType = "text/plain";
        storage.headObject.mockResolvedValueOnce({
            ContentLength: 1024,
            ContentType: "text/plain",
        });
        await expect(
            service.submitApplication(applicationId.toString(), { user: { _id: ownerId } })
        ).rejects.toMatchObject({ status: 400 });

        imageDraft.documents[0].contentType = "image/jpeg";
        storage.getObjectPrefix.mockImplementation(async key =>
            key.endsWith(`/${pngId}`)
                ? Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
                : Buffer.from([0xff, 0xd8, 0xff, 0xe0])
        );
        applicationRepo.updateApplication.mockResolvedValueOnce(null);
        await expect(
            service.submitApplication(applicationId.toString(), { user: { _id: ownerId } })
        ).rejects.toMatchObject({ status: 409 });
    });

    it("should handle deleteDraft state conflicts and cleanupExpiredDrafts", async () => {
        const ownerId = new mongoose.Types.ObjectId();
        const deletingDraft = makeApplication({
            applicantUserId: ownerId,
            status: "deleting",
        });
        applicationRepo.getApplicationById.mockResolvedValue(deletingDraft);
        applicationRepo.deleteApplication.mockResolvedValueOnce(deletingDraft);

        await expect(
            service.deleteDraft(applicationId.toString(), { user: { _id: ownerId } })
        ).resolves.toEqual({ message: "Application draft deleted successfully" });
        expect(applicationRepo.updateApplication).not.toHaveBeenCalled();

        applicationRepo.getApplicationById.mockResolvedValue(makeApplication());
        applicationRepo.updateApplication.mockResolvedValueOnce(null);
        await expect(
            service.deleteDraft(applicationId.toString(), { draftToken: "claim-token" })
        ).rejects.toMatchObject({ status: 409 });

        applicationRepo.updateApplication.mockResolvedValueOnce(
            makeApplication({ status: "deleting" })
        );
        applicationRepo.deleteApplication.mockResolvedValueOnce(null);
        await expect(
            service.deleteDraft(applicationId.toString(), { draftToken: "claim-token" })
        ).rejects.toMatchObject({ status: 409 });

        const ownerDraft = makeApplication({ applicantUserId: ownerId, status: "draft" });
        applicationRepo.getApplicationById.mockResolvedValueOnce(ownerDraft);
        applicationRepo.updateApplication.mockResolvedValueOnce({
            ...ownerDraft,
            status: "deleting",
        });
        applicationRepo.deleteApplication.mockResolvedValueOnce(ownerDraft);
        await expect(
            service.deleteDraft(applicationId.toString(), { user: { _id: ownerId } })
        ).resolves.toEqual({ message: "Application draft deleted successfully" });

        applicationRepo.getExpiredDrafts.mockResolvedValueOnce([]);
        await expect(service.cleanupExpiredDrafts()).resolves.toEqual({ deletedCount: 0 });

        const expiredDraft1 = makeApplication({ _id: new mongoose.Types.ObjectId(), status: "draft" });
        const expiredDraft2 = makeApplication({ _id: new mongoose.Types.ObjectId(), status: "draft" });
        const expiredDeleting = makeApplication({
            _id: new mongoose.Types.ObjectId(),
            status: "deleting",
        });
        applicationRepo.getExpiredDrafts.mockResolvedValue([
            expiredDraft1,
            expiredDraft2,
            expiredDeleting,
        ]);
        applicationRepo.updateApplication
            .mockResolvedValueOnce({ ...expiredDraft1, status: "deleting" })
            .mockResolvedValueOnce(null);
        applicationRepo.deleteApplication
            .mockResolvedValueOnce(expiredDraft1)
            .mockResolvedValueOnce(null);

        const cleanupResult = await service.cleanupExpiredDrafts(new Date(), 50);
        expect(cleanupResult).toEqual({ deletedCount: 1 });
    });

    it("should support applicant and admin read/download queries", async () => {
        applicationRepo.getApplicationsByUser.mockResolvedValue([{ _id: applicationId }]);
        await expect(service.getMyApplications("user-1")).resolves.toEqual([
            { _id: applicationId },
        ]);

        applicationRepo.listApplications.mockResolvedValue([{ _id: applicationId }]);
        await expect(
            service.listApplications({ status: "pending", page: "2", limit: "10" })
        ).resolves.toEqual([{ _id: applicationId }]);
        expect(applicationRepo.listApplications).toHaveBeenCalledWith({
            status: "pending",
            skip: 10,
            limit: 10,
        });

        await expect(
            service.listApplications({ status: "invalid" })
        ).rejects.toMatchObject({ status: 400 });

        const stored = makeApplication({
            status: "pending",
            submittedAt: new Date("2026-01-01T00:00:00.000Z"),
            documents: [
                {
                    ...applicationData().documents[0],
                    status: "uploaded",
                    uploadedAt: new Date("2026-01-01T00:00:00.000Z"),
                },
            ],
        });
        applicationRepo.getApplicationById.mockResolvedValue(stored);

        const adminView = await service.getApplicationForAdmin(applicationId.toString());
        expect(adminView.documents[0].objectKey).toBeUndefined();
        expect(adminView.draftTokenHash).toBeUndefined();

        await expect(
            service.createDocumentDownloadUrl(applicationId.toString(), documentId.toString())
        ).resolves.toBe("https://s3.example.test/download");

        stored.documents[0].status = "pending_upload";
        await expect(
            service.createDocumentDownloadUrl(applicationId.toString(), documentId.toString())
        ).rejects.toMatchObject({ status: 404 });
    });

    it("should handle approval edge cases, conflicts, and activation email failures", async () => {
        applicationRepo.getApplicationById.mockResolvedValueOnce(
            makeApplication({ status: "approved" })
        );
        await expect(
            service.approveApplication(applicationId.toString(), "admin-1")
        ).rejects.toMatchObject({ status: 409 });

        applicationRepo.getApplicationById.mockResolvedValueOnce(
            makeApplication({ status: "pending", applicantUserId: null })
        );
        userAuthRepo.getUserAuthByEmail.mockResolvedValueOnce({
            userId: new mongoose.Types.ObjectId(),
        });
        await expect(
            service.approveApplication(applicationId.toString(), "admin-1")
        ).rejects.toMatchObject({ status: 409 });

        const applicantUserId = new mongoose.Types.ObjectId();
        applicationRepo.getApplicationById.mockResolvedValueOnce(
            makeApplication({ status: "pending", applicantUserId })
        );
        userAuthRepo.getUserAuthByEmail.mockResolvedValueOnce({ userId: applicantUserId });
        userRepo.getUser.mockResolvedValueOnce({
            _id: applicantUserId,
            role: "owner",
            accountStatus: "active",
            isDeleted: false,
        });
        await expect(
            service.approveApplication(applicationId.toString(), "admin-1")
        ).rejects.toMatchObject({ status: 409 });

        applicationRepo.getApplicationById.mockResolvedValueOnce(
            makeApplication({ status: "pending", applicantUserId })
        );
        userAuthRepo.getUserAuthByEmail.mockResolvedValueOnce({ userId: applicantUserId });
        userRepo.getUser.mockResolvedValueOnce({
            _id: applicantUserId,
            role: "customer",
            accountStatus: "active",
            isDeleted: false,
        });
        userRepo.updateUser.mockResolvedValueOnce(null);
        await expect(
            service.approveApplication(applicationId.toString(), "admin-1")
        ).rejects.toMatchObject({ status: 409 });

        applicationRepo.getApplicationById.mockResolvedValueOnce(
            makeApplication({ status: "pending", applicantUserId })
        );
        userAuthRepo.getUserAuthByEmail.mockResolvedValueOnce(null);
        await expect(
            service.approveApplication(applicationId.toString(), "admin-1")
        ).rejects.toMatchObject({ status: 409 });

        applicationRepo.getApplicationById.mockResolvedValueOnce(
            makeApplication({ status: "pending", applicantUserId: null })
        );
        userAuthRepo.getUserAuthByEmail.mockResolvedValueOnce(null);
        applicationRepo.updateApplication.mockResolvedValueOnce(null);
        await expect(
            service.approveApplication(applicationId.toString(), "admin-1")
        ).rejects.toMatchObject({ status: 409 });

        applicationRepo.getApplicationById.mockResolvedValueOnce(
            makeApplication({ status: "pending", applicantUserId: null })
        );
        userAuthRepo.getUserAuthByEmail.mockResolvedValueOnce(null);
        restaurantRepo.createRestaurant.mockRejectedValueOnce({ code: 11000 });
        await expect(
            service.approveApplication(applicationId.toString(), "admin-1")
        ).rejects.toMatchObject({ status: 409 });

        const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
        const pendingApp = makeApplication({ status: "pending", applicantUserId: null });
        applicationRepo.getApplicationById.mockResolvedValueOnce(pendingApp);
        userAuthRepo.getUserAuthByEmail.mockResolvedValueOnce(null);
        applicationRepo.updateApplication.mockResolvedValueOnce({
            ...pendingApp,
            status: "approved",
        });
        authService.sendOwnerActivationEmail.mockRejectedValueOnce(new Error("smtp down"));

        const retryResult = await service.approveApplication(applicationId.toString(), "admin-1");
        expect(retryResult.activationEmailStatus).toBe("retry_required");
        expect(userAuthRepo.updateUserAuth).toHaveBeenCalledWith(
            {
                userId: expect.any(mongoose.Types.ObjectId),
                activationTokenHash: "activation-token-hash",
            },
            {
                $unset: {
                    activationTokenHash: 1,
                    activationTokenExpiresAt: 1,
                },
            }
        );
        consoleErrorSpy.mockRestore();
    });

    it("should reject rejectApplication when the application is not pending", async () => {
        applicationRepo.updateApplication.mockResolvedValueOnce(null);
        await expect(
            service.rejectApplication(applicationId.toString(), "admin-1", "Incomplete")
        ).rejects.toMatchObject({
            status: 409,
            message: "Application has already been reviewed",
        });
    });
});
