import { Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import { IconComponent } from '../../shared/ui/icon';
import { WorldInvitePreview, WorldStore } from './world.store';

@Component({
  selector: 'app-world-invite',
  imports: [RouterLink, IconComponent],
  templateUrl: './world-invite.html',
})
export class WorldInviteComponent implements OnInit {
  readonly auth = inject(AuthStore);
  readonly worldStore = inject(WorldStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly isLoading = signal(true);
  readonly inviteToken = signal('');
  readonly preview = signal<WorldInvitePreview | null>(null);

  async ngOnInit(): Promise<void> {
    await this.auth.ensureInitialized();

    const token = (this.route.snapshot.paramMap.get('token') ?? '').trim();
    this.inviteToken.set(token);

    if (!token) {
      this.isLoading.set(false);
      return;
    }

    const loaded = await this.worldStore.fetchInvitePreview(token);
    this.preview.set(loaded);
    this.isLoading.set(false);

    if (loaded && !loaded.is_already_member) {
      this.worldStore.savePendingInviteToken(token);
    }
  }

  async onAcceptInvite(): Promise<void> {
    const token = this.inviteToken();
    if (!token) return;

    const result = await this.worldStore.acceptWorldInvite(token);
    if (result) {
      await this.router.navigate(['/worlds', result.ownerUsername, result.worldSlug]);
    }
  }

  async onDeclineInvite(): Promise<void> {
    this.worldStore.declinePendingInvite();
    await this.router.navigateByUrl('/dashboard');
  }

  async goToLogin(mode: 'signin' | 'signup'): Promise<void> {
    const token = this.inviteToken();
    if (token) {
      this.worldStore.savePendingInviteToken(token);
    }
    await this.router.navigate(['/login'], {
      queryParams: { mode, invite: token || undefined },
    });
  }
}
