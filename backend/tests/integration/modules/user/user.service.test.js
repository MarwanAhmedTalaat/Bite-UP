
jest.mock("../../../../src/modules/user/user.repository", () => ({
    getUser: jest.fn(),
    getAllUsers: jest.fn(),
    countUsers: jest.fn(),
    updateUser: jest.fn(),
    deleteUser: jest.fn(),
}));
jest.mock("../../../../src/core/storage/publicStorage", () => ({
    buildPublicImageKey: jest.requireActual(
        "../../../../src/core/storage/publicStorage"
    ).buildPublicImageKey,
    createImageUploadUrl: jest.fn(),
    removePublicImages: jest.fn(),
}));

const userRepo = require("../../../../src/modules/user/user.repository");
const publicStorage = require("../../../../src/core/storage/publicStorage");
const userService = require("../../../../src/modules/user/user.service");

describe("User Service", () => {
    afterEach(() => jest.clearAllMocks());

    describe("getUser", () => {
        it("should return a user when found", async () => {
            const user = { _id: "user-1", isDeleted: false };
            userRepo.getUser.mockResolvedValue(user);

            await expect(userService.getUser("user-1")).resolves.toEqual(user);
        });

        it("should throw 404 when user does not exist", async () => {
            userRepo.getUser.mockResolvedValue(null);

            await expect(userService.getUser("user-1"))
                .rejects.toMatchObject({ status: 404 });
        });

        it("should throw 404 when user is deleted", async () => {
            userRepo.getUser.mockResolvedValue({ isDeleted: true });

            await expect(userService.getUser("user-1"))
                .rejects.toMatchObject({ status: 404 });
        });
    });

    describe("getMyProfile", () => {
        it("should return only safe profile fields", async () => {
            userRepo.getUser.mockResolvedValue({
                _id: "user-1",
                firstName: "Marwan",
                lastName: "Ahmed",
                avatar: "https://media.example.test/avatar.jpg",
                role: "admin",
                accountStatus: "active",
                isDeleted: false,
                createdAt: new Date(),
                updatedAt: new Date(),
                __v: 0,
                passwordHash: "hashed",
            });

            await expect(userService.getMyProfile("user-1")).resolves.toEqual({
                _id: "user-1",
                firstName: "Marwan",
                lastName: "Ahmed",
                avatar: "https://media.example.test/avatar.jpg",
            });
        });

        it("should propagate the not-found error", async () => {
            userRepo.getUser.mockResolvedValue(null);

            await expect(userService.getMyProfile("user-1"))
                .rejects.toMatchObject({ status: 404 });
        });
    });

    describe("getAllUsers", () => {
        it("should return paginated users with defaults", async () => {
            const users = [{ _id: "user-1" }, { _id: "user-2" }];
            userRepo.getAllUsers.mockResolvedValue(users);
            userRepo.countUsers.mockResolvedValue(2);

            await expect(userService.getAllUsers()).resolves.toEqual({
                users,
                pagination: { page: 1, limit: 20, total: 2 },
            });
            expect(userRepo.getAllUsers).toHaveBeenCalledWith(
                {},
                { skip: 0, limit: 20 }
            );
            expect(userRepo.countUsers).toHaveBeenCalledWith({});
        });

        it("should filter by role and account status with pagination", async () => {
            userRepo.getAllUsers.mockResolvedValue([{ _id: "user-1" }]);
            userRepo.countUsers.mockResolvedValue(11);

            const result = await userService.getAllUsers({
                role: "owner",
                accountStatus: "active",
                page: "2",
                limit: "10",
            });

            const filter = { role: "owner", accountStatus: "active" };
            expect(userRepo.getAllUsers).toHaveBeenCalledWith(filter, {
                skip: 10,
                limit: 10,
            });
            expect(userRepo.countUsers).toHaveBeenCalledWith(filter);
            expect(result.pagination).toEqual({ page: 2, limit: 10, total: 11 });
        });

        it("should reject invalid user filters before querying", async () => {
            for (const query of [
                { role: "superadmin" },
                { accountStatus: "pending" },
                { page: "0" },
                { limit: "51" },
                { isDeleted: "false" },
            ]) {
                await expect(
                    userService.getAllUsers(query)
                ).rejects.toMatchObject({
                    status: 400,
                    message: "Invalid user filters",
                });
            }
            expect(userRepo.getAllUsers).not.toHaveBeenCalled();
            expect(userRepo.countUsers).not.toHaveBeenCalled();
        });
    });

    describe("updateMe", () => {
        it("should update the allowed profile fields", async () => {
            const updatedUser = { _id: "user-1", firstName: "Marwan" };
            userRepo.updateUser.mockResolvedValue(updatedUser);

            await expect(
                userService.updateMe("user-1", { firstName: "Marwan" })
            ).resolves.toEqual({
                _id: "user-1",
                firstName: "Marwan",
                lastName: undefined,
                avatar: undefined,
            });
            userRepo.getUser.mockResolvedValue({
                _id: "user-1",
                firstName: "Marwan",
                lastName: "Ahmed",
                avatar: null,
                role: "admin",
                accountStatus: "active",
            });
            userRepo.updateUser.mockResolvedValue({
                _id: "user-1",
                firstName: "Marwan",
                lastName: "Ahmed",
                avatar: null,
                role: "admin",
                accountStatus: "active",
            });

            const result = await userService.updateMe("user-1", {
                firstName: "Marwan",
            });

            expect(result).toEqual({
                _id: "user-1",
                firstName: "Marwan",
                lastName: "Ahmed",
                avatar: null,
            });
            expect(result).not.toHaveProperty("role");
            expect(result).not.toHaveProperty("accountStatus");

            expect(userRepo.updateUser).toHaveBeenCalledWith(
                { _id: "user-1", isDeleted: false },
                { firstName: "Marwan" }
            );
        });
    });

    describe("updateUserByAdmin", () => {
        it("should allow admin to update role and account status", async () => {
            const updatedUser = { _id: "user-1", role: "admin" };
            userRepo.updateUser.mockResolvedValue(updatedUser);

            await expect(
                userService.updateUserByAdmin("user-1", {
                    role: "admin",
                    accountStatus: "active",
                })
            ).resolves.toEqual(updatedUser);
        });

        it("should throw 404 when user does not exist", async () => {
            userRepo.updateUser.mockResolvedValue(null);

            await expect(
                userService.updateUserByAdmin("user-1", { role: "admin" })
            ).rejects.toMatchObject({ status: 404 });
        });
    });

    describe("deleteUser", () => {
        it("should soft delete an existing user", async () => {
            const deletedUser = { _id: "user-1", isDeleted: true };
            userRepo.deleteUser.mockResolvedValue(deletedUser);

            await expect(
                userService.deleteUser("user-1")
            ).resolves.toEqual(deletedUser);
        });

        it("should throw 404 when user does not exist", async () => {
            userRepo.deleteUser.mockResolvedValue(null);

            await expect(
                userService.deleteUser("user-1")
            ).rejects.toMatchObject({ status: 404 });
        });
    });

    describe("updateMe", () => {
        it("should reject updates with no allowed fields", async () => {
            await expect(
                userService.updateMe("user-1", { role: "admin" })
            ).rejects.toMatchObject({
                status: 400,
                message: "No valid fields provided for update",
            });

            expect(userRepo.updateUser).not.toHaveBeenCalled();
        });

        it("should throw an error when the user does not exist", async () => {
            userRepo.updateUser.mockResolvedValue(null);

            await expect(
                userService.updateMe("user-1", { firstName: "Marwan" })
            ).rejects.toMatchObject({
                status: 404,
                message: "User not found",
            });
        });
    });
    describe("createAvatarUploadUrl", () => {
        it("should presign an avatar upload under the user's key prefix", async () => {
            publicStorage.createImageUploadUrl.mockResolvedValue({
                url: "https://upload.example.test/signed",
                publicUrl: "https://media.example.test/avatars/user-1/photo.jpg",
            });

            const result = await userService.createAvatarUploadUrl("user-1", {
                contentType: "image/jpeg",
                sizeBytes: 2048,
            });

            expect(publicStorage.createImageUploadUrl).toHaveBeenCalledWith({
                key: expect.stringMatching(/^avatars\/user-1\/[0-9a-f-]+\.jpg$/),
                contentType: "image/jpeg",
                sizeBytes: 2048,
            });
            expect(result.publicUrl).toBe(
                "https://media.example.test/avatars/user-1/photo.jpg"
            );
        });
    });

    describe("avatar cleanup", () => {
        it("should delete the replaced managed avatar after a profile update", async () => {
            userRepo.getUser.mockResolvedValue({
                _id: "user-1",
                avatar: "https://media.example.test/assets/avatars/user-1/old.jpg",
            });
            userRepo.updateUser.mockResolvedValue({
                _id: "user-1",
                avatar: "https://media.example.test/assets/avatars/user-1/new.jpg",
            });
            await userService.updateMe("user-1", {
                avatar: "https://media.example.test/assets/avatars/user-1/new.jpg",
            });

            expect(publicStorage.removePublicImages).toHaveBeenCalledWith([
                "https://media.example.test/assets/avatars/user-1/old.jpg",
            ]);
        });

        it("should not delete an avatar that did not change or is not managed", async () => {
            userRepo.getUser.mockResolvedValue({
                _id: "user-1",
                avatar: "https://external.example.test/avatar.png",
            });
            userRepo.updateUser.mockResolvedValue({
                _id: "user-1",
                avatar: "https://external.example.test/avatar.png",
            });
            await userService.updateMe("user-1", {
                avatar: "https://external.example.test/avatar.png",
            });

            expect(publicStorage.removePublicImages).not.toHaveBeenCalled();
        });

        it("should clean up a replaced avatar during an admin update", async () => {
            userRepo.getUser.mockResolvedValue({
                _id: "user-1",
                avatar: "https://media.example.test/assets/avatars/user-1/old.png",
            });
            userRepo.updateUser.mockResolvedValue({
                _id: "user-1",
                avatar: null,
            });
            await userService.updateUserByAdmin("user-1", { avatar: null });

            expect(publicStorage.removePublicImages).toHaveBeenCalledWith([
                "https://media.example.test/assets/avatars/user-1/old.png",
            ]);
        });
    });

    describe("updateUserByAdmin", () => {
        it("should reject updates with no allowed fields", async () => {
            await expect(
                userService.updateUserByAdmin("user-1", { isDeleted: true })
            ).rejects.toMatchObject({
                status: 400,
                message: "No valid fields provided for update",
            });

            expect(userRepo.updateUser).not.toHaveBeenCalled();
        });
    });

});
