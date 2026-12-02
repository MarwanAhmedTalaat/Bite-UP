jest.mock("../../../../src/modules/auth/userAuth.model", () => ({
    create: jest.fn(),
    findById: jest.fn(),
    findOne: jest.fn(),
    findOneAndUpdate: jest.fn(),
    findOneAndDelete: jest.fn(),
}));

const UserAuth = require("../../../../src/modules/auth/userAuth.model");
const userAuthRepository = require("../../../../src/modules/auth/userAuth.repository");

describe("User Auth Repository", () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("should create auth data within the provided MongoDB session", async () => {
        const data = { email: "customer@example.test" };
        const session = { id: "mongo-session" };
        const createdAuth = { _id: "auth-1", ...data };
        UserAuth.create.mockResolvedValue([createdAuth]);

        await expect(
            userAuthRepository.createUserAuth(data, session)
        ).resolves.toBe(createdAuth);

        expect(UserAuth.create).toHaveBeenCalledWith([data], { session });
    });

    it("should retrieve auth records by id, user id, email, phone, and Google id", async () => {
        const authRecord = { _id: "auth-1" };
        UserAuth.findById.mockResolvedValue(authRecord);
        UserAuth.findOne.mockResolvedValue(authRecord);

        await expect(userAuthRepository.getUserAuthById("auth-1"))
            .resolves.toBe(authRecord);
        expect(UserAuth.findById).toHaveBeenCalledWith("auth-1");

        await userAuthRepository.getUserAuthByUserId("user-1");
        await userAuthRepository.getUserAuthByEmail("customer@example.test");
        await userAuthRepository.getUserAuthByPhone("+201012345678");
        await userAuthRepository.getUserAuthByGoogleId("google-1");

        expect(UserAuth.findOne.mock.calls).toEqual([
            [{ userId: "user-1" }],
            [{ email: "customer@example.test" }],
            [{ phone: "+201012345678" }],
            [{ googleId: "google-1" }],
        ]);
    });

    it("should select the password hash when retrieving by identifier", async () => {
        const authRecord = { _id: "auth-1" };
        const query = { select: jest.fn().mockResolvedValue(authRecord) };
        UserAuth.findOne.mockReturnValue(query);

        await expect(
            userAuthRepository.getUserAuthByIdentifier("customer@example.test")
        ).resolves.toBe(authRecord);

        expect(UserAuth.findOne).toHaveBeenCalledWith({
            $or: [
                { email: "customer@example.test" },
                { phone: "customer@example.test" },
            ],
        });
        expect(query.select).toHaveBeenCalledWith("+passwordHash");
    });

    it("should select password-reset fields when retrieving by email", async () => {
        const authRecord = { _id: "auth-1" };
        const query = { select: jest.fn().mockResolvedValue(authRecord) };
        UserAuth.findOne.mockReturnValue(query);

        await expect(
            userAuthRepository.getUserAuthByEmailForPasswordReset(
                "customer@example.test"
            )
        ).resolves.toBe(authRecord);

        expect(UserAuth.findOne).toHaveBeenCalledWith({
            email: "customer@example.test",
        });
        expect(query.select).toHaveBeenCalledWith(
            "+passwordHash +resetOtpHash +resetOtpExpiresAt +resetOtpAttempts +resetOtpVerifiedAt"
        );
    });

    it("should update auth data with validators and the optional session", async () => {
        const filter = { _id: "auth-1" };
        const update = { $set: { passwordHash: "hashed-password" } };
        const session = { id: "mongo-session" };
        const updatedAuth = { _id: "auth-1" };
        UserAuth.findOneAndUpdate.mockResolvedValue(updatedAuth);

        await expect(
            userAuthRepository.updateUserAuth(filter, update, session)
        ).resolves.toBe(updatedAuth);

        expect(UserAuth.findOneAndUpdate).toHaveBeenCalledWith(
            filter,
            update,
            {
                returnDocument: "after",
                runValidators: true,
                session,
            }
        );
    });

    it("should update auth data without a session when none is provided", async () => {
        UserAuth.findOneAndUpdate.mockResolvedValue(null);

        await expect(
            userAuthRepository.updateUserAuth({ _id: "auth-1" }, {})
        ).resolves.toBeNull();

        expect(UserAuth.findOneAndUpdate).toHaveBeenCalledWith(
            { _id: "auth-1" },
            {},
            {
                returnDocument: "after",
                runValidators: true,
            }
        );
    });

    it("should delete auth data by filter", async () => {
        const deletedAuth = { _id: "auth-1" };
        UserAuth.findOneAndDelete.mockResolvedValue(deletedAuth);

        await expect(
            userAuthRepository.deleteUserAuth({ _id: "auth-1" })
        ).resolves.toBe(deletedAuth);

        expect(UserAuth.findOneAndDelete).toHaveBeenCalledWith({
            _id: "auth-1",
        });
    });
});
