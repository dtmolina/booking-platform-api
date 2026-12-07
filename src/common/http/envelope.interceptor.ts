import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { Page } from './page';

/** Wraps every successful response as `{ data }`, or `{ data, meta }` for a Page. */
@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map((result: unknown) => {
        if (result instanceof Page) {
          return {
            data: result.items,
            meta: { page: result.page, pageSize: result.pageSize, total: result.total },
          };
        }
        return { data: result ?? null };
      }),
    );
  }
}
