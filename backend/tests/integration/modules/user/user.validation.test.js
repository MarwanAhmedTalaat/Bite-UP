
const {
    updateMeSchema,
    updateUserSchema,
    avatarUploadSchema,
} = require("../../../../src/modules/user/user.validation");

describe("User Validation", () => {
    describe("updateMeSchema", () => {
        it("should accept valid profile data", () => {
            const result = updateMeSchema.safeParse({
                firstName: "Marwan",
                lastName: "Ahmed",
                avatar: "https://media.example.test/assets/avatars/user-1/avatar.png",
            });

            expect(result.success).toBe(true);
        });

        it("should accept clearing the avatar and reject unsafe avatar URLs", () => {
            expect(updateMeSchema.safeParse({ avatar: null }).success).toBe(true);
            expect(updateMeSchema.safeParse({ avatar: "javascript:alert(1)" }).success).toBe(
                false
            );
            expect(updateMeSchema.safeParse({ avatar: "not-a-url" }).success).toBe(false);
        });

        it("should trim string values", () => {
            const result = updateMeSchema.safeParse({
                firstName: " Marwan ",
            });

            expect(result.data.firstName).toBe("Marwan");
        });

        it("should reject an empty object", () => {
            const result = updateMeSchema.safeParse({});

            expect(result.success).toBe(false);
        });

        it("should reject invalid field lengths", () => {
            const result = updateMeSchema.safeParse({
                firstName: "Ma",
            });

            expect(result.success).toBe(false);
        });

        it("should reject unknown fields", () => {
            const result = updateMeSchema.safeParse({
                role: "admin",
            });

            expect(result.success).toBe(false);
        });
    });

    describe("avatarUploadSchema", () => {
        it("should accept allowed image types within the size limit", () => {
            for (const contentType of ["image/jpeg", "image/png", "image/webp"]) {
                expect(
                    avatarUploadSchema.safeParse({ contentType, sizeBytes: 2048 }).success
                ).toBe(true);
            }
        });

        it("should reject unsupported types, invalid sizes, and unknown fields", () => {
            for (const payload of [
                { contentType: "image/gif", sizeBytes: 2048 },
                { contentType: "application/pdf", sizeBytes: 2048 },
                { contentType: "image/jpeg", sizeBytes: 0 },
                { contentType: "image/jpeg", sizeBytes: -1 },
                { contentType: "image/jpeg", sizeBytes: 1024.5 },
                { contentType: "image/jpeg", sizeBytes: 5 * 1024 * 1024 + 1 },
                { contentType: "image/jpeg", sizeBytes: "2048" },
                { contentType: "image/jpeg" },
                { sizeBytes: 2048 },
                { contentType: "image/jpeg", sizeBytes: 2048, key: "avatars/other.jpg" },
            ]) {
                expect(avatarUploadSchema.safeParse(payload).success).toBe(false);
            }
        });
    });

    describe("updateUserSchema", () => {
        it("should accept valid admin update data", () => {
            const result = updateUserSchema.safeParse({
                firstName: "Marwan",
                role: "admin",
                accountStatus: "active",
            });

            expect(result.success).toBe(true);
        });

        it("should accept valid roles", () => {
            for (const role of ["customer", "owner", "admin"]) {
                expect(updateUserSchema.safeParse({ role }).success).toBe(true);
            }
        });

        it("should reject invalid roles", () => {
            const result = updateUserSchema.safeParse({
                role: "superadmin",
            });

            expect(result.success).toBe(false);
        });

        it("should reject invalid account statuses", () => {
            const result = updateUserSchema.safeParse({
                accountStatus: "pending",
            });

            expect(result.success).toBe(false);
        });

        it("should reject an empty object", () => {
            const result = updateUserSchema.safeParse({});

            expect(result.success).toBe(false);
        });

        it("should reject unknown fields", () => {
            const result = updateUserSchema.safeParse({
                isDeleted: true,
            });

            expect(result.success).toBe(false);
        });
    });
});
