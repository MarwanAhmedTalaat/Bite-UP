const {
    createDraftSchema,
    rejectApplicationSchema,
    applicationListQuerySchema,
} = require("../../../../src/modules/restaurant-application/restaurantApplication.validation");

describe("Restaurant Application Validation", () => {
    const validDraft = () => ({
        applicant: {
            firstName: "  Mona  ",
            lastName: "  Hassan  ",
            email: "  MONA@EXAMPLE.TEST  ",
            phone: "01012345678",
        },
        restaurant: {
            name: "  Nubaria Grill  ",
            description: "  Local grilled food  ",
            contactPhone: "+201012345679",
            address: {
                city: "New Nubaria City",
                district: "Central",
                street: "Market Road",
            },
        },
        documents: [
            {
                kind: "business_document",
                originalName: "business.pdf",
                contentType: "application/pdf",
                sizeBytes: 1024,
            },
            {
                kind: "owner_identity_document",
                originalName: "identity.png",
                contentType: "image/png",
                sizeBytes: 2048,
            },
        ],
    });

    describe("createDraftSchema", () => {
        it("should accept a valid draft and normalize trimmed fields", () => {
            const result = createDraftSchema.safeParse(validDraft());

            expect(result.success).toBe(true);
            expect(result.data.applicant.firstName).toBe("Mona");
            expect(result.data.applicant.lastName).toBe("Hassan");
            expect(result.data.applicant.email).toBe("mona@example.test");
            expect(result.data.restaurant.name).toBe("Nubaria Grill");
        });

        it("should accept coordinates when latitude and longitude are both provided", () => {
            const payload = validDraft();
            payload.restaurant.address.latitude = 30.66;
            payload.restaurant.address.longitude = 30.07;

            expect(createDraftSchema.safeParse(payload).success).toBe(true);
        });

        it("should reject partial coordinates when only latitude or longitude is provided", () => {
            const withLatOnly = validDraft();
            withLatOnly.restaurant.address.latitude = 30.66;
            expect(createDraftSchema.safeParse(withLatOnly).success).toBe(false);

            const withLngOnly = validDraft();
            withLngOnly.restaurant.address.longitude = 30.07;
            expect(createDraftSchema.safeParse(withLngOnly).success).toBe(false);
        });

        it("should accept restaurant photos that are valid images up to 5 MB", () => {
            const payload = validDraft();
            payload.documents.push({
                kind: "restaurant_photo",
                originalName: "front.jpg",
                contentType: "image/jpeg",
                sizeBytes: 5 * 1024 * 1024,
            });

            expect(createDraftSchema.safeParse(payload).success).toBe(true);
        });

        it("should reject restaurant photos that are PDFs or exceed 5 MB", () => {
            const pdfPhoto = validDraft();
            pdfPhoto.documents.push({
                kind: "restaurant_photo",
                originalName: "front.pdf",
                contentType: "application/pdf",
                sizeBytes: 1024,
            });
            const pdfResult = createDraftSchema.safeParse(pdfPhoto);
            expect(pdfResult.success).toBe(false);
            expect(pdfResult.error.issues[0].message).toBe(
                "Restaurant photos must be image files"
            );

            const largePhoto = validDraft();
            largePhoto.documents.push({
                kind: "restaurant_photo",
                originalName: "front.png",
                contentType: "image/png",
                sizeBytes: 5 * 1024 * 1024 + 1,
            });
            const sizeResult = createDraftSchema.safeParse(largePhoto);
            expect(sizeResult.success).toBe(false);
            expect(sizeResult.error.issues[0].message).toBe(
                "Restaurant photos must be 5 MB or smaller"
            );
        });

        it("should reject invalid phone numbers, document counts, and unknown fields", () => {
            const badPhone = validDraft();
            badPhone.applicant.phone = "12345";
            expect(createDraftSchema.safeParse(badPhone).success).toBe(false);

            const tooFewDocs = validDraft();
            tooFewDocs.documents = [tooFewDocs.documents[0]];
            expect(createDraftSchema.safeParse(tooFewDocs).success).toBe(false);

            const withExtraField = { ...validDraft(), extra: true };
            expect(createDraftSchema.safeParse(withExtraField).success).toBe(false);
        });
    });

    describe("rejectApplicationSchema", () => {
        it("should accept and trim valid rejection reasons", () => {
            const result = rejectApplicationSchema.safeParse({
                reason: "  Missing stamp  ",
            });

            expect(result.success).toBe(true);
            expect(result.data).toEqual({ reason: "Missing stamp" });
        });

        it("should reject too-short reasons and unknown fields", () => {
            expect(rejectApplicationSchema.safeParse({ reason: "no" }).success).toBe(false);
            expect(
                rejectApplicationSchema.safeParse({ reason: "Valid reason", extra: 1 }).success
            ).toBe(false);
        });
    });

    describe("applicationListQuerySchema", () => {
        it("should apply default pagination and coerce query values", () => {
            expect(applicationListQuerySchema.safeParse({}).data).toEqual({
                page: 1,
                limit: 20,
            });
            expect(
                applicationListQuerySchema.safeParse({
                    status: "pending",
                    page: "2",
                    limit: "50",
                }).data
            ).toEqual({
                status: "pending",
                page: 2,
                limit: 50,
            });
        });

        it("should reject unsupported statuses, out-of-range pagination, and unknown keys", () => {
            for (const query of [
                { status: "draft" },
                { page: 0 },
                { limit: 101 },
                { unknown: "1" },
            ]) {
                expect(applicationListQuerySchema.safeParse(query).success).toBe(false);
            }
        });
    });
});
