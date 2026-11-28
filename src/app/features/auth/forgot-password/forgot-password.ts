import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { AuthService, authErrorMessage } from '../../../core/auth/auth.service';

@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, RouterLink, MatButtonModule, MatCardModule, MatFormFieldModule, MatInputModule, MatProgressBarModule],
  template: `
    <main class="auth-page">
      <mat-card class="auth-card" appearance="outlined">
        @if (loading()) {
          <mat-progress-bar mode="indeterminate" />
        }
        <mat-card-header>
          <mat-card-title>Mot de passe oublié</mat-card-title>
          <mat-card-subtitle>Recevez un lien de réinitialisation par email</mat-card-subtitle>
        </mat-card-header>

        <mat-card-content>
          @if (sent()) {
            <!-- Same message whether or not the account exists, so nobody can probe which emails are registered. -->
            <p class="form-success" role="status">
              Si un compte existe pour cette adresse, un email de réinitialisation vient d'être envoyé.
            </p>
          } @else {
            <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
              <mat-form-field appearance="outline" class="full-width">
                <mat-label>Email</mat-label>
                <input matInput type="email" formControlName="email" autocomplete="email" />
                @if (form.controls.email.hasError('required')) {
                  <mat-error>L'email est obligatoire.</mat-error>
                } @else if (form.controls.email.hasError('email')) {
                  <mat-error>Format d'email invalide.</mat-error>
                }
              </mat-form-field>
              @if (error(); as message) {
                <p class="form-error" role="alert">{{ message }}</p>
              }
              <button mat-flat-button type="submit" class="full-width" [disabled]="loading()">Envoyer le lien</button>
            </form>
          }
        </mat-card-content>

        <mat-card-actions class="auth-links">
          <a mat-button routerLink="/login">Retour à la connexion</a>
        </mat-card-actions>
      </mat-card>
    </main>
  `,
})
export class ForgotPassword {
  private readonly auth = inject(AuthService);

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
  });
  protected readonly loading = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal<string | null>(null);

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    try {
      await this.auth.sendPasswordReset(this.form.getRawValue().email);
      this.sent.set(true);
    } catch (e) {
      const code = (e as { code?: string })?.code;
      // Don't reveal whether the account exists.
      if (code === 'auth/user-not-found') this.sent.set(true);
      else this.error.set(authErrorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }
}
