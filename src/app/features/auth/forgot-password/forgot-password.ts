import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { AuthService, authErrorMessage } from '../../../core/auth/auth.service';
import { AuthLayout } from '../auth-layout/auth-layout';

@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, RouterLink, AuthLayout, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule],
  template: `
    <app-auth-layout
      heading="Mot de passe oublié"
      lead="Indiquez votre email : nous vous envoyons un lien pour choisir un nouveau mot de passe."
    >
      @if (sent()) {
        <!-- Same message whether or not the account exists, so nobody can probe which emails are registered. -->
        <p class="auth-notice" role="status">
          <mat-icon class="filled">mark_email_read</mat-icon>
          <span>Si un compte existe pour cette adresse, un email de réinitialisation vient d'être envoyé.</span>
        </p>
      } @else {
        <form class="auth-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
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
          <button mat-flat-button type="submit" class="auth-submit full-width" [disabled]="loading()">
            {{ loading() ? 'Envoi…' : 'Envoyer le lien' }}
          </button>
        </form>
      }

      <p authFooter><a routerLink="/login">Retour à la connexion</a></p>
    </app-auth-layout>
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
