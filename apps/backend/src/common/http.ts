import { ArgumentsHost, Catch, ExceptionFilter, HttpException, INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { randomUUID } from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
import { AuthRequest } from '../security/access';

@Catch()
class SafeErrors implements ExceptionFilter {
  private readonly logger = new Logger('HTTP');
  catch(error: unknown, host: ArgumentsHost) {
    const request = host.switchToHttp().getRequest<AuthRequest>();
    const response = host.switchToHttp().getResponse<Response>();
    const status = error instanceof HttpException ? error.getStatus() : 500;
    // Preserve the existing infrastructure health contract.
    if (request.path === '/health' && error instanceof HttpException) {
      response.status(status).json(error.getResponse()); return;
    }
    const details = error instanceof HttpException ? error.getResponse() : undefined;
    const message = status >= 500 ? (status === 503 ? 'Service temporarily unavailable.' : 'Internal server error.') :
      typeof details === 'string' ? details : (details as { message?: unknown })?.message ?? 'Request failed.';
    if (status >= 500) this.logger.error(JSON.stringify({ requestId: request.requestId, status }));
    response.status(status).json({ statusCode: status, message, requestId: request.requestId });
  }
}

export function configureHttp(app: INestApplication) {
  // Local Compose serves HTTP; omit upgrade-insecure-requests so local Swagger assets load.
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));
  const origin = process.env.FRONTEND_URL ?? 'http://localhost:3000';
  if (new URL(origin).origin !== origin) throw new Error('FRONTEND_URL must be one exact origin.');
  app.enableCors({ origin, methods: ['GET', 'POST', 'PATCH', 'OPTIONS'], allowedHeaders: ['Authorization', 'Content-Type'] });
  const logger = new Logger('Request');
  app.use((request: Request, response: Response, next: NextFunction) => {
    const requestId = randomUUID();
    (request as AuthRequest).requestId = requestId;
    response.setHeader('X-Request-Id', requestId);
    response.setHeader('Cache-Control', 'no-store');
    response.once('finish', () => {
      // Only the route template is logged: no URL parameters, query, headers or body.
      if (request.path !== '/health') logger.log(JSON.stringify({ requestId, method: request.method,
        route: request.route?.path ?? 'unmatched', status: response.statusCode }));
    });
    next();
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true,
    transform: true, validationError: { target: false, value: false } }));
  app.useGlobalFilters(new SafeErrors());
  const config = new DocumentBuilder().setTitle('DeskFlow API').setVersion('0.5.0')
    .setDescription('EMPLOYEE owns tickets. AGENT/ADMIN support all tickets. ADMIN manages roles. Screenshots follow ticket visibility. Errors contain statusCode, message and requestId. Assignment emails are queued after commit.')
    .addBearerAuth().build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config), {
    swaggerOptions: { persistAuthorization: false }, jsonDocumentUrl: 'api/docs-json',
  });
}
