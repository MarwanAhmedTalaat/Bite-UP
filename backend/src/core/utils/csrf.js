const crypto = require("crypto");

exports.generateCsrfToken = (refreshToken) => {
    return crypto
        .createHmac("sha256", process.env.CSRF_SECRET_KEY)
        .update(refreshToken)
        .digest("hex");
};

exports.safeCompare = (value1, value2) => {
    if (typeof value1 !== "string" ||typeof value2 !== "string") return false
    
    const buffer1 = Buffer.from(value1);
    const buffer2 = Buffer.from(value2);

    if (buffer1.length !== buffer2.length) return false
    
    return crypto.timingSafeEqual(buffer1, buffer2);
};
