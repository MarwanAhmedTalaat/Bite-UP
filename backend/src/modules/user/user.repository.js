const User = require("./user.model.js");

    exports.createUser = async (data, session = null) => {
    const options = session ? { session } : {};
    const [user] = await User.create([data], options);
    return user
    }

    exports.getAllUsers = async (filter = {}, { skip = 0, limit = null } = {}) => {
    const query = User.find(filter).sort({ createdAt: -1 });
    if (skip > 0) query.skip(skip);
    if (limit) query.limit(limit);
    return query.lean()
    }

    exports.getUser = async (id, select = null, session = null) => {
    const query = User.findById(id)
    if (select) query.select(select)
    if (session) query.session(session)
    return query.lean()
    }

    exports.countUsers = async (filter = {}) => {
    return User.countDocuments(filter)
    }

    exports.updateUser = async (filter, data, session = null) => {
    const options = {
        returnDocument: "after",
        runValidators: true,
        ...(session && { session }),
    }

    return User.findOneAndUpdate(filter, data, options).lean()
    };

    exports.deleteUser = async (id, session = null) => {
    const options = {
        returnDocument: "after",
        runValidators: true,
        ...(session && { session }),
    }

    return User.findByIdAndUpdate(id,{ isDeleted: true },options).lean()
    };
