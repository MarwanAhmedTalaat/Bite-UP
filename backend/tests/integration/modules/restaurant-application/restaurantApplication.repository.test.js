const RestaurantApplication = require(
    "../../../../src/modules/restaurant-application/restaurantApplication.model"
);
const repository = require(
    "../../../../src/modules/restaurant-application/restaurantApplication.repository"
);

jest.mock(
    "../../../../src/modules/restaurant-application/restaurantApplication.model",
    () => ({
        create: jest.fn(),
        findById: jest.fn(),
        find: jest.fn(),
        findOneAndUpdate: jest.fn(),
        findOneAndDelete: jest.fn(),
    })
);

const createQuery = (resolvedValue = []) => {
    const query = {};
    for (const method of ["sort", "skip", "limit", "select", "session"]) {
        query[method] = jest.fn().mockReturnThis();
    }
    query.lean = jest.fn().mockResolvedValue(resolvedValue);
    return query;
};

describe("Restaurant Application Repository", () => {
    const applicationId = "64b000000000000000000001";
    const userId = "64b000000000000000000002";
    const session = {};

    afterEach(() => jest.clearAllMocks());

    it("should create applications with and without a transaction session", async () => {
        RestaurantApplication.create.mockResolvedValue([{ _id: applicationId }]);

        const createdWithSession = await repository.createApplication({ status: "draft" }, session);
        const createdWithoutSession = await repository.createApplication({ status: "draft" });

        expect(createdWithSession).toEqual({ _id: applicationId });
        expect(createdWithoutSession).toEqual({ _id: applicationId });
        expect(RestaurantApplication.create).toHaveBeenNthCalledWith(
            1,
            [{ status: "draft" }],
            { session }
        );
        expect(RestaurantApplication.create).toHaveBeenNthCalledWith(
            2,
            [{ status: "draft" }],
            {}
        );
    });

    it("should fetch an application by id with sensitive fields selected and optional session", async () => {
        const withSessionQuery = createQuery({ _id: applicationId });
        RestaurantApplication.findById.mockReturnValueOnce(withSessionQuery);

        await repository.getApplicationById(applicationId, session);

        expect(RestaurantApplication.findById).toHaveBeenCalledWith(applicationId);
        expect(withSessionQuery.select).toHaveBeenCalledWith(
            "+draftTokenHash +draftExpiresAt +documents.objectKey +openApplicantEmail"
        );
        expect(withSessionQuery.session).toHaveBeenCalledWith(session);
        expect(withSessionQuery.lean).toHaveBeenCalled();

        const withoutSessionQuery = createQuery({ _id: applicationId });
        RestaurantApplication.findById.mockReturnValueOnce(withoutSessionQuery);

        await repository.getApplicationById(applicationId);

        expect(withoutSessionQuery.session).not.toHaveBeenCalled();
        expect(withoutSessionQuery.lean).toHaveBeenCalled();
    });

    it("should list applications for a user sorted newest first without object keys", async () => {
        const query = createQuery([]);
        RestaurantApplication.find.mockReturnValue(query);

        await repository.getApplicationsByUser(userId);

        expect(RestaurantApplication.find).toHaveBeenCalledWith({
            applicantUserId: userId,
        });
        expect(query.sort).toHaveBeenCalledWith({ createdAt: -1 });
        expect(query.select).toHaveBeenCalledWith("-documents.objectKey");
        expect(query.lean).toHaveBeenCalled();
    });

    it("should list only reviewable or completed applications by default", async () => {
        const query = createQuery([]);
        RestaurantApplication.find.mockReturnValue(query);

        await repository.listApplications({ skip: 0, limit: 20 });

        expect(RestaurantApplication.find).toHaveBeenCalledWith({
            status: { $in: ["pending", "approved", "rejected"] },
        });
        expect(query.sort).toHaveBeenCalledWith({ submittedAt: -1 });
        expect(query.skip).toHaveBeenCalledWith(0);
        expect(query.limit).toHaveBeenCalledWith(20);
        expect(query.select).toHaveBeenCalledWith(
            "-documents.objectKey -draftTokenHash -draftExpiresAt -openApplicantEmail"
        );
    });

    it("should filter listed applications by status when provided", async () => {
        const query = createQuery([]);
        RestaurantApplication.find.mockReturnValue(query);

        await repository.listApplications({ status: "pending", skip: 20, limit: 10 });

        expect(RestaurantApplication.find).toHaveBeenCalledWith({ status: "pending" });
        expect(query.skip).toHaveBeenCalledWith(20);
        expect(query.limit).toHaveBeenCalledWith(10);
    });

    it("should update applications with validators and optional session", async () => {
        const withSessionQuery = createQuery({ _id: applicationId });
        const withoutSessionQuery = createQuery({ _id: applicationId });
        RestaurantApplication.findOneAndUpdate
            .mockReturnValueOnce(withSessionQuery)
            .mockReturnValueOnce(withoutSessionQuery);

        await repository.updateApplication(
            { _id: applicationId },
            { $set: { status: "pending" } },
            session
        );
        await repository.updateApplication(
            { _id: applicationId },
            { $set: { status: "rejected" } }
        );

        expect(RestaurantApplication.findOneAndUpdate).toHaveBeenNthCalledWith(
            1,
            { _id: applicationId },
            { $set: { status: "pending" } },
            { returnDocument: "after", runValidators: true, session }
        );
        expect(RestaurantApplication.findOneAndUpdate).toHaveBeenNthCalledWith(
            2,
            { _id: applicationId },
            { $set: { status: "rejected" } },
            { returnDocument: "after", runValidators: true }
        );
    });

    it("should delete applications matching the filter", async () => {
        const query = createQuery({ _id: applicationId });
        RestaurantApplication.findOneAndDelete.mockReturnValue(query);

        await repository.deleteApplication({ _id: applicationId, status: "deleting" });

        expect(RestaurantApplication.findOneAndDelete).toHaveBeenCalledWith({
            _id: applicationId,
            status: "deleting",
        });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should find expired draft and deleting records up to the specified limit", async () => {
        const cutoff = new Date("2026-01-01T00:00:00.000Z");
        const defaultQuery = createQuery([]);
        const customQuery = createQuery([]);
        RestaurantApplication.find
            .mockReturnValueOnce(defaultQuery)
            .mockReturnValueOnce(customQuery);

        await repository.getExpiredDrafts(cutoff);
        await repository.getExpiredDrafts(cutoff, 25);

        expect(RestaurantApplication.find).toHaveBeenCalledWith({
            status: { $in: ["draft", "deleting"] },
            draftExpiresAt: { $lte: cutoff },
        });
        expect(defaultQuery.select).toHaveBeenCalledWith(
            "+draftTokenHash +draftExpiresAt +documents.objectKey"
        );
        expect(defaultQuery.limit).toHaveBeenCalledWith(100);
        expect(customQuery.limit).toHaveBeenCalledWith(25);
    });
});
