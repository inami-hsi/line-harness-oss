import { beforeEach, describe, expect, test, vi } from 'vitest';

const availabilityMocks = {
  computeSlots: vi.fn(),
  getAvailability: vi.fn(),
};
vi.mock('../services/availability.js', () => availabilityMocks);

const calendarMocks = {
  getStaffCalendarConnection: vi.fn(),
  removeBookingFromGoogle: vi.fn(),
  syncConfirmedBookingToGoogle: vi.fn(),
  updateBookingTimeInGoogle: vi.fn(),
  verifyStaffCalendarConnection: vi.fn(),
};
vi.mock('../services/booking-calendar-sync.js', () => calendarMocks);

const confirmationMocks = { insertConfirmationReminders: vi.fn() };
vi.mock('../services/booking-confirm.js', () => confirmationMocks);

const notifierMocks = { sendBookingNotification: vi.fn() };
vi.mock('../services/booking-notifier.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../services/booking-notifier.js')>(),
  ...notifierMocks,
}));

const { default: booking } = await import('./booking.js');

const row = {
  id: 'booking-1',
  status: 'confirmed',
  staff_id: 'staff-1',
  menu_id: 'menu-1',
  starts_at: '2026-10-28T01:00:00.000Z',
  ends_at: '2026-10-28T02:00:00.000Z',
  external_event_id: 'event-1',
  duration_minutes: 60,
  buffer_after_minutes: 0,
};

function db(changes = 1): D1Database {
  return {
    prepare(sql: string) {
      const statement = {
        bind() { return statement; },
        first: async () => sql.includes('COALESCE(sm.override_duration_minutes')
          ? row
          : {
              starts_at: '2026-10-28T02:00:00.000Z',
              menu_name: '個別相談',
              staff_name: '担当者',
              channel_access_token: 'token',
              line_user_id: 'U123',
            },
        run: async () => ({ meta: { changes } }),
      };
      return statement;
    },
  } as unknown as D1Database;
}

function executionContext(waits: Promise<unknown>[]): ExecutionContext {
  return {
    waitUntil(promise) { waits.push(promise); },
    passThroughOnException() {},
    props: {},
  } as ExecutionContext;
}

beforeEach(() => {
  vi.clearAllMocks();
  availabilityMocks.getAvailability.mockResolvedValue({
    by_staff: [{ staff_id: 'staff-1', slots: [{ date: '2099-10-28', start: '11:00', end: '12:00' }] }],
    calendar_sync: [],
  });
  calendarMocks.updateBookingTimeInGoogle.mockResolvedValue(true);
  confirmationMocks.insertConfirmationReminders.mockResolvedValue(2);
  notifierMocks.sendBookingNotification.mockResolvedValue(undefined);
});

describe('PATCH /api/booking/admin/requests/:id/schedule', () => {
  test('確定予約のDB・Google予定・リマインド・LINE通知を更新する', async () => {
    const waits: Promise<unknown>[] = [];
    const res = await booking.request(
      '/api/booking/admin/requests/booking-1/schedule?account_id=account-1',
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ starts_at: '2099-10-28T02:00:00.000Z' }),
      },
      { DB: db() },
      executionContext(waits),
    );

    expect(res.status).toBe(200);
    expect(calendarMocks.updateBookingTimeInGoogle).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'booking-1',
      '2099-10-28T02:00:00.000Z',
      '2099-10-28T03:00:00.000Z',
    );
    expect(confirmationMocks.insertConfirmationReminders).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ bookingId: 'booking-1' }),
    );
    await Promise.all(waits);
    expect(notifierMocks.sendBookingNotification).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'rescheduled' }),
    );
  });

  test('空いていない日時はGoogle予定を変更せず拒否する', async () => {
    availabilityMocks.getAvailability.mockResolvedValue({ by_staff: [], calendar_sync: [] });
    const res = await booking.request(
      '/api/booking/admin/requests/booking-1/schedule?account_id=account-1',
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ starts_at: '2099-10-28T02:00:00.000Z' }),
      },
      { DB: db() },
      executionContext([]),
    );

    expect(res.status).toBe(422);
    expect(calendarMocks.updateBookingTimeInGoogle).not.toHaveBeenCalled();
  });
});
