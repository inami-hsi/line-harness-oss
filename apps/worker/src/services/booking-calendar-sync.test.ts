import { afterEach, describe, expect, test, vi } from 'vitest';
import { getStaffGoogleBusy, updateBookingTimeInGoogle } from './booking-calendar-sync.js';

afterEach(() => vi.unstubAllGlobals());

describe('getStaffGoogleBusy', () => {
  test('主カレンダーと追加カレンダーの予定をまとめて返す', async () => {
    const connection = {
      id: 'connection-1',
      calendar_id: 'primary',
      busy_calendar_ids_json: JSON.stringify(['secondary@example.com', 'primary']),
      auth_type: 'access_token',
      access_token: 'token',
      refresh_token: null,
    };
    const db = {
      prepare: () => ({ bind() { return this; }, first: async () => connection }),
    } as unknown as D1Database;
    const requestedCalendars: string[] = [];
    const requestedRanges: Array<{ timeMin: string; timeMax: string }> = [];
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).endsWith('/freeBusy')) {
        const body = JSON.parse(String(init?.body)) as {
          items: Array<{ id: string }>;
          timeMin: string;
          timeMax: string;
        };
        const id = body.items[0].id;
        requestedCalendars.push(id);
        requestedRanges.push({ timeMin: body.timeMin, timeMax: body.timeMax });
        const hour = id === 'primary' ? '01' : '03';
        return new Response(JSON.stringify({
          calendars: { [id]: { busy: [{ start: `2026-10-24T${hour}:00:00Z`, end: `2026-10-24T${hour}:30:00Z` }] } },
        }));
      }
      return new Response(JSON.stringify({ items: [] }));
    }));

    const busy = await getStaffGoogleBusy(db, {}, {
      lineAccountId: 'account-1',
      staffId: 'staff-1',
      timeMin: '2026-10-24T00:00:00Z',
      timeMax: '2026-10-25T00:00:00Z',
    });

    expect(requestedCalendars.sort()).toEqual(['primary', 'secondary@example.com']);
    expect(requestedRanges).toEqual([
      { timeMin: '2026-10-23T23:30:00.000Z', timeMax: '2026-10-25T00:30:00.000Z' },
      { timeMin: '2026-10-23T23:30:00.000Z', timeMax: '2026-10-25T00:30:00.000Z' },
    ]);
    expect(busy).toEqual([
      { start: '2026-10-24T00:30:00.000Z', end: '2026-10-24T02:00:00.000Z' },
      { start: '2026-10-24T02:30:00.000Z', end: '2026-10-24T04:00:00.000Z' },
    ]);
  });
});

describe('updateBookingTimeInGoogle', () => {
  test('予約に保存されたカレンダーとイベントを更新する', async () => {
    const db = {
      prepare: () => ({
        bind() { return this; },
        first: async () => ({
          external_event_id: 'event-1',
          external_calendar_id: 'primary',
          id: 'connection-1',
          auth_type: 'access_token',
          access_token: 'token',
          refresh_token: null,
        }),
      }),
    } as unknown as D1Database;
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(updateBookingTimeInGoogle(
      db,
      {},
      'booking-1',
      '2026-10-28T02:00:00.000Z',
      '2026-10-28T03:00:00.000Z',
    )).resolves.toBe(true);

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/calendars/primary/events/event-1'),
      expect.objectContaining({ method: 'PATCH' }),
    );
  });
});
