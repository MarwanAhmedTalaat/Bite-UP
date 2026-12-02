
const nodemailer = require("nodemailer");

let transporter;

const getTransporter = () => {
    if (!transporter) {
        transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT),
            secure: process.env.SMTP_SECURE === "true",
            auth: {
                user: process.env.SMTP_USER,
                pass: process.env.SMTP_PASS,
            },
        });
    }

    return transporter;
};

exports.sendMail = async ({ to, subject, html }) => {
    if (!process.env.SMTP_HOST || !process.env.SMTP_PORT || !process.env.SMTP_USER || !process.env.SMTP_PASS || !process.env.SMTP_FROM)
        throw new Error("Email service is not configured");
    return getTransporter().sendMail({
        from: process.env.SMTP_FROM,
        to,
        subject,
        html,
    });
};
