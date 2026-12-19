const express = require('express');
const request = require('supertest');
const rateLimitModule = require('../../../../src/core/middleware/rateLimit');
const authRoutes = require('../../../../src/modules/auth/auth.routes');
const GlobalError = require('../../../../src/core/middleware/GlobalError');

const limiter = rateLimitModule;
const {
    createRateLimiter,
    RATE_LIMITS,
    authLimiter,
    passwordResetLimiter,
    ownerActivationLimiter,
    applicationDraftLimiter,
    documentUploadLimiter
} = rateLimitModule;

const buildApp = (middleware, options = {}) => {
    const app = express();

    if (options.trustProxy !== undefined) {
        app.set('trust proxy', options.trustProxy);
    }

    app.use(express.json());
    app.use(middleware);
    app.get('/test', (req, res) => {
        res.status(200).json({
            success: true,
            message: 'Request successful'
        });
    });
    app.options('/test', (req, res) => {
        res.sendStatus(204);
    });

    return app;
};

describe('Rate Limit Middleware', () => {
    it('should allow requests within the limit', async () => {
        const app = buildApp(createRateLimiter({ windowMs: 60000, max: 2 }));
        const response = await request(app).get('/test');

        expect(response.status).toBe(200);
        expect(response.body).toEqual({
            success: true,
            message: 'Request successful'
        });
    });

    it('should return rate limit headers', async () => {
        const app = buildApp(createRateLimiter({ windowMs: 60000, max: 2 }));
        const response = await request(app).get('/test');

        expect(response.headers['ratelimit-limit']).toBe('2');
        expect(response.headers['ratelimit-remaining']).toBe('1');
        expect(response.headers['ratelimit-reset']).toBeDefined();
    });

    it('should reject requests after exceeding the limit with a 429 response', async () => {
        const message = 'Too many requests, please try again later';
        const app = buildApp(createRateLimiter({ windowMs: 60000, max: 2, message }));

        await request(app).get('/test');
        await request(app).get('/test');
        const response = await request(app).get('/test');

        expect(response.status).toBe(429);
        expect(response.body).toEqual({
            success: false,
            message
        });
        expect(response.headers['ratelimit-limit']).toBe('2');
        expect(response.headers['ratelimit-remaining']).toBe('0');
        expect(response.headers['retry-after']).toBeDefined();
    });

    it('should not count or block OPTIONS preflight requests', async () => {
        const app = buildApp(createRateLimiter({ windowMs: 60000, max: 2 }));

        for (let i = 0; i < 5; i++) {
            const optionsResponse = await request(app).options('/test');
            expect(optionsResponse.status).toBe(204);
        }

        expect((await request(app).get('/test')).status).toBe(200);
        expect((await request(app).get('/test')).status).toBe(200);
        expect((await request(app).get('/test')).status).toBe(429);
    });

    it('should use trust proxy 1 to resolve the client IP without validation errors', async () => {
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
        const app = buildApp(createRateLimiter({ windowMs: 60000, max: 1 }), { trustProxy: 1 });

        const first = await request(app)
            .get('/test')
            .set('X-Forwarded-For', '203.0.113.1');
        const second = await request(app)
            .get('/test')
            .set('X-Forwarded-For', '203.0.113.1');
        const other = await request(app)
            .get('/test')
            .set('X-Forwarded-For', '203.0.113.2');

        expect(first.status).toBe(200);
        expect(second.status).toBe(429);
        expect(other.status).toBe(200);
        expect(
            consoleError.mock.calls.some(call =>
                String(call[0]).includes('ERR_ERL_UNEXPECTED_X_FORWARDED_FOR')
            )
        ).toBe(false);

        consoleError.mockRestore();
    });

    it('should resolve the client IP from the rightmost proxy entry when trust proxy is 1', async () => {
        const app = buildApp(createRateLimiter({ windowMs: 60000, max: 1 }), { trustProxy: 1 });

        const first = await request(app)
            .get('/test')
            .set('X-Forwarded-For', '198.51.100.1, 203.0.113.10');
        const spoofed = await request(app)
            .get('/test')
            .set('X-Forwarded-For', '198.51.100.2, 203.0.113.10');
        const other = await request(app)
            .get('/test')
            .set('X-Forwarded-For', '203.0.113.11');

        expect(first.status).toBe(200);
        expect(spoofed.status).toBe(429);
        expect(other.status).toBe(200);
    });

    it('should expose tuned limits for each route group', () => {
        expect(RATE_LIMITS.global.windowMs).toBe(15 * 60 * 1000);
        expect(RATE_LIMITS.global.max).toBeGreaterThanOrEqual(600);
        expect(RATE_LIMITS.auth.max).toBeLessThan(RATE_LIMITS.global.max);
        expect(RATE_LIMITS.passwordReset.max).toBeLessThan(RATE_LIMITS.auth.max);
        expect(RATE_LIMITS.ownerActivation.max).toBeLessThan(RATE_LIMITS.passwordReset.max);
        expect(RATE_LIMITS.documentUpload.max).toBeLessThan(RATE_LIMITS.global.max);
        expect(RATE_LIMITS.applicationDraft.windowMs).toBe(60 * 60 * 1000);
        expect(RATE_LIMITS.applicationDraft.max).toBe(5);
    });

    it('should apply the global limiter configuration by default', () => {
        expect(typeof limiter).toBe('function');
        expect(RATE_LIMITS.global.message).toBe('Too many requests, please try again later');
    });

    it('should create independent limiter instances from the factory', () => {
        const first = createRateLimiter({ windowMs: 60000, max: 1 });
        const second = createRateLimiter({ windowMs: 60000, max: 1 });

        expect(first).not.toBe(second);
        expect(typeof ownerActivationLimiter).toBe('function');
        expect(typeof authLimiter).toBe('function');
        expect(typeof passwordResetLimiter).toBe('function');
        expect(typeof applicationDraftLimiter).toBe('function');
        expect(typeof documentUploadLimiter).toBe('function');
    });

    it('should apply the stricter auth limiter to login routes', async () => {
        const app = express();
        app.use(express.json());
        app.use('/api/auth', authRoutes);
        app.use(GlobalError);

        let response;
        for (let i = 0; i < RATE_LIMITS.auth.max + 1; i++) {
            response = await request(app)
                .post('/api/auth/login')
                .send({ identifier: '', password: '' });
        }

        expect(response.status).toBe(429);
        expect(response.body.message).toBe(RATE_LIMITS.auth.message);
    });

    it('should skip OPTIONS preflight on auth routes', async () => {
        const app = express();
        app.use(express.json());
        app.use('/api/auth', authRoutes);

        for (let i = 0; i < 5; i++) {
            const response = await request(app).options('/api/auth/login');
            expect(response.status).not.toBe(429);
        }
    });

    it('should apply the password reset limiter to recovery routes', async () => {
        const app = express();
        app.use(express.json());
        app.use('/api/auth', authRoutes);
        app.use(GlobalError);

        let response;
        for (let i = 0; i < RATE_LIMITS.passwordReset.max + 1; i++) {
            response = await request(app)
                .post('/api/auth/forgot-password')
                .send({ email: 'invalid-email' });
        }

        expect(response.status).toBe(429);
        expect(response.body.message).toBe(RATE_LIMITS.passwordReset.message);
    });
});
