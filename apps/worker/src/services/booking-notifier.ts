import { LineClient } from '@line-crm/line-sdk';

export type NotificationKind =
  | 'requested'
  | 'approved'
  | 'rescheduled'
  | 'cancelled'
  | 'rejected'
  | 'expired'
  | 'day_before'
  | 'hours_before';

export const BOOKING_NOTIFICATION_TEMPLATE_SETTING_KEY = 'booking_notification_templates';
export const BOOKING_NOTIFICATION_TEMPLATE_KINDS = [
  'requested',
  'approved',
  'rescheduled',
  'cancelled',
  'day_before',
  'hours_before',
] as const;
export type BookingNotificationTemplateKind = typeof BOOKING_NOTIFICATION_TEMPLATE_KINDS[number];

export const DEFAULT_BOOKING_NOTIFICATION_TEMPLATES: Record<BookingNotificationTemplateKind, string> = {
  requested: '予約リクエストを受け付けました。\n\nメニュー: {メニュー名}\n担当: {担当者名}\n日時: {予約日時}\n\nお店からの返信をお待ちください。',
  approved: '予約が確定しました。\n\nメニュー: {メニュー名}\n担当: {担当者名}\n日時: {予約日時}\n\n変更・キャンセルはお店に直接ご連絡ください。',
  rescheduled: '予約日時が変更されました。\n\nメニュー: {メニュー名}\n担当: {担当者名}\n日時: {予約日時}\n\n内容をご確認ください。',
  cancelled: '予約がキャンセルされました。\n\nメニュー: {メニュー名}\n担当: {担当者名}\n日時: {予約日時}\n\n内容をご確認ください。',
  day_before: '明日のご予約のお知らせです。\n\nメニュー: {メニュー名}\n担当: {担当者名}\n日時: {予約日時}',
  hours_before: '本日のご予約まであと {通知時間} 時間です。\n\nメニュー: {メニュー名}\n担当: {担当者名}\n日時: {予約日時}',
};

export const BOOKING_NOTIFICATION_TEMPLATE_VARIABLES = [
  '{予約日時}',
  '{メニュー名}',
  '{担当者名}',
  '{予約者名}',
  '{通知時間}',
] as const;

export function parseBookingNotificationTemplates(
  raw: string | null | undefined,
): Partial<Record<BookingNotificationTemplateKind, string>> {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(
      BOOKING_NOTIFICATION_TEMPLATE_KINDS
        .filter((kind) => typeof value[kind] === 'string' && value[kind] !== '')
        .map((kind) => [kind, value[kind] as string]),
    );
  } catch {
    return {};
  }
}

export function findUnknownBookingTemplateVariables(template: string): string[] {
  const allowed = new Set<string>(BOOKING_NOTIFICATION_TEMPLATE_VARIABLES);
  return [...new Set(template.match(/\{[^{}]+\}/g) ?? [])].filter((variable) => !allowed.has(variable));
}

export interface NotificationContext {
  menuName: string;
  staffName: string;
  friendName?: string;
  startsAtJst: string; // 例: "2026-05-10 14:00"
  hoursBefore: number;
}

export function renderNotificationText(
  kind: NotificationKind,
  ctx: NotificationContext,
  template?: string,
): string {
  if (kind in DEFAULT_BOOKING_NOTIFICATION_TEMPLATES) {
    const source = template ?? DEFAULT_BOOKING_NOTIFICATION_TEMPLATES[kind as BookingNotificationTemplateKind];
    const values: Record<string, string> = {
      '{予約日時}': ctx.startsAtJst,
      '{メニュー名}': ctx.menuName,
      '{担当者名}': ctx.staffName,
      '{予約者名}': ctx.friendName?.trim() || 'お客様',
      '{通知時間}': String(ctx.hoursBefore),
    };
    return Object.entries(values).reduce(
      (text, [variable, value]) => text.split(variable).join(value),
      source,
    );
  }
  const detail = `\nメニュー: ${ctx.menuName}\n担当: ${ctx.staffName}\n日時: ${ctx.startsAtJst}`;
  switch (kind) {
    case 'rejected':
      return `申し訳ありません、ご希望の枠でお取りできませんでした。\n別の日時で再度お試しください。`;
    case 'expired':
      return `予約リクエストが 24 時間返信が無かったため、期限切れになりました。${detail}`;
    default:
      return detail.trim();
  }
}

export interface SendNotificationParams {
  channelAccessToken: string;
  toLineUserId: string;
  kind: NotificationKind;
  ctx: NotificationContext;
  template?: string;
}

export async function sendBookingNotification(params: SendNotificationParams): Promise<void> {
  const text = renderNotificationText(params.kind, params.ctx, params.template);
  const client = new LineClient(params.channelAccessToken);
  await client.pushMessage(params.toLineUserId, [{ type: 'text', text }]);
}

export type BookingNotificationSender = (params: SendNotificationParams) => Promise<void>;
