import { Component, computed, effect, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import { WorldStore } from '../../core/worlds/world.store';
import { AlertComponent } from '../../shared/ui/alert';
import { IconComponent } from '../../shared/ui/icon';

export type WorldSection = 'overview' | 'campaigns' | 'characters' | 'items' | 'locations' | 'events';

@Component({
  selector: 'app-world-detail',
  imports: [FormsModule, RouterLink, AlertComponent, IconComponent],
  templateUrl: './world-detail.html',
})
export class WorldDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  readonly auth = inject(AuthStore);
  readonly worldStore = inject(WorldStore);

  readonly activeSection = signal<WorldSection>('overview');
  readonly selectedCampaignId = signal<string>('all');

  // Edit World Overview State
  readonly isEditingWorld = signal(false);
  readonly editName = signal('');
  readonly editTagline = signal('');
  readonly editSystem = signal('');
  readonly editOverview = signal('');
  readonly editIsPublic = signal(true);

  // Create Campaign inside World State
  readonly showNewCampaignForm = signal(false);
  readonly campaignName = signal('');
  readonly campaignSummary = signal('');
  readonly campaignStatus = signal<'Active' | 'Planning' | 'Completed'>('Active');

  readonly selectedCampaign = computed(() => {
    const id = this.selectedCampaignId();
    if (id === 'all') return null;
    return this.worldStore.activeWorldCampaigns().find((c) => c.id === id) ?? null;
  });

  constructor() {
    effect(() => {
      const w = this.worldStore.activeWorld();
      if (w && !this.isEditingWorld()) {
        this.editName.set(w.name);
        this.editTagline.set(w.tagline);
        this.editSystem.set(w.system);
        this.editOverview.set(w.overview);
        this.editIsPublic.set(w.is_public);
      }
    });
  }

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const worldId = params.get('worldId');
      if (worldId) {
        this.selectedCampaignId.set('all');
        this.activeSection.set('overview');
        this.worldStore.loadWorldById(worldId);
      }
    });
  }

  openWorldEditor(): void {
    const w = this.worldStore.activeWorld();
    if (!w) return;
    this.editName.set(w.name);
    this.editTagline.set(w.tagline);
    this.editSystem.set(w.system);
    this.editOverview.set(w.overview);
    this.editIsPublic.set(w.is_public);
    this.isEditingWorld.set(true);
  }

  async onSaveWorldOverview(): Promise<void> {
    const w = this.worldStore.activeWorld();
    if (!w) return;

    const ok = await this.worldStore.updateWorldOverview(w.id, {
      name: this.editName(),
      tagline: this.editTagline(),
      system: this.editSystem(),
      overview: this.editOverview(),
      is_public: this.editIsPublic(),
    });

    if (ok) {
      this.isEditingWorld.set(false);
    }
  }

  openNewCampaignForm(): void {
    this.campaignName.set('');
    this.campaignSummary.set('');
    this.campaignStatus.set('Active');
    this.showNewCampaignForm.set(true);
  }

  async onCreateCampaignSubmit(): Promise<void> {
    const w = this.worldStore.activeWorld();
    if (!w) return;

    const created = await this.worldStore.createCampaignInWorld({
      worldId: w.id,
      name: this.campaignName(),
      summary: this.campaignSummary(),
      status: this.campaignStatus(),
    });

    if (created) {
      this.showNewCampaignForm.set(false);
      this.selectedCampaignId.set(created.id);
    }
  }
}
