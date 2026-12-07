import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { EnvelopeInterceptor } from './common/http/envelope.interceptor';
import { createValidationPipe } from './common/http/validation';
import { Env } from './config/env';

export const API_PREFIX = 'api/v1';

/**
 * Shared HTTP setup used by main.ts and by the API tests, so tests exercise
 * the same security headers, limits, validation and error shape as production.
 */
export function configureApp(app: NestExpressApplication): INestApplication {
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.useBodyParser('json', { limit: '100kb' });
  app.useBodyParser('urlencoded', { limit: '100kb', extended: false });
  const webOrigin = config.get('WEB_ORIGIN', { infer: true });
  // Only the web app's origin gets CORS headers; any other origin gets none.
  app.enableCors({
    origin: (origin, callback) => callback(null, origin === webOrigin ? origin : false),
    credentials: true,
  });
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalInterceptors(new EnvelopeInterceptor());
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();

  if (config.get('NODE_ENV', { infer: true }) !== 'production') {
    SwaggerModule.setup('api/docs', app, createOpenApiDocument(app), {
      jsonDocumentUrl: 'api/docs/openapi.json',
    });
  }
  return app;
}

export function createOpenApiDocument(app: INestApplication) {
  const document = new DocumentBuilder()
    .setTitle('Venue booking API')
    .setDescription('REST API for the venue booking demo.')
    .setVersion('1')
    .build();
  return SwaggerModule.createDocument(app, document);
}
