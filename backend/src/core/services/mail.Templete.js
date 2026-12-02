
exports.sendPasswordResetOtp = async (email, otp) => {
    const mailer = require("../../core/services/mailer");

    await mailer.sendMail({
        to: email,
        subject: "Bite UP - Password Reset",
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 500px; margin: auto;">
                <h2>Bite UP</h2>
                <p>You requested to reset your password.</p>
                <p>Your verification code is:</p>
                <h1 style="letter-spacing: 8px;">${otp}</h1>
                <p>This code expires in 10 minutes.</p>
                <p>If you did not request this, please ignore this email.</p>
            </div>
        `,
    });
};
