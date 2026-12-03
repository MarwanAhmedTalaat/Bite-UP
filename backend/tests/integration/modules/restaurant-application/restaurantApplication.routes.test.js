jest.mock("../../../../src/modules/user/user.repository", () => ({
    getUser: jest.fn(),
}));
jest.mock("../../../../src/modules/session/session.service.js", () => ({
    isAccessSessionActive: jest.fn(),
}));
jest.mock("../../../../src/core/utils/token", () => ({
    verifyAccessToken: jest.fn(),
}));
jest.mock(
    "../../../../src/modules/restaurant-application/restaurantApplication.service"
);

const request = require("supertest");
const app = require("../../../../src/app");
const service = require(
    "../../../../src/modules/restaurant-application/restaurantApplication.service"
);
const userRepo = require("../../../../src/modules/user/user.repository");
const sessionService = require("../../../../src/modules/session/session.service.js");
const token = require("../../../../src/core/utils/token");

describe("Restaurant Application Routes", () => {
    const customer = {
        _id: "customer-1",
        role: "customer",
        accountStatus: "active",
        isDeleted: false,
    };
    const admin = {
        _id: "admin-1",
        role: "admin",
        accountStatus: "active",
        isDeleted: false,
    };
    const draftBody = {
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
                kind: "business_document",
                originalName: "business.pdf",
                contentType: "application/pdf",
                sizeBytes: 1024,
            },
            {
                kind: "owner_identity_document",
                originalName: "identity.pdf",
                contentType: "application/pdf",
                sizeBytes: 2048,
            },
        ],
    };

    beforeEach(() => {
        jest.clearAllMocks();
        token.verifyAccessToken.mockReturnValue({
            userId: customer._id,
            sessionId: "session-1",
        });
        userRepo.getUser.mockResolvedValue(customer);
        sessionService.isAccessSessionActive.mockResolvedValue(true);
    });

    it("should create a guest draft and return its claim token", async () => {
        const result = {
            applicationId: "64b000000000000000000001",
            draftToken: "one-time-draft-token",
        };
        service.createGuestDraft.mockResolvedValue(result);

        const response = await request(app)
            .post("/api/restaurant-applications")
            .send(draftBody);

        expect(response.status).toBe(201);
        expect(response.body).toEqual({ success: true, data: result });
        expect(service.createGuestDraft).toHaveBeenCalledWith(draftBody);
    });

    it("should reject invalid guest application data before creating a draft", async () => {
        const response = await request(app)
            .post("/api/restaurant-applications")
            .send({
                ...draftBody,
                restaurant: {
                    ...draftBody.restaurant,
                    address: {
                        ...draftBody.restaurant.address,
                        city: "Alexandria",
                    },
                },
                role: "admin",
            });

        expect(response.status).toBe(400);
        expect(service.createGuestDraft).not.toHaveBeenCalled();
    });

    it("should require Bearer authentication for the authenticated applicant flow", async () => {
        const response = await request(app)
            .post("/api/restaurant-applications/mine")
            .send(draftBody);

        expect(response.status).toBe(401);
        expect(service.createAuthenticatedDraft).not.toHaveBeenCalled();
    });

    it("should create an authenticated applicant draft using the current user", async () => {
        service.createAuthenticatedDraft.mockResolvedValue({
            applicationId: "64b000000000000000000001",
        });

        const response = await request(app)
            .post("/api/restaurant-applications/mine")
            .set("Authorization", "Bearer valid-token")
            .send(draftBody);

        expect(response.status).toBe(201);
        expect(service.createAuthenticatedDraft).toHaveBeenCalledWith(
            customer,
            draftBody
        );
    });

    it("should pass the guest draft token to upload authorization", async () => {
        service.createDocumentUploadUrl.mockResolvedValue({
            url: "https://s3.example.test/upload",
            expiresIn: 300,
        });

        const response = await request(app)
            .post(
                "/api/restaurant-applications/64b000000000000000000001/uploads/64b000000000000000000002/presign"
            )
            .set("X-Application-Draft-Token", "draft-capability")
            .send({});

        expect(response.status).toBe(200);
        expect(service.createDocumentUploadUrl).toHaveBeenCalledWith(
            "64b000000000000000000001",
            "64b000000000000000000002",
            { user: null, draftToken: "draft-capability" }
        );
    });

    it("should restrict application review and approval to admins", async () => {
        const forbidden = await request(app)
            .get("/api/restaurant-applications/admin")
            .set("Authorization", "Bearer valid-token");

        expect(forbidden.status).toBe(403);
        expect(service.listApplications).not.toHaveBeenCalled();

        token.verifyAccessToken.mockReturnValue({
            userId: admin._id,
            sessionId: "admin-session",
        });
        userRepo.getUser.mockResolvedValue(admin);

        service.approveApplication.mockResolvedValue({
            application: { status: "approved" },
            restaurant: { isOpen: false },
            activationEmailStatus: "sent",
        });

        const approved = await request(app)
            .post("/api/restaurant-applications/admin/64b000000000000000000001/approve")
            .set("Authorization", "Bearer admin-token");

        expect(approved.status).toBe(200);
        expect(service.approveApplication).toHaveBeenCalledWith(
            "64b000000000000000000001",
            admin._id
        );
    });

    it("should validate rejection reasons before calling the service", async () => {
        token.verifyAccessToken.mockReturnValue({
            userId: admin._id,
            sessionId: "admin-session",
        });
        userRepo.getUser.mockResolvedValue(admin);

        const response = await request(app)
            .post("/api/restaurant-applications/admin/64b000000000000000000001/reject")
            .set("Authorization", "Bearer admin-token")
            .send({ reason: "", role: "owner" });

        expect(response.status).toBe(400);
        expect(service.rejectApplication).not.toHaveBeenCalled();
    });
});
