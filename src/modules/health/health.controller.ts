import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';

@ApiTags('health')
@Controller('health')
export class HealthController {
  /** Liveness check. A database check is added with the Prisma integration. */
  @Get()
  @ApiOkResponse({ description: 'The API is running.' })
  check(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
