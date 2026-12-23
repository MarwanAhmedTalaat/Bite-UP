const {
    notificationListQuerySchema,
    notificationIdParamSchema,
    createNotificationSchema,
} = require("../../../../src/modules/notification/notification.validation");

describe("Notification Validation", () => {
    const userId = "64b000000000000000000001";
    const refId = "64b000000000000000000002";

    describe("notificationListQuerySchema", () => {
        it("should apply list defaults", () => {
            const result = notificationListQuerySchema.safeParse({});

            expect(result.success).toBe(true);
            expect(result.data).toEqual({ page: 1, limit: 20 });
        });

        it("should parse pagination and unreadOnly filters", () => {
            const result = notificationListQuerySchema.safeParse({
                page: "2",
                limit: "10",
                unreadOnly: "true",
            });

            expect(result.success).toBe(true);
            expect(result.data).toEqual({
                page: 2,
                limit: 10,
                unreadOnly: true,
            });
        });

        it("should reject invalid and unknown filters", () => {
            for (const query of [
                { page: "0" },
                { limit: "51" },
                { limit: "abc" },
                { unreadOnly: "yes" },
                { unreadOnly: true },
                { recipientUserId: userId },
                { isRead: "false" },
            ]) {
                expect(notificationListQuerySchema.safeParse(query).success).toBe(
                    false
                );
            }
        });
    });

    describe("notificationIdParamSchema", () => {
        it("should accept a valid object id", () => {
            const result = notificationIdParamSchema.safeParse({ id: userId });

            expect(result.success).toBe(true);
            expect(result.data).toEqual({ id: userId });
        });

        it("should reject malformed ids and unknown params", () => {
            for (const params of [
                { id: "not-an-id" },
                { id: "64b00000000000000000000" },
                { id: userId, userId },
                {},
            ]) {
                expect(notificationIdParamSchema.safeParse(params).success).toBe(
                    false
                );
            }
        });
    });

    describe("createNotificationSchema", () => {
        it("should accept a valid notification with a reference", () => {
            const result = createNotificationSchema.safeParse({
                recipientUserId: ` ${userId} `,
                type: "order_status_changed",
                title: "  Order updated  ",
                message: "  Your order is ready.  ",
                refType: "order",
                refId,
            });

            expect(result.success).toBe(true);
        });

        it("should accept a notification without a reference", () => {
            const result = createNotificationSchema.safeParse({
                recipientUserId: userId,
                type: "application_rejected",
                title: "Application rejected",
                message: "Your application was rejected.",
            });

            expect(result.success).toBe(true);
        });

        it("should reject invalid types, lengths and unknown fields", () => {
            const base = {
                recipientUserId: userId,
                type: "restaurant_approved",
                title: "Restaurant approved",
                message: "Your restaurant is approved.",
            };

            for (const payload of [
                { ...base, type: "unknown" },
                { ...base, recipientUserId: "bad-id" },
                { ...base, title: "" },
                { ...base, title: "t".repeat(121) },
                { ...base, message: "m".repeat(501) },
                { ...base, isRead: false },
                { ...base, refType: "restaurant" },
                { ...base, refId },
                { ...base, refType: "user", refId },
                { ...base, refType: "restaurant", refId: "bad-id" },
            ]) {
                expect(createNotificationSchema.safeParse(payload).success).toBe(
                    false
                );
            }
        });
    });
});
