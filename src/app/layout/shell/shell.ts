import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { filter, map, pairwise, startWith } from 'rxjs';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSidenavContent, MatSidenavModule } from '@angular/material/sidenav';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AuthService } from '../../core/auth/auth.service';
import { AlertService } from '../../core/services/alert.service';
import { NotificationService, UNREAD_LIMIT } from '../../core/services/notification.service';
import { THEME_LABELS, ThemeMode, ThemeService } from '../../core/theme/theme.service';
import { initialsOf } from '../../core/utils/text';
import { TransactionDialogLauncher } from '../../features/transactions/transaction-dialog/transaction-dialog-launcher';
import { Logo } from '../../shared/logo/logo';

interface NavItem {
  path: string;
  label: string;
  icon: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

/** Phones and small tablets: bottom bar + drawer over the page (Material 3 "compact"/"medium"). */
const COMPACT_QUERY = '(max-width: 839.98px)';

const DASHBOARD: NavItem = { path: '/dashboard', label: 'Tableau de bord', icon: 'dashboard' };
const TRANSACTIONS: NavItem = { path: '/transactions', label: 'Transactions', icon: 'receipt_long' };
const BUDGETS: NavItem = { path: '/budgets', label: 'Budgets', icon: 'savings' };

@Component({
  selector: 'app-shell',
  imports: [
    NgTemplateOutlet,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    Logo,
    MatBadgeModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatSidenavModule,
    MatTooltipModule,
  ],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class Shell {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly transactionDialog = inject(TransactionDialogLauncher);

  /** true on phones: bottom bar, and the menu becomes a drawer over the page. */
  protected readonly isCompact = toSignal(
    inject(BreakpointObserver).observe(COMPACT_QUERY).pipe(map((r) => r.matches)),
    { initialValue: false },
  );
  /** Drawer state on phones (closed at start: the bottom bar's « Menu » opens it). */
  protected readonly menuOpened = signal(false);
  protected readonly sidenavOpened = computed(() => !this.isCompact() || this.menuOpened());

  /** true once the page has scrolled: toolbar border, and on phones the page title replaces the brand. */
  protected readonly scrolled = signal(false);
  private readonly frame = viewChild(MatSidenavContent);
  private readonly main = viewChild<ElementRef<HTMLElement>>('main');
  private readonly injector = inject(Injector);

  /** Title of the current route (shown in the toolbar on phones). */
  protected readonly pageTitle = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      startWith(null),
      map(() => {
        let route = this.router.routerState.snapshot.root;
        while (route.firstChild) route = route.firstChild;
        return route.title ?? '';
      }),
    ),
    { initialValue: '' },
  );

  protected readonly initials = computed(() =>
    initialsOf(this.auth.user()?.displayName, this.auth.user()?.email),
  );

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

  protected readonly navGroups: NavGroup[] = [
    {
      label: 'Suivi',
      items: [DASHBOARD, TRANSACTIONS, { path: '/reports', label: 'Rapports', icon: 'analytics' }],
    },
    {
      label: 'Planifier',
      items: [BUDGETS, { path: '/planned', label: 'Dépenses planifiées', icon: 'event_repeat' }],
    },
    {
      label: 'Paramètres',
      items: [
        { path: '/categories', label: 'Catégories', icon: 'category' },
        { path: '/import', label: 'Import CSV', icon: 'upload_file' },
        { path: '/profile', label: 'Profil et alertes', icon: 'manage_accounts' },
      ],
    },
  ];

  /** Bottom bar on phones, around the central « Ajouter » button. */
  protected readonly bottomStart: NavItem[] = [{ ...DASHBOARD, label: 'Accueil' }, TRANSACTIONS];
  protected readonly bottomEnd: NavItem[] = [BUDGETS];

  constructor() {
    // Starts the alert watcher (budgets, planned expenses) for the signed-in area.
    inject(AlertService);

    // A new page starts at the top (the frame scrolls, not the window),
    // and on phones following a link closes the drawer.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.frame()?.scrollTo({ top: 0 });
        this.menuOpened.set(false);
      });

    // Another page (not a change of its filters): the focus goes to its title, so a
    // screen reader announces it and the next Tab starts in the page, not in the menu.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        map((e) => e.urlAfterRedirects.split(/[?#]/)[0]),
        pairwise(), // not on the first page: the skip link stays the first Tab stop
        filter(([previous, next]) => previous !== next),
        takeUntilDestroyed(),
      )
      .subscribe(() => afterNextRender(() => this.focusHeading(), { injector: this.injector }));

    effect((onCleanup) => {
      const frame = this.frame();
      if (!frame) return;
      const element = frame.getElementRef().nativeElement;
      const sub = frame.elementScrolled().subscribe(() => this.scrolled.set(element.scrollTop > 56));
      onCleanup(() => sub.unsubscribe());
    });
  }

  /** « Aller au contenu »: skips the menu and the toolbar. */
  protected skipToContent(event: Event): void {
    event.preventDefault();
    this.focusHeading();
  }

  /** The page's h1, else the <main> itself. */
  private focusHeading(): void {
    const main = this.main()?.nativeElement;
    if (!main) return;
    const heading = main.querySelector<HTMLElement>('h1');
    if (heading && !heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
    (heading ?? main).focus({ preventScroll: true });
  }

  protected addExpense(): void {
    void this.transactionDialog.open();
  }

  protected async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }
}
