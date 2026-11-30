import { apiRequest } from './http'
import { mapUpdateLogResponse } from './types'
import type { BackendUpdateLogResponse, UpdateLogResponse } from './types'

export function getMyUpdateLogs(): Promise<UpdateLogResponse> {
  return apiRequest<BackendUpdateLogResponse>('/api/logs/me').then(mapUpdateLogResponse)
}
