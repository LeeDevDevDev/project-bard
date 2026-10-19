import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import { ToastStore } from '../../core/ui/toast.store';
import { AlertComponent } from '../../shared/ui/alert';
import { WorldStore } from '../worlds/world.store';

@Component({
  selector: 'app-login',
  imports: [FormsModule, AlertComponent],
  templateUrl: './login.html',
})
export class LoginComponent implements OnInit {
  readonly auth = inject(AuthStore);
  private readonly worldStore = inject(WorldStore);
  private readonly toast = inject(ToastStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly authMode = signal<'signin' | 'signup'>('signin');
  readonly email = signal('');
  readonly password = signal('');
  readonly statusMessage = signal<string | null>(null);
  readonly hasPendingInvite = signal(false);

  ngOnInit(): void {
    const mode = this.route.snapshot.queryParamMap.get('mode');
    if (mode === 'signup' || mode === 'signin') {
      this.authMode.set(mode);
    }

    const invite = this.route.snapshot.queryParamMap.get('invite');
    if (invite?.trim()) {
      this.worldStore.savePendingInviteToken(invite);
    }

    this.hasPendingInvite.set(Boolean(this.worldStore.getPendingInviteToken()));
  }

  async onGoogleSignIn(): Promise<void> {
    this.statusMessage.set(null);
    await this.auth.signInWithGoogle();
  }

  async onEmailSubmit(): Promise<void> {
    this.statusMessage.set(null);
    const emailVal = this.email().trim();
    const passVal = this.password();

    if (!emailVal || !passVal) return;

    if (this.authMode() === 'signin') {
      const ok = await this.auth.signInWithEmail(emailVal, passVal);
      if (ok) {
        this.toast.info('Signed in.');
        this.router.navigateByUrl(this.auth.needsOnboarding() ? '/onboarding' : '/dashboard');
      }
    } else {
      const ok = await this.auth.signUpWithEmail(emailVal, passVal);
      if (ok) {
        this.statusMessage.set(
          'Account created! Check your inbox if email confirmation is enabled, or sign in.'
        );
      }
    }
  }

  switchMode(mode: 'signin' | 'signup'): void {
    this.authMode.set(mode);
    this.statusMessage.set(null);
    this.auth.clearError();
  }
}
