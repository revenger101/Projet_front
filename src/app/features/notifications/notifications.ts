import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { switchMap } from 'rxjs';
import { LoadState, withLoadState } from '../../core/firebase/firestore-utils';
import { AlertType, AppNotification } from '../../core/models';
import {
  NotificationFilter,
  NotificationService,
} from '../../core/services/notification.service';
import { ALERT_LABELS, ALERT_ROUTES } from '../../core/utils/alerts';

/** Notifications loaded per "Afficher plus". */
const PAGE_SIZE = 20;

/** Icon of each type; budget alerts also wear the status color (always with icon + label). */
const ALERT_ICONS: Record<AlertType, { icon: string; tone: string }> = {
  budget_exceeded: { icon: 'error', tone: 'status-exceeded' },
  budget_threshold: { icon: 'warning', tone: 'status-warning' },
  unusual: { icon: 'trending_up', tone: '' },
  planned_due: { icon: 'event', tone: '' },
};

const relative = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });

/** "il y a 5 minutes", "il y a 3 heures", "hier"; null beyond 6 days (a date is shown instead). */
function relativeTime(date: Date, now: Date): string | null {
  const minutes = Math.round((date.getTime() - now.getTime()) / 60_000);
  if (minutes > -1) return "à l'instant";
  if (minutes > -60) return relative.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (hours > -24) return relative.format(hours, 'hour');
  const days = Math.round(hours / 24);
  return days >= -6 ? relative.format(days, 'day') : null;
}

/**
 * Notification centre (spec 3.10): latest notifications in real time, unread
 * filter, mark as read. Clicking one opens the page it is about.
 */
@Component({
  selector: 'app-notifications',
  imports: [
    DatePipe,
    RouterLink,
    MatButtonModule,
    MatButtonToggleModule,
    MatCardModule,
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

  protected readonly filter = signal<NotificationFilter>('all');
  protected readonly max = signal(PAGE_SIZE);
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

  protected readonly rows = computed(() => {
    const now = new Date();
    return this.items().map((n) => {
      const date = n.createdAt?.toDate() ?? now;
      return {
        notification: n,
        title: ALERT_LABELS[n.type] ?? 'Notification',
        route: ALERT_ROUTES[n.type] ?? '/dashboard',
        ...(ALERT_ICONS[n.type] ?? { icon: 'notifications', tone: '' }),
        date,
        relative: relativeTime(date, now),
      };
    });
  });

  protected setFilter(filter: NotificationFilter): void {
    this.filter.set(filter);
    this.max.set(PAGE_SIZE);
  }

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
      this.snackBar.open(
        `${count} notification${count > 1 ? 's' : ''} marquée${count > 1 ? 's' : ''} comme lue${count > 1 ? 's' : ''}.`,
        'OK',
        { duration: 3000 },
      );
    } catch (error) {
      console.error(error);
      this.snackBar.open('La mise à jour a échoué.', 'OK', { duration: 5000 });
    } finally {
      this.markingAll.set(false);
    }
  }
}
