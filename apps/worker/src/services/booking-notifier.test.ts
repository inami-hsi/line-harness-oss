import { describe, expect, test } from 'vitest';
import {
  findUnknownBookingTemplateVariables,
  parseBookingNotificationTemplates,
  renderNotificationText,
} from './booking-notifier.js';

const ctx = {
  menuName: 'カット',
  staffName: '山田',
  friendName: '佐藤',
  startsAtJst: '2026-05-10 14:00',
  hoursBefore: 2,
};

describe('renderNotificationText', () => {
  test('受付', () => {
    const text = renderNotificationText('requested', ctx);
    expect(text).toContain('予約リクエストを受け付けました');
    expect(text).toContain('カット');
    expect(text).toContain('山田');
    expect(text).toContain('2026-05-10 14:00');
    expect(text).toContain('お店からの返信をお待ちください');
  });
  test('承認', () => {
    const text = renderNotificationText('approved', ctx);
    expect(text).toContain('予約が確定しました');
    expect(text).toContain('変更・キャンセルはお店に直接ご連絡ください');
  });
  test('拒否', () => {
    expect(renderNotificationText('rejected', ctx)).toContain('お取りできませんでした');
  });
  test('日時変更', () => {
    const text = renderNotificationText('rescheduled', ctx);
    expect(text).toContain('予約日時が変更されました');
    expect(text).toContain('2026-05-10 14:00');
  });
  test('キャンセル', () => {
    const text = renderNotificationText('cancelled', ctx);
    expect(text).toContain('予約がキャンセルされました');
    expect(text).toContain('2026-05-10 14:00');
  });
  test('期限切れ', () => {
    expect(renderNotificationText('expired', ctx)).toContain('期限切れ');
  });
  test('前日リマインダ', () => {
    expect(renderNotificationText('day_before', ctx)).toContain('明日のご予約');
  });
  test('当日 N 時間前', () => {
    const t = renderNotificationText('hours_before', ctx);
    expect(t).toContain('本日のご予約まであと 2 時間');
  });
  test('カスタム文面の差し込み変数を置換する', () => {
    const text = renderNotificationText(
      'approved',
      ctx,
      '{予約者名}様 / {メニュー名} / {担当者名} / {予約日時} / {通知時間}',
    );
    expect(text).toBe('佐藤様 / カット / 山田 / 2026-05-10 14:00 / 2');
  });
  test('保存値は既知のテンプレートだけ安全に読み込む', () => {
    expect(parseBookingNotificationTemplates('{"approved":"変更文","unknown":"無視"}'))
      .toEqual({ approved: '変更文' });
    expect(parseBookingNotificationTemplates('壊れたJSON')).toEqual({});
  });
  test('未知の差し込み変数を検出する', () => {
    expect(findUnknownBookingTemplateVariables('{予約日時} {存在しない項目}'))
      .toEqual(['{存在しない項目}']);
  });
});
