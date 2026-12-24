const RestaurantApplication = require(
    "../../../../src/modules/restaurant-application/restaurantApplication.model"
);
const Restaurant = require("../../../../src/modules/restaurant/restaurant.model");
const User = require("../../../../src/modules/user/user.model");
const UserAuth = require("../../../../src/modules/auth/userAuth.model");

describe("Restaurant Application models", () => {
    it("should require valid New Nubaria restaurant and applicant data", async () => {
        const application = new RestaurantApplication({
            applicant: {
                firstName: "Mona",
                lastName: "Hassan",
                email: "mona@example.test",
                phone: "+201012345678",
            },
            restaurant: {
                name: "Nubaria Grill",
                description: "Local grilled food",
                contactPhone: "+201012345679",
                address: {
                    city: "New Nubaria City",
                    district: "Central",
                    street: "Market Road",
                },
            },
            status: "draft",
        });

        await expect(application.validate()).resolves.toBeUndefined();
    });

    it("should reject invalid statuses, unbounded uploads, and out-of-city addresses", async () => {
        const application = new RestaurantApplication({
            applicant: {
                firstName: "Mona",
                lastName: "Hassan",
                email: "mona@example.test",
                phone: "+201012345678",
            },
            restaurant: {
                name: "Nubaria Grill",
                description: "Local grilled food",
                contactPhone: "+201012345679",
                address: {
                    city: "Alexandria",
                    district: "Central",
                    street: "Market Road",
                },
            },
            status: "published",
            documents: Array.from({ length: 9 }, () => ({
                kind: "restaurant_photo",
                objectKey: "private/document",
                originalName: "photo.png",
                contentType: "image/png",
                sizeBytes: 1024,
            })),
        });

        await expect(application.validate()).rejects.toThrow();
    });

    it("should define the approved query indexes for applications and restaurants", () => {
        const applicationIndexes = RestaurantApplication.schema.indexes();
        const restaurantIndexes = Restaurant.schema.indexes();

        expect(applicationIndexes).toEqual(
            expect.arrayContaining([
                expect.arrayContaining([
                    { status: 1, submittedAt: -1 },
                    expect.any(Object),
                ]),
                expect.arrayContaining([
                    { openApplicantEmail: 1 },
                    expect.objectContaining({ unique: true, sparse: true }),
                ]),
            ])
        );
        expect(restaurantIndexes).toEqual(
            expect.arrayContaining([
                expect.arrayContaining([
                    { adminStatus: 1, isPublic: 1, name: 1 },
                    expect.any(Object),
                ]),
            ])
        );
    });

    it("should exclude activation token secrets by default and allow pending activation users", () => {
        const activationHash = UserAuth.schema.path("activationTokenHash");
        const activationExpiry = UserAuth.schema.path("activationTokenExpiresAt");
        const accountStatus = User.schema.path("accountStatus");

        expect(activationHash.options.select).toBe(false);
        expect(activationExpiry.options.select).toBe(false);
        expect(accountStatus.enumValues).toContain("pending_activation");
    });
});
