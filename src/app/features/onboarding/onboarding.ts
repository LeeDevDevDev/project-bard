import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import { ToastStore } from '../../core/ui/toast.store';
import { AlertComponent } from '../../shared/ui/alert';

@Component({
  selector: 'app-onboarding',
  imports: [FormsModule, AlertComponent],
  templateUrl: './onboarding.html',
})
export class OnboardingComponent implements OnInit {
  readonly auth = inject(AuthStore);
  private readonly toast = inject(ToastStore);
  private readonly router = inject(Router);

  readonly displayName = signal('');
  readonly username = signal('');
  readonly bio = signal('');

  ngOnInit(): void {
    const user = this.auth.user();
    const existingProfile = this.auth.profile();

    const defaultName =
      existingProfile?.display_name ||
      (user?.user_metadata?.['full_name'] as string) ||
      (user?.user_metadata?.['name'] as string) ||
      user?.email?.split('@')[0] ||
      '';

    const emailPrefix = (user?.email ?? '')
      .split('@')[0]
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 20);

    this.displayName.set(defaultName);
    this.username.set(existingProfile?.username || emailPrefix);
    this.bio.set(existingProfile?.bio || '');
  }

  async onCompleteSetup(): Promise<void> {
    const ok = await this.auth.saveProfile({
      username: this.username(),
      display_name: this.displayName(),
      bio: this.bio(),
    });

    if (ok) {
      this.toast.info(`Welcome to Bard, @${this.auth.username()}!`);
      await this.router.navigateByUrl('/dashboard');
    }
  }
}
