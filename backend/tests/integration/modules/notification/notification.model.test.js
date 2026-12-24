const Notification = require("../../../../src/modules/notification/notification.model");

describe("Notification Model", () => {
    it("should define inbox and ttl indexes", () => {
        const indexes = Notification.schema.indexes();
        const indexNames = indexes.map(([, options]) => options.name);

        expect(indexNames).toContain("notification_inbox");
        expect(indexNames).toContain("notification_ttl");
        expect(indexes).toContainEqual([
            { recipientUserId: 1, isRead: 1, createdAt: -1 },
            expect.objectContaining({ name: "notification_inbox" }),
        ]);
        expect(indexes).toContainEqual([
            { expiresAt: 1 },
            expect.objectContaining({
                name: "notification_ttl",
                expireAfterSeconds: 0,
            }),
        ]);
    });

    it("should default notifications to unread with no expiry", () => {
        const notification = new Notification({
            recipientUserId: "64b000000000000000000001",
            type: "restaurant_approved",
            title: "Restaurant approved",
            message: "Your restaurant is approved.",
        });

        expect(notification.isRead).toBe(false);
        expect(notification.readAt).toBeNull();
        expect(notification.expiresAt).toBeNull();
        expect(notification.refType).toBeNull();
        expect(notification.refId).toBeNull();
    });

    it("should reject invalid notification types and unknown fields", async () => {
        const invalidType = new Notification({
            recipientUserId: "64b000000000000000000001",
            type: "unknown",
            title: "Title",
            message: "Message",
        });
        await expect(invalidType.validate()).rejects.toBeDefined();

        expect(
            () =>
                new Notification({
                    recipientUserId: "64b000000000000000000001",
                    type: "restaurant_approved",
                    title: "Title",
                    message: "Message",
                    recipientEmail: "owner@example.test",
                })
        ).toThrow();
    });
});
