
jest.mock("../../../../src/modules/user/user.repository", () => ({
    getUser: jest.fn(),
}));

jest.mock("../../../../src/modules/user/user.service", () => ({
    getUser: jest.fn(),
    getMyProfile: jest.fn(),
    getAllUsers: jest.fn(),
    updateMe: jest.fn(),
    updateUserByAdmin: jest.fn(),
    deleteUser: jest.fn(),
    createAvatarUploadUrl: jest.fn(),
}));

jest.mock("../../../../src/modules/session/session.service.js", () => ({
    isAccessSessionActive: jest.fn(),
}));

jest.mock("../../../../src/core/utils/token", () => ({
    verifyAccessToken: jest.fn(),
}));

const request = require("supertest");
const app = require("../../../../src/app");

const userRepo = require("../../../../src/modules/user/user.repository");
const userService = require("../../../../src/modules/user/user.service");
const sessionService = require("../../../../src/modules/session/session.service.js");
const token = require("../../../../src/core/utils/token");

describe("User Routes", () => {
    const customer = {
        _id: "customer-1",
        firstName: "Marwan",
        lastName: "Ahmed",
        role: "customer",
        accountStatus: "active",
        isDeleted: false,
    };

    const admin = {
        _id: "admin-1",
        firstName: "Admin",
        lastName: "User",
        role: "admin",
        accountStatus: "active",
        isDeleted: false,
    };

    beforeEach(() => {
        token.verifyAccessToken.mockReturnValue({
            userId: "customer-1",
            sessionId: "session-1",
        });
        userRepo.getUser.mockResolvedValue(customer);
        sessionService.isAccessSessionActive.mockResolvedValue(true);
    });

    afterEach(() => jest.clearAllMocks());

    describe("GET /api/users/profile", () => {
        it("should return only safe profile fields", async () => {
            const safeProfile = {
                _id: customer._id,
                firstName: customer.firstName,
                lastName: customer.lastName,
                avatar: null,
            };
            userService.getMyProfile.mockResolvedValue(safeProfile);

            const response = await request(app)
                .get("/api/users/profile")
                .set("Authorization", "Bearer valid-token");

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                status: "success",
                data: { user: safeProfile },
            });
            expect(response.body.data.user).not.toHaveProperty("role");
            expect(response.body.data.user).not.toHaveProperty("accountStatus");
            expect(response.body.data.user).not.toHaveProperty("isDeleted");
        });
    });

    describe("PATCH /api/users/profile", () => {
        it("should update the authenticated user's profile", async () => {
            const updatedUser = { ...customer, firstName: "Mohamed" };
            userService.updateMe.mockResolvedValue(updatedUser);

            const response = await request(app)
                .patch("/api/users/profile")
                .set("Authorization", "Bearer valid-token")
                .send({ firstName: "Mohamed" });

            expect(response.status).toBe(200);
            expect(userService.updateMe).toHaveBeenCalledWith(
                customer._id,
                { firstName: "Mohamed" }
            );
        });

        it("should reject invalid update data", async () => {
            const response = await request(app)
                .patch("/api/users/profile")
                .set("Authorization", "Bearer valid-token")
                .send({ role: "admin" });

            expect(response.status).toBe(400);
            expect(userService.updateMe).not.toHaveBeenCalled();
        });
    });

    describe("POST /api/users/profile/avatar/upload-url", () => {
        const uploadUrl = {
            url: "https://upload.example.test/signed",
            publicUrl: "https://media.example.test/avatars/user-1/photo.jpg",
            key: "avatars/user-1/photo.jpg",
            expiresIn: 300,
            headers: {
                "Content-Type": "image/jpeg",
                "If-None-Match": "*",
            },
        };

        it("should require authentication", async () => {
            const response = await request(app)
                .post("/api/users/profile/avatar/upload-url")
                .send({ contentType: "image/jpeg", sizeBytes: 2048 });

            expect(response.status).toBe(401);
            expect(userService.createAvatarUploadUrl).not.toHaveBeenCalled();
        });

        it("should return an avatar upload URL for the signed-in user", async () => {
            userService.createAvatarUploadUrl.mockResolvedValue(uploadUrl);

            const response = await request(app)
                .post("/api/users/profile/avatar/upload-url")
                .set("Authorization", "Bearer valid-token")
                .send({ contentType: "image/jpeg", sizeBytes: 2048 });

            expect(response.status).toBe(200);
            expect(response.body).toEqual({ status: "success", data: uploadUrl });
            expect(userService.createAvatarUploadUrl).toHaveBeenCalledWith(
                customer._id,
                { contentType: "image/jpeg", sizeBytes: 2048 }
            );
        });

        it("should reject unsupported image types, oversized files, and unknown fields", async () => {
            for (const body of [
                { contentType: "image/gif", sizeBytes: 2048 },
                { contentType: "application/pdf", sizeBytes: 2048 },
                { contentType: "image/png", sizeBytes: 0 },
                { contentType: "image/png", sizeBytes: 5 * 1024 * 1024 + 1 },
                { contentType: "image/png", sizeBytes: 2048, userId: "user-2" },
                { sizeBytes: 2048 },
            ]) {
                const response = await request(app)
                    .post("/api/users/profile/avatar/upload-url")
                    .set("Authorization", "Bearer valid-token")
                    .send(body);

                expect(response.status).toBe(400);
            }
            expect(userService.createAvatarUploadUrl).not.toHaveBeenCalled();
        });
    });

    describe("GET /api/users", () => {
        it("should reject non-admin users", async () => {
            const response = await request(app)
                .get("/api/users")
                .set("Authorization", "Bearer valid-token");

            expect(response.status).toBe(403);
        });

        it("should return paginated users for admin with the legacy envelope", async () => {
            token.verifyAccessToken.mockReturnValue({ userId: "admin-1" });
            userRepo.getUser.mockResolvedValue(admin);
            const pagination = { page: 1, limit: 20, total: 2 };
            userService.getAllUsers.mockResolvedValue({
                users: [customer, admin],
                pagination,
            });

            const response = await request(app)
                .get("/api/users")
                .set("Authorization", "Bearer valid-token");

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                status: "success",
                results: 2,
                data: { users: [customer, admin], pagination },
            });
            expect(userService.getAllUsers).toHaveBeenCalledWith({});
        });

        it("should pass filters and pagination query to the service", async () => {
            token.verifyAccessToken.mockReturnValue({ userId: "admin-1" });
            userRepo.getUser.mockResolvedValue(admin);
            userService.getAllUsers.mockResolvedValue({
                users: [customer],
                pagination: { page: 2, limit: 10, total: 11 },
            });

            const response = await request(app)
                .get("/api/users?role=customer&accountStatus=active&page=2&limit=10")
                .set("Authorization", "Bearer valid-token");

            expect(response.status).toBe(200);
            expect(userService.getAllUsers).toHaveBeenCalledWith({
                role: "customer",
                accountStatus: "active",
                page: "2",
                limit: "10",
            });
        });

        it("should map invalid user filters to 400", async () => {
            token.verifyAccessToken.mockReturnValue({ userId: "admin-1" });
            userRepo.getUser.mockResolvedValue(admin);
            const AppError = require("../../../../src/core/utils/AppError");
            userService.getAllUsers.mockRejectedValueOnce(
                new AppError(400, "Invalid user filters")
            );

            const response = await request(app)
                .get("/api/users?limit=999")
                .set("Authorization", "Bearer valid-token");

            expect(response.status).toBe(400);
            expect(response.body).toEqual({
                success: false,
                message: "Invalid user filters",
            });
        });
    });

    describe("DELETE /api/users/:id", () => {
        it("should allow admin to delete a user", async () => {
            token.verifyAccessToken.mockReturnValue({ userId: "admin-1" });
            userRepo.getUser.mockResolvedValue(admin);
            userService.deleteUser.mockResolvedValue(undefined);

            const response = await request(app)
                .delete("/api/users/customer-1")
                .set("Authorization", "Bearer valid-token");

            expect(response.status).toBe(204);
            expect(response.text).toBe("");
            expect(response.headers["content-type"]).toBeUndefined();
            expect(userService.deleteUser).toHaveBeenCalledWith("customer-1");
        });
    });

    describe("GET /api/users/:id", () => {
        it("should return a user for admin", async () => {
            token.verifyAccessToken.mockReturnValue({ userId: "admin-1" });
            userRepo.getUser.mockResolvedValue(admin);
            userService.getUser.mockResolvedValue(customer);

            const response = await request(app)
                .get("/api/users/customer-1")
                .set("Authorization", "Bearer valid-token");

            expect(response.status).toBe(200);
            expect(response.body.data.user).toMatchObject({
                _id: customer._id,
                role: "customer",
            });
        });
    });

    describe("PATCH /api/users/:id", () => {
        it("should update a user for admin", async () => {
            const updatedUser = { ...customer, role: "owner" };

            token.verifyAccessToken.mockReturnValue({ userId: "admin-1" });
            userRepo.getUser.mockResolvedValue(admin);
            userService.updateUserByAdmin.mockResolvedValue(updatedUser);

            const response = await request(app)
                .patch("/api/users/customer-1")
                .set("Authorization", "Bearer valid-token")
                .send({ role: "owner" });

            expect(response.status).toBe(200);
            expect(userService.updateUserByAdmin).toHaveBeenCalledWith(
                "customer-1",
                { role: "owner" }
            );
        });
    });

});
