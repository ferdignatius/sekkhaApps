import { api } from "./api"

export interface PointTransactionDto {
  id: string
  points: number
  points_delta?: number
  type: string
  description: string
  running_balance?: number
  created_at: string
}

interface PointsHistoryPage {
  items: PointTransactionDto[]
  has_more: boolean
  next_cursor: string | null
}

export async function getPointsHistoryPage(
  endpoint: string,
  limit = 15,
  cursor?: string | null,
  signal?: AbortSignal
): Promise<PointsHistoryPage> {
  const query = new URLSearchParams({ paginated: "true", limit: String(limit) })
  if (cursor) query.set("cursor", cursor)
  const response = await api.get<PointsHistoryPage | PointTransactionDto[] | { data: PointTransactionDto[] }>(
    `${endpoint}?${query}`,
    { signal, noCache: true }
  )
  if (Array.isArray(response)) {
    return { items: response, has_more: false, next_cursor: null }
  }
  return {
    items: "items" in response ? response.items : response.data,
    has_more: "has_more" in response && response.has_more,
    next_cursor: "next_cursor" in response ? response.next_cursor : null,
  }
}
