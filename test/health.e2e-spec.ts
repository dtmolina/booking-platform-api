import { Controller, Get, INestApplication, Module } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { DomainError } from '../src/common/errors';

@Controller('test-errors')
class ErrorsController {
  @Get('domain')
  domain(): never {
    throw new DomainError('SLOT_TAKEN', 'That session was just booked.', 409);
  }

  @Get('crash')
  crash(): never {
    throw new Error('database password is hunter2');
  }
}

@Module({ controllers: [ErrorsController] })
class ErrorsModule {}

describe('HTTP foundation', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, ErrorsModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({
      bodyParser: false,
      logger: false,
    });
    configureApp(app as NestExpressApplication);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health returns the data envelope', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body).toEqual({ data: { status: 'ok', database: 'ok' } });
  });

  it('sets security headers and a request ID, and hides the framework', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-request-id']).toMatch(/^[A-Za-z0-9-]{8,64}$/);
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('reuses a well-formed incoming request ID and replaces a malformed one', async () => {
    const good = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('X-Request-Id', 'abc-12345678');
    expect(good.headers['x-request-id']).toBe('abc-12345678');
    const bad = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('X-Request-Id', '<script>');
    expect(bad.headers['x-request-id']).not.toBe('<script>');
  });

  it('returns the error envelope for unknown routes', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/nope').expect(404);
    expect(res.body.error).toMatchObject({ code: 'NOT_FOUND' });
    expect(typeof res.body.error.requestId).toBe('string');
  });

  it('maps domain errors to their code and status', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/test-errors/domain').expect(409);
    expect(res.body.error).toMatchObject({
      code: 'SLOT_TAKEN',
      message: 'That session was just booked.',
    });
  });

  it('hides internal error details', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/test-errors/crash').expect(500);
    expect(res.body.error).toMatchObject({ code: 'INTERNAL' });
    expect(JSON.stringify(res.body)).not.toContain('hunter2');
  });

  it('rejects bodies over 100 KB', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ blob: 'x'.repeat(110 * 1024) }));
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('allows CORS only for the web origin', async () => {
    const ok = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:3000');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    const other = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'https://evil.example');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });
});
