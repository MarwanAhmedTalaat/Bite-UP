
const request = require('supertest');
process.env.CLIENT_ORIGINS = 'http://localhost:5173, https://app.biteup.test';

const app = require('../../../src/app');

describe('Security Middleware Integration', () => {
    describe('Helmet', () => {
        it('should include security headers in responses', async () => {
            const response = await request(app).get('/health');

            expect(response.headers['x-content-type-options']).toBe('nosniff');
            expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
            expect(response.headers['content-security-policy']).toBeDefined();
        });
    });

    describe('CORS', () => {
        it('should allow requests from configured origins', async () => {
            const response = await request(app)
                .get('/health')
                .set('Origin', 'http://localhost:5173');

            expect(response.headers['access-control-allow-origin'])
                .toBe('http://localhost:5173');
        });

        it('should not allow unconfigured origins', async () => {
            const response = await request(app)
                .get('/health')
                .set('Origin', 'http://untrusted.example');

            expect(response.headers['access-control-allow-origin'])
                .toBeUndefined();
        });

        it('should allow every configured origin with credentials', async () => {
            for (const origin of ['http://localhost:5173', 'https://app.biteup.test']) {
                const response = await request(app)
                    .get('/health')
                    .set('Origin', origin);

                expect(response.headers['access-control-allow-origin']).toBe(origin);
                expect(response.headers['access-control-allow-credentials']).toBe('true');
            }
        });

        it('should answer preflight OPTIONS for the frontend origin', async () => {
            for (const origin of ['http://localhost:5173', 'https://app.biteup.test']) {
                const response = await request(app)
                    .options('/api/notifications/64b000000000000000000010/read')
                    .set('Origin', origin)
                    .set('Access-Control-Request-Method', 'PATCH')
                    .set('Access-Control-Request-Headers', 'authorization,content-type');

                expect(response.status).toBe(204);
                expect(response.headers['access-control-allow-origin']).toBe(origin);
                expect(response.headers['access-control-allow-credentials']).toBe('true');
                expect(response.headers['access-control-allow-methods'])
                    .toContain('PATCH');
                expect(response.headers['access-control-allow-headers'].toLowerCase())
                    .toContain('authorization');
            }
        });

        it('should not grant preflight access to unconfigured origins', async () => {
            const response = await request(app)
                .options('/api/notifications')
                .set('Origin', 'http://untrusted.example')
                .set('Access-Control-Request-Method', 'GET');

            expect(response.headers['access-control-allow-origin']).toBeUndefined();
        });
    });
});
