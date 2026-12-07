/** Return a Page from a controller to get `{ data, meta }` with pagination meta. */
export class Page<T> {
  constructor(
    readonly items: T[],
    readonly page: number,
    readonly pageSize: number,
    readonly total: number,
  ) {}
}
