// お知らせの API（GET /notifications、POST /notifications/read）
import { apiGet, apiPost } from './client';
import type { MarkNotificationsReadRequest, NotificationList, UnreadNotificationCount } from '@scb/shared';

export function fetchNotifications(): Promise<NotificationList> {
  return apiGet<NotificationList>('/notifications');
}

export function markNotificationsRead(ids: string[]): Promise<UnreadNotificationCount> {
  const body: MarkNotificationsReadRequest = { ids };
  return apiPost<UnreadNotificationCount>('/notifications/read', body);
}
