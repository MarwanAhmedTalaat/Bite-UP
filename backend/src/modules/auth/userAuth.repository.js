
const UserAuth = require("./userAuth.model");

exports.createUserAuth = async (data, session) => {
    const [userAuth] = await UserAuth.create([data], { session });
    return userAuth;
};

exports.getUserAuthById = async (id) => {
    return UserAuth.findById(id);
};

exports.getUserAuthByUserId = async (userId) => {
    return UserAuth.findOne({ userId });
};

exports.getUserAuthByEmail = async (email, session = null) => {
    const query = UserAuth.findOne({ email });
    if (session) query.session(session);
    return query;
};

exports.getUserAuthByActivationToken = async (activationTokenHash, session = null) => {
    const query = UserAuth.findOne({
        activationTokenHash,
        activationTokenExpiresAt: { $gt: new Date() },
    }).select("+activationTokenHash +activationTokenExpiresAt");

    if (session) query.session(session);
    return query;
};

exports.getUserAuthByPhone = async (phone) => {
    return UserAuth.findOne({ phone });
};

exports.getUserAuthByGoogleId = async (googleId) => {
    return UserAuth.findOne({ googleId });
};

exports.getUserAuthByIdentifier = async (identifier) => {
    return UserAuth.findOne({
        $or: [{ email: identifier }, { phone: identifier }],
    }).select("+passwordHash");
};

exports.getUserAuthByEmailForPasswordReset = async (email) => {
    return UserAuth.findOne({ email }).select(
        "+passwordHash +resetOtpHash +resetOtpExpiresAt +resetOtpAttempts +resetOtpVerifiedAt"
    );
};


    exports.updateUserAuth = async (filter, data, session = null) => {
        const options = {returnDocument: "after",runValidators: true,};

        if (session) options.session = session;
        return UserAuth.findOneAndUpdate(filter, data, options);
    };


exports.deleteUserAuth = async (filter) => {
    return UserAuth.findOneAndDelete(filter);
};
