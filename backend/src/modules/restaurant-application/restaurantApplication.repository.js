const RestaurantApplication = require("./restaurantApplication.model");

exports.createApplication = async (data, session = null) => {
    const options = session ? { session } : {};
    const [application] = await RestaurantApplication.create([data], options);
    return application;
};

exports.getApplicationById = async (id, session = null) => {
    let query = RestaurantApplication.findById(id)
        .select("+draftTokenHash +draftExpiresAt +documents.objectKey +openApplicantEmail");

    if (session) query = query.session(session);
    return query.lean();
};

exports.getApplicationsByUser = async (applicantUserId) => {
    return RestaurantApplication.find({ applicantUserId })
        .sort({ createdAt: -1 })
        .select("-documents.objectKey")
        .lean();
};

exports.listApplications = async ({ status, skip, limit }) => {
    const filter = status
        ? { status }
        : { status: { $in: ["pending", "approved", "rejected"] } };

    return RestaurantApplication.find(filter)
        .sort({ submittedAt: -1 })
        .skip(skip)
        .limit(limit)
        .select("-documents.objectKey -draftTokenHash -draftExpiresAt -openApplicantEmail")
        .lean();
};

exports.updateApplication = async (filter, update, session = null) => {
    const options = {
        returnDocument: "after",
        runValidators: true,
        ...(session && { session }),
    };

    return RestaurantApplication.findOneAndUpdate(filter, update, options).lean();
};

exports.deleteApplication = async (filter) => {
    return RestaurantApplication.findOneAndDelete(filter).lean();
};

exports.getExpiredDrafts = async (cutoff, limit = 100) => {
    return RestaurantApplication.find({
        status: { $in: ["draft", "deleting"] },
        draftExpiresAt: { $lte: cutoff },
    })
        .select("+draftTokenHash +draftExpiresAt +documents.objectKey")
        .limit(limit)
        .lean();
};
