import { DEFAULT_PUSH_URL } from '../notification.constants';
import type { PushPayload } from '../notification.types';

export const toFcmData = (payload: PushPayload): Record<string, string> => {
  let url = DEFAULT_PUSH_URL;
  if (payload.url != null) url = payload.url;

  const data: Record<string, string> = {
    title: payload.title,
    body: payload.body,
    url,
  };
  if (payload.notificationId) data.notificationId = payload.notificationId;
  if (payload.type) data.type = payload.type;
  if (payload.relatedId) data.relatedId = payload.relatedId;
  if (payload.icon) data.icon = payload.icon;
  if (payload.image) data.image = payload.image;
  if (payload.badge) data.badge = payload.badge;
  return data;
};
