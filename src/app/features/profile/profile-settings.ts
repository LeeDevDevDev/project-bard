import { Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthStore, UserProfile } from '../../core/auth/auth.store';
import { ToastStore } from '../../core/ui/toast.store';
import { AlertComponent } from '../../shared/ui/alert';
import { IconComponent } from '../../shared/ui/icon';
import { UserMenuComponent } from '../../shared/ui/user-menu';

@Component({
  selector: 'app-profile-settings',
  imports: [FormsModule, RouterLink, AlertComponent, IconComponent, UserMenuComponent],
  templateUrl: './profile-settings.html',
})
export class ProfileSettingsComponent {
  readonly auth = inject(AuthStore);
  private readonly toast = inject(ToastStore);

  readonly displayName = signal('');
  readonly username = signal('');
  readonly bio = signal('');
  readonly isPrivate = signal(false);

  readonly searchQuery = signal('');
  readonly searchResults = signal<UserProfile[]>([]);
  readonly isSearching = signal(false);
  readonly hasSearched = signal(false);

  constructor() {
    effect(() => {
      const p = this.auth.profile();
      if (p) {
        this.displayName.set(p.display_name);
        this.username.set(p.username);
        this.bio.set(p.bio ?? '');
        this.isPrivate.set(Boolean(p.is_private));
      }
    });
  }

  async onSaveProfile(): Promise<void> {
    const ok = await this.auth.saveProfile({
      username: this.username(),
      display_name: this.displayName(),
      bio: this.bio(),
      is_private: this.isPrivate(),
    });

    if (ok) {
      this.toast.info(`Profile updated (@${this.auth.username()}).`);
    }
  }

  async onSearchChroniclers(): Promise<void> {
    const q = this.searchQuery().trim();
    if (!q) {
      this.searchResults.set([]);
      this.hasSearched.set(false);
      return;
    }
    this.isSearching.set(true);
    const results = await this.auth.searchProfiles(q);
    this.searchResults.set(results);
    this.hasSearched.set(true);
    this.isSearching.set(false);
  }
}
