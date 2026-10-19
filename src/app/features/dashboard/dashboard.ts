import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import { WorldStore } from '../worlds/world.store';
import { AlertComponent } from '../../shared/ui/alert';
import { IconComponent } from '../../shared/ui/icon';

@Component({
  selector: 'app-dashboard',
  imports: [FormsModule, RouterLink, AlertComponent, IconComponent],
  templateUrl: './dashboard.html',
})
export class DashboardComponent implements OnInit {
  readonly auth = inject(AuthStore);
  readonly worldStore = inject(WorldStore);
  private readonly router = inject(Router);

  readonly showCreateWorldForm = signal(false);
  readonly worldName = signal('');
  readonly worldTagline = signal('');
  readonly worldSystem = signal('D&D 5e');
  readonly worldOverview = signal('');
  readonly worldIsPublic = signal(true);

  ngOnInit(): void {
    this.worldStore.loadDashboardWorlds();
  }

  openCreateWorld(): void {
    this.worldName.set('');
    this.worldTagline.set('');
    this.worldSystem.set('D&D 5e');
    this.worldOverview.set('');
    this.worldIsPublic.set(true);
    this.showCreateWorldForm.set(true);
  }

  async onCreateWorldSubmit(): Promise<void> {
    const created = await this.worldStore.createWorld({
      name: this.worldName(),
      tagline: this.worldTagline(),
      system: this.worldSystem(),
      overview: this.worldOverview(),
      is_public: this.worldIsPublic(),
    });

    if (created) {
      this.showCreateWorldForm.set(false);
      await this.router.navigate(this.worldStore.worldRouteCommands(created));
    }
  }
}
