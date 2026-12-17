const userRepo = require("./user.repository.js");
const publicStorage = require("../../core/storage/publicStorage");
const AppError = require("../../core/utils/AppError.js");

const serializeProfile = (user) => ({
    _id: user._id,
    firstName: user.firstName,
    lastName: user.lastName,
    avatar: user.avatar,
});

    exports.getUser = async (id) => {
    const user = await userRepo.getUser(id);
    if (!user) throw new AppError(404, "User not found");
    if (user.isDeleted) throw new AppError(404, "User not found");
    return user
    }

    exports.getMyProfile = async (id) => {
    const user = await exports.getUser(id);
    return serializeProfile(user);
    }

    exports.getAllUsers = async () => {
    return userRepo.getAllUsers()
    }

    exports.updateMe = async (id, data) => {
    const allowedFields = ["firstName", "lastName", "avatar"];
    const filteredData = Object.fromEntries(Object.entries(data).filter(([key]) => allowedFields.includes(key)));
    if (Object.keys(filteredData).length === 0) throw new AppError(400, "No valid fields provided for update");

    const existingUser = filteredData.avatar !== undefined
        ? await userRepo.getUser(id)
        : null;
    const updatedUser = await userRepo.updateUser({ _id: id, isDeleted: false }, filteredData);
    if (!updatedUser) throw new AppError(404, "User not found");
    if (
        existingUser &&
        existingUser.avatar &&
        existingUser.avatar !== updatedUser.avatar
    ) {
        await publicStorage.removePublicImages([existingUser.avatar]);
    }
    return serializeProfile(updatedUser);
    }

    exports.updateUserByAdmin = async (id, data) => {
    const allowedFields = ["firstName", "lastName", "avatar", "role", "accountStatus"];
    const filteredData = Object.fromEntries(Object.entries(data).filter(([key]) => allowedFields.includes(key)));
    if (Object.keys(filteredData).length === 0) throw new AppError(400, "No valid fields provided for update");

    const existingUser = filteredData.avatar !== undefined
        ? await userRepo.getUser(id)
        : null;
    const updatedUser = await userRepo.updateUser({ _id: id, isDeleted: false }, filteredData);
    if (!updatedUser) throw new AppError(404, "User not found");
    if (
        existingUser &&
        existingUser.avatar &&
        existingUser.avatar !== updatedUser.avatar
    ) {
        await publicStorage.removePublicImages([existingUser.avatar]);
    }
    return updatedUser;
    }

    exports.createAvatarUploadUrl = async (userId, data) => {
    const key = publicStorage.buildPublicImageKey({
    prefix: `avatars/${userId}`,
    contentType: data.contentType,
    });
    return publicStorage.createImageUploadUrl({
    key,
    contentType: data.contentType,
    sizeBytes: data.sizeBytes,
    });
    }

    exports.deleteUser = async (id) => {
    const deletedUser = await userRepo.deleteUser(id);
    if (!deletedUser) throw new AppError(404, "User not found");
    return deletedUser
    }
