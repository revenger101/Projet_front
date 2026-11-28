import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { AuthService, authErrorMessage } from '../../../core/auth/auth.service';

@Component({
  selector: 'app-verify-email',
  imports: [MatButtonModule, MatCardModule, MatIconModule],
  template: `
    <main class="auth-page">
      <mat-card class="auth-card" appearance="outlined">
        <mat-card-header>
          <mat-icon mat-card-avatar>mark_email_unread</mat-icon>
          <mat-card-title>Vérifiez votre adresse email</mat-card-title>
          <mat-card-subtitle>{{ auth.user()?.email }}</mat-card-subtitle>
        </mat-card-header>

        <mat-card-content>
          <p>
            Un lien de vérification vous a été envoyé. Cliquez dessus, puis revenez ici
            et appuyez sur « J'ai vérifié mon email ».
          </p>
          @if (info(); as message) {
            <p class="form-success" role="status">{{ message }}</p>
          }
          @if (error(); as message) {
            <p class="form-error" role="alert">{{ message }}</p>
          }
        </mat-card-content>

        <mat-card-actions class="auth-actions">
          <button mat-flat-button (click)="check()" [disabled]="busy()">J'ai vérifié mon email</button>
          <button mat-button (click)="resend()" [disabled]="busy()">Renvoyer l'email</button>
          <button mat-button (click)="logout()">Se déconnecter</button>
        </mat-card-actions>
      </mat-card>
    </main>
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
