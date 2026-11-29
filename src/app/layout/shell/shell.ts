import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { map } from 'rxjs';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatMenuModule } from '@angular/material/menu';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { AuthService } from '../../core/auth/auth.service';
import { AlertService } from '../../core/services/alert.service';
import { NotificationService, UNREAD_LIMIT } from '../../core/services/notification.service';
import { THEME_LABELS, ThemeMode, ThemeService } from '../../core/theme/theme.service';

interface NavItem {
  path: string;
  label: string;
  icon: string;
}

@Component({
  selector: 'app-shell',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatBadgeModule,
    MatButtonModule,
    MatIconModule,
    MatListModule,
    MatMenuModule,
    MatSidenavModule,
    MatToolbarModule,
  ],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** true on phones: the menu becomes an "over" drawer instead of a fixed side panel. */
  protected readonly isHandset = toSignal(
    inject(BreakpointObserver).observe(Breakpoints.Handset).pipe(map((r) => r.matches)),
    { initialValue: false },
  );
  protected readonly menuOpened = signal(true);
  protected readonly sidenavOpened = computed(() => !this.isHandset() || this.menuOpened());

  protected readonly unreadCount = inject(NotificationService).unreadCount;
  /** "99+" once the listener's limit is reached. */
  protected readonly unreadBadge = computed(() =>
    this.unreadCount() >= UNREAD_LIMIT ? `${UNREAD_LIMIT - 1}+` : String(this.unreadCount()),
  );

  protected readonly theme = inject(ThemeService);
  protected readonly themeLabels = THEME_LABELS;
  protected readonly themeOptions: { mode: ThemeMode; label: string; icon: string }[] = [
    { mode: 'system', label: THEME_LABELS.system, icon: 'brightness_auto' },
    { mode: 'light', label: THEME_LABELS.light, icon: 'light_mode' },
    { mode: 'dark', label: THEME_LABELS.dark, icon: 'dark_mode' },
  ];
  protected readonly themeIcon = computed(
    () => this.themeOptions.find((o) => o.mode === this.theme.mode())!.icon,
  );

  constructor() {
    // Starts the alert watcher (budgets, planned expenses) for the signed-in area.
    inject(AlertService);
  }

  protected readonly navItems: NavItem[] = [
    { path: '/dashboard', label: 'Tableau de bord', icon: 'dashboard' },
    { path: '/transactions', label: 'Transactions', icon: 'receipt_long' },
    { path: '/budgets', label: 'Budgets', icon: 'savings' },
    { path: '/planned', label: 'Planification', icon: 'event_repeat' },
    { path: '/reports', label: 'Rapports', icon: 'analytics' },
    { path: '/categories', label: 'Catégories', icon: 'category' },
    { path: '/import', label: 'Import CSV', icon: 'upload_file' },
  ];

  protected closeOnHandset(): void {
    if (this.isHandset()) this.menuOpened.set(false);
  }

  protected async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }
}
