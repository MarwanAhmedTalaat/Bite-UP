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
const storage = require("../../../../src/core/storage/s3Storage");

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
jest.mock("../../../../src/core/storage/s3Storage", () => ({
    createUploadUrl: jest.fn(),
    createDownloadUrl: jest.fn(),
    headObject: jest.fn(),
    getObjectPrefix: jest.fn(),
    deleteObjects: jest.fn(),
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
});
