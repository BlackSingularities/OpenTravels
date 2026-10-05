/** Walks a paginated list endpoint (`{ items, totalPages }`) and returns every item. */
export async function fetchAllPages<T>(
  list: (params: Record<string, unknown>) => Promise<{ items: T[]; totalPages: number }>,
  params: Record<string, unknown> = {},
  perPage = 500,
): Promise<T[]> {
  const first = await list({ ...params, page: 1, per_page: perPage })
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, i) => list({ ...params, page: i + 2, per_page: perPage })),
  )
  return [first, ...rest].flatMap(p => p.items)
}
