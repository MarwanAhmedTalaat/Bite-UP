const mockSendMail = jest.fn();
const mockCreateTransport = jest.fn(() => ({
    sendMail: (...args) => mockSendMail(...args),
}));

jest.mock("nodemailer", () => ({
    createTransport: (...args) => mockCreateTransport(...args),
}));

const smtpEnvKeys = [
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_SECURE",
    "SMTP_USER",
    "SMTP_PASS",
    "SMTP_FROM",
];
const originalSmtpEnv = Object.fromEntries(
    smtpEnvKeys.map((key) => [key, process.env[key]])
);

describe("Mailer Service", () => {
    let mailer;

    beforeEach(() => {
        jest.resetModules();
        jest.clearAllMocks();

        process.env.SMTP_HOST = "smtp.test";
        process.env.SMTP_PORT = "587";
        process.env.SMTP_SECURE = "true";
        process.env.SMTP_USER = "mailer-user";
        process.env.SMTP_PASS = "mailer-password";
        process.env.SMTP_FROM = "no-reply@example.test";

        mailer = require("../../../../src/core/services/mailer");
    });

    afterAll(() => {
        for (const key of smtpEnvKeys) {
            if (originalSmtpEnv[key] === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = originalSmtpEnv[key];
            }
        }
    });

    it("should create a configured transport once and send through it", async () => {
        const message = {
            to: "customer@example.test",
            subject: "Test message",
            html: "<p>Test</p>",
        };
        const sendResult = { messageId: "test-message" };
        mockSendMail.mockResolvedValue(sendResult);

        await expect(mailer.sendMail(message)).resolves.toBe(sendResult);
        await mailer.sendMail(message);

        expect(mockCreateTransport).toHaveBeenCalledTimes(1);
        expect(mockCreateTransport).toHaveBeenCalledWith({
            host: "smtp.test",
            port: 587,
            secure: true,
            auth: {
                user: "mailer-user",
                pass: "mailer-password",
            },
        });
        expect(mockSendMail).toHaveBeenCalledWith({
            from: "no-reply@example.test",
            ...message,
        });
    });

    it("should reject incomplete SMTP configuration before creating a transport", async () => {
        delete process.env.SMTP_PORT;

        await expect(
            mailer.sendMail({
                to: "customer@example.test",
                subject: "Test message",
                html: "<p>Test</p>",
            })
        ).rejects.toThrow("Email service is not configured");

        expect(mockCreateTransport).not.toHaveBeenCalled();
        expect(mockSendMail).not.toHaveBeenCalled();
    });
});
