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

  // TODO (notifications, spec 3.10): replace with NotificationService.unreadCount()
  protected readonly unreadCount = signal(0);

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
