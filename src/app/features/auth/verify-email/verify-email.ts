import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AuthService, authErrorMessage } from '../../../core/auth/auth.service';
import { AuthLayout } from '../auth-layout/auth-layout';

@Component({
  selector: 'app-verify-email',
  imports: [AuthLayout, MatButtonModule, MatIconModule],
  template: `
    <app-auth-layout heading="Vérifiez votre adresse email">
      <p class="auth-notice">
        <mat-icon class="filled">mark_email_unread</mat-icon>
        <span>
          Un lien de vérification a été envoyé à <strong>{{ auth.user()?.email }}</strong>.
          Cliquez dessus, puis revenez ici et appuyez sur « J'ai vérifié mon email ».
        </span>
      </p>
      @if (info(); as message) {
        <p class="form-success" role="status">{{ message }}</p>
      }
      @if (error(); as message) {
        <p class="form-error" role="alert">{{ message }}</p>
      }

      <div class="auth-actions">
        <button mat-flat-button type="button" class="auth-submit" (click)="check()" [disabled]="busy()">
          J'ai vérifié mon email
        </button>
        <button mat-stroked-button type="button" class="auth-submit" (click)="resend()" [disabled]="busy()">
          Renvoyer l'email
        </button>
      </div>

      <p authFooter>
        Mauvaise adresse ? <button mat-button type="button" (click)="logout()">Se déconnecter</button>
      </p>
    </app-auth-layout>
  `,
})
export class VerifyEmail {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly busy = signal(false);
  protected readonly info = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  async check(): Promise<void> {
    await this.run(async () => {
      if (await this.auth.refreshUser()) {
        await this.router.navigateByUrl('/dashboard');
      } else {
        this.error.set("L'adresse n'est pas encore vérifiée.");
      }
    });
  }

  async resend(): Promise<void> {
    await this.run(async () => {
      await this.auth.resendVerificationEmail();
      this.info.set('Email de vérification renvoyé.');
    });
  }

  async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.info.set(null);
    this.error.set(null);
    try {
      await action();
    } catch (e) {
      this.error.set(authErrorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
