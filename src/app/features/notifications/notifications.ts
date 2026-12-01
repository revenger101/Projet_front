import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { switchMap } from 'rxjs';
import { LoadState, withLoadState } from '../../core/firebase/firestore-utils';
import { AppNotification } from '../../core/models';
import {
  NotificationFilter,
  NotificationService,
} from '../../core/services/notification.service';
import { ALERT_ICONS, ALERT_LABELS, AlertTarget, alertTarget } from '../../core/utils/alerts';
import { dayLabel } from '../../core/utils/dates';
import { EmptyState } from '../../shared/empty-state/empty-state';
import { Skeleton } from '../../shared/skeleton/skeleton';

/** Notifications loaded per "Afficher plus". */
const PAGE_SIZE = 20;

const relative = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });

/** "à l'instant", "il y a 5 minutes", "il y a 3 heures"; null past 12 hours (the time is shown). */
function relativeTime(date: Date, now: Date): string | null {
  const minutes = Math.round((date.getTime() - now.getTime()) / 60_000);
  if (minutes > -1) return "à l'instant";
  if (minutes > -60) return relative.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  return hours > -12 ? relative.format(hours, 'hour') : null;
}

interface Row {
  notification: AppNotification;
  title: string;
  icon: string;
  target: AlertTarget;
  date: Date;
  relative: string | null;
}

interface DayGroup {
  key: string;
  label: string;
  unread: number;
  rows: Row[];
}

/**
 * Notification centre (spec 3.10): latest notifications in real time, grouped by
 * day, unread filter, mark as read. Each one opens what it is about (the budgets of
 * its month, the expense, the planned expenses).
 */
@Component({
  selector: 'app-notifications',
  imports: [
    EmptyState,
    Skeleton,
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatChipsModule,
    MatIconModule,
    MatProgressBarModule,
    MatTooltipModule,
  ],
  templateUrl: './notifications.html',
  styleUrl: './notifications.scss',
})
export class Notifications {
  private readonly service = inject(NotificationService);
  private readonly snackBar = inject(MatSnackBar);
  protected readonly unreadCount = this.service.unreadCount;

  protected readonly filterControl = new FormControl<NotificationFilter>('all', { nonNullable: true });
  protected readonly filter = signal<NotificationFilter>('all');

  constructor() {
    // Clicking the selected chip unselects it: select it again (after the
    // listbox's own update, or it would undo this one).
    this.filterControl.valueChanges.subscribe((value) => {
      if (value) this.filter.set(value);
      else queueMicrotask(() => this.filterControl.setValue(this.filter()));
    });
  }

  protected readonly max = linkedSignal({ source: this.filter, computation: () => PAGE_SIZE });
  private readonly request = computed(() => ({ filter: this.filter(), max: this.max() }));

  private readonly state = toSignal(
    toObservable(this.request).pipe(
      switchMap(({ filter, max }) => withLoadState(() => this.service.listenLatest(filter, max))),
    ),
    { initialValue: { status: 'loading' } as LoadState<AppNotification[]> },
  );

  /** Keeps the current list on screen while "Afficher plus" loads the next ones. */
  private readonly items = linkedSignal<LoadState<AppNotification[]>, AppNotification[]>({
    source: this.state,
    computation: (state, previous) => (state.status === 'ready' ? state.value : (previous?.value ?? [])),
  });

  protected readonly loading = computed(() => this.state().status === 'loading');
  protected readonly errorMessage = computed(() => {
    const state = this.state();
    return state.status === 'error' ? state.message : '';
  });
  protected readonly hasMore = computed(() => this.items().length >= this.max());

  /** Newest first, one group per day ("Aujourd'hui", "Hier", "samedi 28 novembre"). */
  protected readonly groups = computed<DayGroup[]>(() => {
    const now = new Date();
    const groups: DayGroup[] = [];
    for (const n of this.items()) {
      const date = n.createdAt?.toDate() ?? now;
      const key = date.toDateString();
      let group = groups.at(-1);
      if (group?.key !== key) {
        group = { key, label: dayLabel(date, now), unread: 0, rows: [] };
        groups.push(group);
      }
      if (!n.read) group.unread++;
      group.rows.push({
        notification: n,
        title: ALERT_LABELS[n.type] ?? 'Notification',
        icon: ALERT_ICONS[n.type] ?? 'notifications',
        target: alertTarget(n),
        date,
        relative: relativeTime(date, now),
      });
    }
    return groups;
  });

  protected readonly unreadText = computed(() => {
    const count = this.unreadCount();
    if (!count) return 'Tout est lu.';
    return count === 1 ? 'Une notification non lue.' : `${count} notifications non lues.`;
  });

  protected showMore(): void {
    this.max.update((m) => m + PAGE_SIZE);
  }

  /** Opening a notification marks it as read (the link then navigates). */
  protected open(notification: AppNotification): void {
    if (!notification.read) this.setRead(notification, true);
  }

  protected async setRead(notification: AppNotification, read: boolean): Promise<void> {
    try {
      await this.service.setRead(notification.id, read);
    } catch (error) {
      console.error(error);
      this.snackBar.open('La mise à jour a échoué.', 'OK', { duration: 5000 });
    }
  }

  protected readonly markingAll = signal(false);

  protected async markAllRead(): Promise<void> {
    this.markingAll.set(true);
    try {
      const count = await this.service.markAllRead();
      const s = count > 1 ? 's' : '';
      this.snackBar.open(`${count} notification${s} marquée${s} comme lue${s}.`, 'OK', { duration: 3000 });
    } catch (error) {
      console.error(error);
      this.snackBar.open('La mise à jour a échoué.', 'OK', { duration: 5000 });
    } finally {
      this.markingAll.set(false);
    }
  }
}
