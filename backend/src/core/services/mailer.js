const nodemailer = require("nodemailer");

const CONNECTION_TIMEOUT_MS = 10000;
const GREETING_TIMEOUT_MS = 10000;
const SOCKET_TIMEOUT_MS = 15000;
const SEND_TIMEOUT_MS = 20000;

let transporter;

const getTransporter = () => {
    if (!transporter) {
        transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT),
            secure: process.env.SMTP_SECURE === "true",
            connectionTimeout: CONNECTION_TIMEOUT_MS,
            greetingTimeout: GREETING_TIMEOUT_MS,
            socketTimeout: SOCKET_TIMEOUT_MS,
            auth: {
                user: process.env.SMTP_USER,
                pass: process.env.SMTP_PASS,
            },
        });
    }

    return transporter;
};

const sendWithTimeout = (message) =>
    new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            const timeoutError = new Error("Email service timed out");
            timeoutError.code = "ETIMEDOUT";
            reject(timeoutError);
        }, SEND_TIMEOUT_MS);

        if (typeof timer.unref === "function") {
            timer.unref();
        }

        getTransporter().sendMail(message).then(
            (result) => {
                clearTimeout(timer);
                resolve(result);
            },
            (error) => {
                clearTimeout(timer);
                reject(error);
            }
        );
    });

exports.sendMail = async ({ to, subject, html }) => {
    if (!process.env.SMTP_HOST || !process.env.SMTP_PORT || !process.env.SMTP_USER || !process.env.SMTP_PASS || !process.env.SMTP_FROM)
        throw new Error("Email service is not configured");
    return sendWithTimeout({
        from: process.env.SMTP_FROM,
        to,
        subject,
        html,
    });
};
