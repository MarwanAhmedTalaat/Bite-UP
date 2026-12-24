
const { OAuth2Client } = require("google-auth-library");
const AppError = require("./AppError");

const client = new OAuth2Client();

exports.verifyGoogleIdToken = async (idToken) => {
    if (!process.env.GOOGLE_CLIENT_ID) {
        throw new AppError(500, "Google authentication is not configured");
    }

    let ticket;

    try {
        ticket = await client.verifyIdToken({
            idToken,
            audience: process.env.GOOGLE_CLIENT_ID,
        });
    } catch {
        throw new AppError(401, "Invalid Google ID token");
    }

    const payload = ticket.getPayload();

    if (
        !payload?.sub ||
        !payload.email ||
        payload.email_verified !== true
    ) {
        throw new AppError(401, "Google account is not verified");
    }

    return {
        googleId: payload.sub,
        email: payload.email.toLowerCase(),
        firstName: payload.given_name || "",
        lastName: payload.family_name || "",
        avatar: payload.picture || "default-avatar.png",
    };
};
