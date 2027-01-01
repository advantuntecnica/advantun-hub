import type { ReminderItem } from '../shared/types';

export function findDueReminders(reminders: ReminderItem[], now = Date.now()): ReminderItem[] {
  return reminders.filter(
    (r) =>
      !r.completed &&
      typeof r.dueAt === 'number' &&
      Number.isFinite(r.dueAt) &&
      r.dueAt <= now &&
      (!r.notifiedAt || r.notifiedAt < r.dueAt),
  );
}

export interface ReminderSchedulerOptions {
  getReminders: () => ReminderItem[];
  markNotified: (ids: string[], now: number) => void;
  onDue: (reminder: ReminderItem) => void;
}

export class ReminderScheduler {
  private bootTimer: NodeJS.Timeout | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(private opts: ReminderSchedulerOptions) {}

  public start(): void {
    this.stop();
    this.stopped = false;
    this.bootTimer = setTimeout(() => {
      this.bootTimer = null;
      if (!this.stopped) this.check();
    }, 5000);
    this.pollTimer = setInterval(() => {
      if (!this.stopped) this.check();
    }, 15000);
  }

  public stop(): void {
    this.stopped = true;
    if (this.bootTimer) {
      clearTimeout(this.bootTimer);
      this.bootTimer = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  public check(now = Date.now()): ReminderItem[] {
    const due = findDueReminders(this.opts.getReminders() || [], now);
    if (due.length === 0) return [];
    this.opts.markNotified(
      due.map((r) => r.id),
      now,
    );
    for (const item of due) {
      this.opts.onDue(item);
    }
    return due;
  }
}
