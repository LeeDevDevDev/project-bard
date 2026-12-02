import { Component, computed, effect, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml, Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthStore, UserProfile } from '../../core/auth/auth.store';
import { ToastStore } from '../../core/ui/toast.store';
import { AlertComponent } from '../../shared/ui/alert';
import { FolioEditorComponent, WikiLinkTarget } from '../../shared/ui/folio-editor';
import { IconComponent, IconName } from '../../shared/ui/icon';
import { UserMenuComponent } from '../../shared/ui/user-menu';
import {
  CategoryGroup,
  InfoboxField,
  InfoboxSection,
  slugify,
  WorldPageRecord,
  WorldStore,
} from './world.store';

export interface TocItem {
  id: string;
  text: string;
  level: 1 | 2 | 3;
}

export interface ComposerInfoboxLine {
  id: number;
  value: string;
}

export interface ComposerInfoboxField {
  id: number;
  label: string;
  lines: ComposerInfoboxLine[];
}

export interface ComposerInfoboxSection {
  id: number;
  title: string;
  fields: ComposerInfoboxField[];
}

@Component({
  selector: 'app-world-detail',
  imports: [FormsModule, RouterLink, AlertComponent, IconComponent, FolioEditorComponent, UserMenuComponent],
  templateUrl: './world-detail.html',
})
export class WorldDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly titleService = inject(Title);
  private readonly toast = inject(ToastStore);
  readonly auth = inject(AuthStore);
  readonly worldStore = inject(WorldStore);

  private loadedWorldId: string | null = null;
  private sidebarSearchTimer: ReturnType<typeof setTimeout> | null = null;

  // Sidebar search filter & collapsed-by-default category state
  readonly archiveSearch = signal('');
  readonly expandedCategories = signal<Set<string>>(new Set());

  // World Members Add/Search & Role State
  readonly isAddingMember = signal(false);
  readonly memberSearchQuery = signal('');
  readonly memberSearchResults = signal<UserProfile[]>([]);
  readonly isSearchingMembers = signal(false);
  readonly memberHighlightIndex = signal(0);
  readonly newMemberRole = signal<'member' | 'trusted'>('member');
  readonly updatingMemberRoleId = signal<string | null>(null);
  readonly confirmingRemoveMemberId = signal<string | null>(null);
  readonly removingMemberId = signal<string | null>(null);

  // Active reading tab on a Wiki Page ('public' = Public Wiki, 'secret' = Secret Notes)
  readonly activeLayerTab = signal<'public' | 'secret'>('public');

  // Lightbox image preview state (when clicking any image in Infobox or Page Content)
  readonly lightboxImageUrl = signal<string | null>(null);

  // World Settings View State (Overview tab, Members tab & Danger Zone tab)
  readonly isEditingWorld = signal(false);
  readonly worldSettingsTab = signal<'overview' | 'members' | 'danger'>('overview');
  readonly editName = signal('');
  readonly editTagline = signal('');
  readonly editSystem = signal('');
  readonly editOverview = signal('');
  readonly editIsPublic = signal(true);
  readonly editAllowMemberPageCreation = signal(false);
  readonly isConfirmingDeleteWorld = signal(false);
  readonly isDeletingWorld = signal(false);

  // Page Composer State (Used for both Creating and Editing a Wiki Page / Note)
  readonly isComposingPage = signal(false);
  readonly editingPageId = signal<string | null>(null);
  readonly composerSectionTab = signal<'content' | 'classification' | 'infobox' | 'permissions' | 'danger'>('content');
  readonly composerLayerTab = signal<'public' | 'secret'>('public');
  readonly pageTitle = signal('');
  readonly pageSubtitle = signal('');
  readonly pageCategory = signal('Campaign');
  readonly pageTags = signal<string[]>([]);
  readonly pageTagDraft = signal('');
  readonly pageContent = signal('');
  readonly pageSecretContent = signal('');
  readonly pageInfoboxImageUrl = signal('');
  readonly pageInfoboxImageCaption = signal('');
  readonly pageInfobox = signal<ComposerInfoboxSection[]>([]);
  readonly isUploadingInfoboxImage = signal(false);
  readonly activeInfoboxLinkPicker = signal<{
    secIdx: number;
    fieldIdx: number;
    lineIdx: number;
  } | null>(null);
  readonly infoboxLinkSearchQuery = signal('');
  readonly focusedInfoboxField = signal<{
    secIdx: number;
    fieldIdx: number;
    lineIdx: number;
  } | null>(null);
  private nextInfoboxNodeId = 1;
  readonly pageIsPrivate = signal(false);
  readonly pageIsDraft = signal(false);
  readonly isTogglingDraftStatus = signal(false);
  readonly pageAllowAllMembersEdit = signal(false);
  readonly pageEditorUserIds = signal<string[]>([]);
  readonly pageEditorSearchQuery = signal('');
  readonly pageEditorRoleFilter = signal<'all' | 'trusted' | 'member'>('all');
  readonly pageEditorHighlightIndex = signal(0);
  readonly isConfirmingDeletePage = signal(false);
  readonly isConfirmingDeleteActivePage = signal(false);
  readonly isDeletingPage = signal(false);

  // Quick Page Permissions Panel State (in Page View for World Owner)
  readonly isManagingPagePermissions = signal(false);
  readonly quickAllowAllMembersEdit = signal(false);
  readonly quickEditorUserIds = signal<string[]>([]);
  readonly quickEditorSearchQuery = signal('');
  readonly quickEditorRoleFilter = signal<'all' | 'trusted' | 'member'>('all');
  readonly quickEditorHighlightIndex = signal(0);
  readonly isSavingPagePermissions = signal(false);

  /**
   * Currently assigned member editors in the Page Composer.
   */
  readonly assignedComposerEditors = computed<UserProfile[]>(() => {
    const selectedIds = new Set(this.pageEditorUserIds());
    return this.worldStore.activeWorldMembers().filter((m) => selectedIds.has(m.id));
  });

  /**
   * Filtered World Members for the Page Composer's searchable editor picker.
   */
  readonly filteredComposerMembers = computed<UserProfile[]>(() => {
    const query = this.pageEditorSearchQuery().trim().toLowerCase().replace(/^@/, '');
    const roleFilter = this.pageEditorRoleFilter();

    return this.worldStore.activeWorldMembers().filter((member) => {
      const isTrusted = this.worldStore.isTrustedMember(member.id);
      if (roleFilter === 'trusted' && !isTrusted) return false;
      if (roleFilter === 'member' && isTrusted) return false;

      if (!query) return true;
      return (
        member.username.toLowerCase().includes(query) ||
        (member.display_name ?? '').toLowerCase().includes(query)
      );
    });
  });

  /**
   * Currently assigned member editors in the Page View Quick Permissions panel.
   */
  readonly assignedQuickEditors = computed<UserProfile[]>(() => {
    const selectedIds = new Set(this.quickEditorUserIds());
    return this.worldStore.activeWorldMembers().filter((m) => selectedIds.has(m.id));
  });

  /**
   * Filtered World Members for the Page View Quick Permissions panel.
   */
  readonly filteredQuickMembers = computed<UserProfile[]>(() => {
    const query = this.quickEditorSearchQuery().trim().toLowerCase().replace(/^@/, '');
    const roleFilter = this.quickEditorRoleFilter();

    return this.worldStore.activeWorldMembers().filter((member) => {
      const isTrusted = this.worldStore.isTrustedMember(member.id);
      if (roleFilter === 'trusted' && !isTrusted) return false;
      if (roleFilter === 'member' && isTrusted) return false;

      if (!query) return true;
      return (
        member.username.toLowerCase().includes(query) ||
        (member.display_name ?? '').toLowerCase().includes(query)
      );
    });
  });

  /**
   * True when the Public Wiki editor content is empty (only Secret Notes exist or nothing written yet).
   * Pages with an empty Public Wiki are automatically kept private so their title/metadata isn't exposed.
   */
  readonly isPublicWikiEmpty = computed(() =>
    this.worldStore.isRichTextEmpty(this.pageContent())
  );

  /**
   * Bound upload handler passed into <app-folio-editor> for direct file uploads to Supabase Storage.
   */
  readonly editorUploadHandler = (file: File): Promise<string | null> =>
    this.worldStore.uploadMediaFile(file);

  /**
   * Top 3 most recently updated/created published pages in the active World for quick sidebar access.
   * (Unpublished Drafts appear in their own dedicated DRAFTS list right above this.)
   */
  readonly recentPages = computed<WorldPageRecord[]>(() =>
    this.worldStore
      .activeWorldPages()
      .filter((p) => !p.is_draft)
      .slice(0, 3)
  );

  /**
   * Top 8 recent pages for the World Overview page preview.
   */
  readonly overviewRecentPages = computed<WorldPageRecord[]>(() =>
    this.worldStore.activeWorldPages().slice(0, 8)
  );

  /**
   * List of wiki pages in this World passed to the WYSIWYG editor for right-click internal linking.
   */
  readonly wikiLinkTargets = computed<WikiLinkTarget[]>(() =>
    this.worldStore.activeWorldPages().map((p) => ({
      id: p.id,
      title: p.title,
      category: p.category,
    }))
  );

  /**
   * Filtered Wiki pages matching the search query in the Infobox Link Picker.
   */
  readonly filteredInfoboxLinkTargets = computed<WikiLinkTarget[]>(() => {
    const q = this.infoboxLinkSearchQuery().trim().toLowerCase();
    if (!q) return [];
    return this.wikiLinkTargets()
      .filter((p) => p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q))
      .slice(0, 8);
  });

  /**
   * Filters the dynamic sidebar category groups by the search query or returns the lazy-loaded category groups.
   */
  readonly filteredCategoryGroups = computed<CategoryGroup[]>(() => {
    const query = this.archiveSearch().trim().toLowerCase();
    const groups = this.worldStore.pagesByCategory();
    if (!query) return groups;

    const serverResults = this.worldStore.sidebarSearchResults();
    const candidatePool = serverResults ?? this.worldStore.activeWorldPages();
    const matchedPages = candidatePool.filter(
      (p) =>
        p.title.toLowerCase().includes(query) ||
        p.category.toLowerCase().includes(query) ||
        p.subtitle.toLowerCase().includes(query) ||
        p.tags.some((t) => t.toLowerCase().includes(query))
    );

    const byCat = new Map<string, WorldPageRecord[]>();
    for (const p of matchedPages) {
      const cat = (p.category || 'Uncategorized').trim();
      const list = byCat.get(cat) ?? [];
      list.push(p);
      byCat.set(cat, list);
    }

    return Array.from(byCat.entries())
      .map(([category, pages]) => ({
        category,
        totalCount: pages.length,
        pages,
        isLoading: false,
        hasLoaded: true,
        hasMore: false,
      }))
      .sort((a, b) => a.category.localeCompare(b.category));
  });

  onSidebarSearchChange(query: string): void {
    this.archiveSearch.set(query);
    if (this.sidebarSearchTimer) {
      clearTimeout(this.sidebarSearchTimer);
    }
    const clean = (query ?? '').trim();
    if (!clean) {
      void this.worldStore.searchSidebarPages('');
      return;
    }
    this.sidebarSearchTimer = setTimeout(() => {
      void this.worldStore.searchSidebarPages(clean);
    }, 180);
  }

  /**
   * Categories are collapsed by default so the sidebar stays clean,
   * and lazy-load their pages from Supabase when clicked!
   */
  toggleCategoryCollapse(category: string): void {
    const key = (category ?? '').trim();
    if (!key) return;
    let shouldLoad = false;
    this.expandedCategories.update((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
        shouldLoad = true;
      }
      return next;
    });

    if (shouldLoad) {
      void this.worldStore.ensureCategoryLoaded(key);
    }
  }

  isCategoryCollapsed(category: string): boolean {
    if (this.archiveSearch().trim()) return false;
    const key = (category ?? '').trim();
    return !this.expandedCategories().has(key);
  }

  loadMoreInCategory(category: string): void {
    const key = (category ?? '').trim();
    if (!key) return;
    void this.worldStore.loadMoreInCategory(key);
  }

  // ============================================================================
  // WORLD MEMBERS SEARCH & MANAGEMENT METHODS
  // ============================================================================
  toggleAddMemberPanel(): void {
    const next = !this.isAddingMember();
    this.isAddingMember.set(next);
    this.memberSearchQuery.set('');
    this.memberSearchResults.set([]);
    this.memberHighlightIndex.set(0);
  }

  async onMemberSearchChange(query: string): Promise<void> {
    this.memberSearchQuery.set(query);
    this.memberHighlightIndex.set(0);
    const clean = query.trim();
    if (!clean) {
      this.memberSearchResults.set([]);
      this.isSearchingMembers.set(false);
      return;
    }

    this.isSearchingMembers.set(true);
    const results = await this.auth.searchProfiles(clean);
    const ownerId = this.worldStore.activeWorld()?.owner_id;
    const existingIds = new Set(this.worldStore.activeWorldMembers().map((m) => m.id));
    const pendingInviteIds = new Set(
      this.worldStore.activeWorldPendingInvites().map((inv) => inv.invited_user_id)
    );

    const filtered = results.filter(
      (u) => u.id !== ownerId && !existingIds.has(u.id) && !pendingInviteIds.has(u.id)
    );
    this.memberSearchResults.set(filtered);
    this.isSearchingMembers.set(false);
  }

  onMemberSearchKeydown(event: KeyboardEvent): void {
    const matches = this.memberSearchResults();
    if (event.key === 'Escape') {
      event.preventDefault();
      this.isAddingMember.set(false);
      return;
    }
    if (matches.length === 0) {
      if (event.key === 'Enter') {
        event.preventDefault();
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.memberHighlightIndex.update((i) => (i + 1) % matches.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.memberHighlightIndex.update((i) => (i - 1 + matches.length) % matches.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const idx = Math.min(this.memberHighlightIndex(), matches.length - 1);
      const chosen = matches[idx];
      if (chosen) {
        this.onAddMember(chosen);
      }
    }
  }

  async onAddMember(profile: UserProfile): Promise<void> {
    const chosenRole = this.newMemberRole();
    this.memberSearchQuery.set('');
    this.memberSearchResults.set([]);
    this.isAddingMember.set(false);
    await this.worldStore.addWorldMember(profile, chosenRole);
  }

  async onChangeMemberRole(memberId: string, role: 'member' | 'trusted'): Promise<void> {
    if (this.updatingMemberRoleId()) return;
    const currentlyTrusted = this.worldStore.isTrustedMember(memberId);
    if ((role === 'trusted' && currentlyTrusted) || (role === 'member' && !currentlyTrusted)) {
      return;
    }
    this.updatingMemberRoleId.set(memberId);
    await this.worldStore.updateWorldMemberRole(memberId, role);
    this.updatingMemberRoleId.set(null);
  }

  async onUpdatePendingInviteRole(inviteId: string, role: 'member' | 'trusted'): Promise<void> {
    await this.worldStore.updatePendingInviteRole(inviteId, role);
  }

  async onCancelWorldInvite(inviteId: string): Promise<void> {
    await this.worldStore.cancelWorldInvite(inviteId);
  }

  async onConfirmRemoveMember(memberId: string): Promise<void> {
    if (this.removingMemberId()) return;
    this.removingMemberId.set(memberId);
    await this.worldStore.removeWorldMember(memberId);
    this.removingMemberId.set(null);
    this.confirmingRemoveMemberId.set(null);
  }

  async onRemoveMember(memberId: string): Promise<void> {
    await this.onConfirmRemoveMember(memberId);
  }

  readonly isResettingInviteLink = signal(false);
  readonly hasCopiedInviteLink = signal(false);

  async onCopyInviteLink(): Promise<void> {
    if (typeof window === 'undefined') return;
    const token = await this.worldStore.ensureActiveWorldInviteToken();
    if (!token) return;

    const url = `${window.location.origin}/invite/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      this.hasCopiedInviteLink.set(true);
      this.toast.info('World invite link copied to clipboard!');
      setTimeout(() => this.hasCopiedInviteLink.set(false), 2500);
    } catch {
      this.toast.info(`Invite link: ${url}`);
    }
  }

  async onResetInviteLink(): Promise<void> {
    const active = this.worldStore.activeWorld();
    if (!active || this.isResettingInviteLink()) return;

    this.isResettingInviteLink.set(true);
    await this.worldStore.resetWorldInviteLink(active.id, false);
    this.isResettingInviteLink.set(false);
  }

  readonly isConfirmingLeaveWorld = signal(false);
  readonly isLeavingWorld = signal(false);

  async onConfirmLeaveWorld(): Promise<void> {
    const active = this.worldStore.activeWorld();
    if (!active || this.isLeavingWorld()) return;

    const wasPublic = active.is_public;
    this.isLeavingWorld.set(true);
    const ok = await this.worldStore.leaveActiveWorld();
    this.isLeavingWorld.set(false);

    if (ok) {
      this.isConfirmingLeaveWorld.set(false);
      if (!wasPublic) {
        await this.router.navigateByUrl('/dashboard');
      }
    }
  }

  readonly hasActivePageSecretNotes = computed(() => {
    return !this.worldStore.isRichTextEmpty(this.worldStore.activePageSecretContent());
  });

  /**
   * Portrait image + caption for the active page's Infobox (if any).
   */
  readonly activePageInfoboxPortrait = computed<{ url: string; caption: string } | null>(() => {
    const page = this.worldStore.activePage();
    if (!page?.infobox || !Array.isArray(page.infobox)) return null;
    for (const sec of page.infobox) {
      if (sec.imageUrl?.trim()) {
        return {
          url: sec.imageUrl.trim(),
          caption: (sec.imageCaption ?? '').trim(),
        };
      }
    }
    return null;
  });

  /**
   * Returns cleaned non-empty lines for an Infobox field (supports both `values[]` and `\n`-separated `value`).
   */
  getInfoboxFieldLines(field: InfoboxField): string[] {
    const rawLines =
      Array.isArray(field.values) && field.values.length > 0
        ? field.values
        : (field.value ?? '').split(/\r?\n/);
    return rawLines.map((line) => line.trim()).filter(Boolean);
  }

  /**
   * Non-empty Infobox sections for the currently viewed Wiki Page.
   */
  readonly activePageVisibleInfobox = computed<InfoboxSection[]>(() => {
    const page = this.worldStore.activePage();
    if (!page?.infobox || !Array.isArray(page.infobox)) return [];
    return page.infobox
      .map((sec) => ({
        title: (sec.title || 'Information').trim(),
        fields: (sec.fields ?? []).filter(
          (f) => f.label?.trim() && this.getInfoboxFieldLines(f).length > 0
        ),
      }))
      .filter((sec) => sec.fields.length > 0);
  });

  /**
   * Auto-generated Table of Contents (`H1`, `H2`, `H3`) for the currently active tab on a Wiki Page.
   */
  readonly activeTabToc = computed<TocItem[]>(() => {
    const page = this.worldStore.activePage();
    if (!page) return [];

    const rawHtml =
      this.activeLayerTab() === 'secret' && this.worldStore.hasSecretClearance()
        ? this.worldStore.activePageSecretContent()
        : page.content;

    return this.extractHeadings(rawHtml);
  });

  /**
   * Whether the right rail should be shown when viewing a Wiki Page.
   */
  readonly showPageRightRail = computed<boolean>(() => {
    return (
      Boolean(this.activePageInfoboxPortrait()) ||
      this.activePageVisibleInfobox().length > 0 ||
      this.activeTabToc().length > 0
    );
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
        this.editAllowMemberPageCreation.set(Boolean(w.allow_member_page_creation));
      }
    });

    effect(() => {
      const activePage = this.worldStore.activePage();
      const activeWorld = this.worldStore.activeWorld();
      const isComposing = this.isComposingPage();
      const draftTitle = this.pageTitle().trim();

      if (isComposing && draftTitle) {
        this.titleService.setTitle(draftTitle);
      } else if (activePage?.title?.trim()) {
        this.titleService.setTitle(activePage.title.trim());
      } else if (activeWorld?.name?.trim()) {
        this.titleService.setTitle(activeWorld.name.trim());
      } else {
        this.titleService.setTitle('Bard');
      }
    });
  }

  ngOnDestroy(): void {
    if (this.sidebarSearchTimer) {
      clearTimeout(this.sidebarSearchTimer);
    }
    this.titleService.setTitle('Bard');
  }

  ngOnInit(): void {
    this.route.queryParamMap.subscribe((qParams) => {
      const tabParam = qParams.get('tab');
      if (tabParam === 'members' || tabParam === 'overview' || tabParam === 'danger') {
        this.worldSettingsTab.set(tabParam);
      }
    });

    this.route.paramMap.subscribe(async (params) => {
      const ownerParam = params.get('ownerParam');
      const worldParam = params.get('worldId');
      const pageParam = params.get('pageId');
      const isSettingsRoute = params.get('settingsMode') === 'settings';
      if (!worldParam) return;

      this.isComposingPage.set(false);
      this.editingPageId.set(null);
      this.isManagingPagePermissions.set(false);
      this.isConfirmingDeleteActivePage.set(false);
      this.isConfirmingDeleteWorld.set(false);
      this.activeLayerTab.set('public');

      const isDifferentWorld = !this.worldStore.matchesActiveWorld(worldParam, ownerParam);

      if (isDifferentWorld) {
        const prevWorldId = this.loadedWorldId;
        await this.worldStore.loadWorldById(worldParam, isSettingsRoute ? null : pageParam, ownerParam);
        const nextWorldId = this.worldStore.activeWorld()?.id ?? null;
        if (nextWorldId !== prevWorldId) {
          this.expandedCategories.set(new Set());
          this.isAddingMember.set(false);
          this.isConfirmingLeaveWorld.set(false);
        }
        this.loadedWorldId = nextWorldId;
      } else {
        await this.worldStore.selectPage(isSettingsRoute ? null : pageParam);
      }

      // Auto-expand the category of the currently viewed page in the sidebar
      const currentPage = this.worldStore.activePage();
      if (currentPage) {
        if (currentPage.category) {
          const catKey = currentPage.category.trim();
          this.expandedCategories.update((prev) => {
            if (prev.has(catKey)) return prev;
            const next = new Set(prev);
            next.add(catKey);
            return next;
          });
        }
        if (
          this.worldStore.isRichTextEmpty(currentPage.content) &&
          this.worldStore.hasSecretClearance() &&
          this.hasActivePageSecretNotes()
        ) {
          this.activeLayerTab.set('secret');
        }
      }

      const activeWorld = this.worldStore.activeWorld();
      if (activeWorld) {
        const canonicalOwner = this.worldStore.worldOwnerUsername(activeWorld);
        const canonicalWorldSlug = this.worldStore.worldSlug(activeWorld);
        const activePage = this.worldStore.activePage();

        if (isSettingsRoute) {
          if (!this.worldStore.isActiveWorldOwner()) {
            this.isEditingWorld.set(false);
            this.router.navigate(this.worldStore.worldRouteCommands(activeWorld), {
              replaceUrl: true,
            });
            return;
          }

          const tabParam = this.route.snapshot.queryParamMap.get('tab');
          this.worldSettingsTab.set(
            tabParam === 'members' || tabParam === 'danger' ? tabParam : 'overview'
          );
          this.editName.set(activeWorld.name);
          this.editTagline.set(activeWorld.tagline);
          this.editSystem.set(activeWorld.system);
          this.editOverview.set(activeWorld.overview);
          this.editIsPublic.set(activeWorld.is_public);
          this.editAllowMemberPageCreation.set(Boolean(activeWorld.allow_member_page_creation));
          this.isEditingWorld.set(true);

          if (ownerParam !== canonicalOwner || worldParam !== canonicalWorldSlug) {
            this.router.navigate(
              [...this.worldStore.worldRouteCommands(activeWorld), 'settings'],
              {
                replaceUrl: true,
                queryParamsHandling: 'preserve',
              }
            );
          }
          return;
        }

        this.isEditingWorld.set(false);

        if (pageParam && activePage) {
          const canonicalPageSlug = this.worldStore.pageSlug(activePage);
          if (
            ownerParam !== canonicalOwner ||
            worldParam !== canonicalWorldSlug ||
            pageParam !== canonicalPageSlug
          ) {
            this.router.navigate(this.worldStore.pageRouteCommands(activeWorld, activePage), {
              replaceUrl: true,
            });
          }
        } else if (!pageParam && (ownerParam !== canonicalOwner || worldParam !== canonicalWorldSlug)) {
          this.router.navigate(this.worldStore.worldRouteCommands(activeWorld), {
            replaceUrl: true,
          });
        }
      }
    });
  }

  renderRichHtml(raw: string | undefined | null): SafeHtml {
    const trimmed = (raw ?? '').trim();
    if (!trimmed) return '';
    let html =
      trimmed.startsWith('<') && trimmed.endsWith('>')
        ? trimmed
        : trimmed
            .split(/\n{2,}/)
            .map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`)
            .join('');

    let headingIndex = 0;
    html = html.replace(/<h([1-3])([^>]*)>/gi, (_match, level, attrs) => {
      const id = `folio-heading-${headingIndex++}`;
      return `<h${level}${attrs} id="${id}">`;
    });

    return this.sanitizer.bypassSecurityTrustHtml(html);
  }

  /**
   * Renders an Infobox field value with support for:
   * 1. `[[Page Title]]` internal wiki links
   * 2. `[Label](url)` markdown links
   * 3. Automatic matching of existing Wiki Page titles in this World!
   */
  renderInfoboxValueHtml(rawValue: string): SafeHtml {
    const raw = (rawValue ?? '').trim();
    if (!raw) return '';

    const pages = this.worldStore.activeWorldPages();
    const tokens: string[] = [];
    const saveToken = (anchorHtml: string): string => {
      const idx = tokens.length;
      tokens.push(anchorHtml);
      return `@@WIKITOKEN_${idx}@@`;
    };

    let text = this.escapeHtml(raw);

    // 1. Replace [[Page Title]] syntax (supports both loaded pages and server-resolved slugs)
    text = text.replace(/\[\[([^\]]+)\]\]/g, (_m, innerTitle: string) => {
      const cleanTitle = innerTitle.trim();
      const found = pages.find((p) => p.title.toLowerCase() === cleanTitle.toLowerCase());
      const targetRef = found ? found.id : slugify(cleanTitle);
      return saveToken(`<a href="#page:${targetRef}" class="wiki-link">${cleanTitle}</a>`);
    });

    // 2. Replace [Label](url) syntax
    text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, url: string) => {
      const cleanUrl = url.trim();
      if (cleanUrl.startsWith('#page:')) {
        return saveToken(`<a href="${cleanUrl}" class="wiki-link">${label}</a>`);
      }
      const href = /^https?:\/\//i.test(cleanUrl) ? cleanUrl : `https://${cleanUrl}`;
      return saveToken(
        `<a href="${href}" target="_blank" rel="noopener noreferrer" class="text-[#1E40AF] underline font-bold">${label}</a>`
      );
    });

    // 3. Auto-link exact matches of existing Wiki Page titles (sorted longest title first)
    const activePageId = this.worldStore.activePageId();
    const linkablePages = [...pages]
      .filter((p) => p.id !== activePageId && p.title.trim().length >= 3)
      .sort((a, b) => b.title.length - a.title.length);

    for (const p of linkablePages) {
      const escapedTitle = this.escapeHtml(p.title.trim());
      const pattern = new RegExp(`\\b(${this.escapeRegExp(escapedTitle)})\\b`, 'gi');
      text = text.replace(pattern, (matched) =>
        saveToken(`<a href="#page:${p.id}" class="wiki-link">${matched}</a>`)
      );
    }

    // Restore tokens and preserve any line breaks
    const finalHtml = text
      .replace(/@@WIKITOKEN_(\d+)@@/g, (_m, idxStr) => tokens[Number(idxStr)] ?? '')
      .replace(/\r?\n/g, '<br>');
    return this.sanitizer.bypassSecurityTrustHtml(finalHtml);
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private escapeRegExp(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private extractHeadings(raw: string | undefined | null): TocItem[] {
    const trimmed = (raw ?? '').trim();
    if (!trimmed) return [];

    const items: TocItem[] = [];
    const regex = /<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi;
    let match: RegExpExecArray | null;
    let index = 0;

    while ((match = regex.exec(trimmed)) !== null) {
      const level = Number(match[1]) as 1 | 2 | 3;
      const text = match[2]
        .replace(/<[^>]*>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .trim();
      const id = `folio-heading-${index++}`;
      if (text) {
        items.push({ id, text, level });
      }
    }

    return items;
  }

  scrollToHeading(headingId: string): void {
    const el = document.getElementById(headingId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  /**
   * Intercepts clicks on internal `#page:<id>` wiki links OR images (for lightbox preview)
   * inside both the Page Prose and the Infobox!
   */
  onProseClick(event: MouseEvent): void {
    const rawTarget = event.target as HTMLElement | null;
    if (!rawTarget) return;

    // 1. Check if user clicked an image -> open Lightbox
    if (rawTarget.tagName === 'IMG') {
      const src = (rawTarget as HTMLImageElement).src;
      if (src) {
        this.lightboxImageUrl.set(src);
        return;
      }
    }

    // 2. Check if user clicked an internal #page:<id> link -> open that Wiki Page
    const anchor = rawTarget.closest('a');
    if (!anchor) return;

    const href = anchor.getAttribute('href') ?? '';
    if (href.startsWith('#page:')) {
      event.preventDefault();
      const targetPageId = href.slice('#page:'.length);
      if (targetPageId) {
        this.openPage(targetPageId);
      }
    }
  }

  categoryIcon(category: string): IconName {
    const norm = category.trim().toLowerCase();
    if (norm.includes('campaign') || norm.includes('adventure') || norm.includes('arc')) {
      return 'swords';
    }
    if (norm.includes('character') || norm.includes('npc') || norm.includes('person')) {
      return 'user';
    }
    if (
      norm.includes('organization') ||
      norm.includes('faction') ||
      norm.includes('guild') ||
      norm.includes('order')
    ) {
      return 'users';
    }
    if (
      norm.includes('location') ||
      norm.includes('city') ||
      norm.includes('region') ||
      norm.includes('place')
    ) {
      return 'map-pin';
    }
    if (norm.includes('item') || norm.includes('relic') || norm.includes('artifact')) {
      return 'gem';
    }
    if (norm.includes('event') || norm.includes('history') || norm.includes('session')) {
      return 'flame';
    }
    return 'tag';
  }

  showWorldOverview(): void {
    const activeWorld = this.worldStore.activeWorld();
    this.isComposingPage.set(false);
    this.isEditingWorld.set(false);
    this.editingPageId.set(null);
    this.activeLayerTab.set('public');
    if (activeWorld) {
      this.router.navigate(this.worldStore.worldRouteCommands(activeWorld));
    } else {
      this.worldStore.selectPage(null);
    }
  }

  openPage(pageIdOrSlug: string): void {
    const activeWorld = this.worldStore.activeWorld();
    const targetPage = this.worldStore.resolvePageFromParam(pageIdOrSlug);
    this.isComposingPage.set(false);
    this.isEditingWorld.set(false);
    this.editingPageId.set(null);
    this.activeLayerTab.set('public');
    if (activeWorld && targetPage) {
      this.router.navigate(this.worldStore.pageRouteCommands(activeWorld, targetPage));
    } else if (activeWorld) {
      this.router.navigate([
        ...this.worldStore.worldRouteCommands(activeWorld),
        'pages',
        pageIdOrSlug,
      ]);
    } else {
      this.worldStore.selectPage(pageIdOrSlug);
    }
  }

  async copyPermalink(target: 'world' | 'page'): Promise<void> {
    const activeWorld = this.worldStore.activeWorld();
    if (!activeWorld || typeof window === 'undefined') return;

    const origin = window.location.origin;
    const activePage = this.worldStore.activePage();
    const url =
      target === 'page' && activePage
        ? `${origin}/worlds/${activeWorld.id}/pages/${activePage.id}`
        : `${origin}/worlds/${activeWorld.id}`;

    try {
      await navigator.clipboard.writeText(url);
      this.toast.info('Permanent link copied to clipboard!');
    } catch {
      this.toast.info(`Permalink: ${url}`);
    }
  }

  openNewPageComposer(prefillCategory = 'Campaign', initialTab: 'public' | 'secret' = 'public'): void {
    const isOwner = this.worldStore.isActiveWorldOwner();
    this.isEditingWorld.set(false);
    this.isManagingPagePermissions.set(false);
    this.editingPageId.set(null);
    this.composerSectionTab.set('content');
    this.composerLayerTab.set(isOwner ? initialTab : 'public');
    this.pageTitle.set('');
    this.pageSubtitle.set('');
    this.pageCategory.set(prefillCategory);
    this.pageTags.set([]);
    this.pageTagDraft.set('');
    this.pageContent.set('');
    this.pageSecretContent.set('');
    this.pageInfoboxImageUrl.set('');
    this.pageInfoboxImageCaption.set('');
    this.pageInfobox.set([]);
    this.activeInfoboxLinkPicker.set(null);
    this.pageIsPrivate.set(false);
    this.pageIsDraft.set(false);
    this.pageAllowAllMembersEdit.set(false);
    this.pageEditorUserIds.set([]);
    this.pageEditorSearchQuery.set('');
    this.pageEditorRoleFilter.set('all');
    this.pageEditorHighlightIndex.set(0);
    this.isConfirmingDeletePage.set(false);
    this.isComposingPage.set(true);
  }

  openEditPageComposer(
    page: WorldPageRecord,
    initialTab: 'public' | 'secret' = this.activeLayerTab(),
    initialSection: 'content' | 'classification' | 'infobox' | 'permissions' | 'danger' = 'content'
  ): void {
    const isOwner = this.worldStore.isActiveWorldOwner();
    this.isEditingWorld.set(false);
    this.isManagingPagePermissions.set(false);
    this.editingPageId.set(page.id);
    this.composerSectionTab.set(
      !isOwner && (initialSection === 'permissions' || initialSection === 'danger')
        ? 'content'
        : initialSection
    );
    this.composerLayerTab.set(isOwner ? initialTab : 'public');
    this.pageTitle.set(page.title);
    this.pageSubtitle.set(page.subtitle);
    this.pageCategory.set(page.category);
    this.pageTags.set([...(page.tags ?? [])]);
    this.pageTagDraft.set('');
    this.pageContent.set(page.content);
    this.pageSecretContent.set(this.worldStore.activePageSecretContent());

    const existingInfobox = page.infobox ?? [];
    const portraitSec = existingInfobox.find((s) => s.imageUrl?.trim());
    this.pageInfoboxImageUrl.set(portraitSec?.imageUrl ?? '');
    this.pageInfoboxImageCaption.set(portraitSec?.imageCaption ?? '');

    this.pageInfobox.set(
      existingInfobox
        .filter((sec) => (sec.fields ?? []).length > 0 || sec.title !== '__portrait__')
        .map((sec) => {
          const parsedFields = (sec.fields ?? []).map((f) => {
            const rawLines =
              Array.isArray(f.values) && f.values.length > 0
                ? f.values
                : (f.value ?? '').split(/\r?\n/);
            return {
              label: f.label ?? '',
              values: rawLines.length > 0 ? [...rawLines] : [''],
            };
          });
          return this.createComposerSection(
            sec.title === '__portrait__' ? 'Basic Information' : sec.title,
            parsedFields
          );
        })
    );
    this.activeInfoboxLinkPicker.set(null);
    this.pageIsPrivate.set(page.is_private);
    this.pageIsDraft.set(Boolean(page.is_draft));
    this.pageAllowAllMembersEdit.set(Boolean(page.allow_all_members_edit));
    this.pageEditorUserIds.set([...(page.editor_user_ids ?? [])]);
    this.pageEditorSearchQuery.set('');
    this.pageEditorRoleFilter.set('all');
    this.pageEditorHighlightIndex.set(0);
    this.isConfirmingDeletePage.set(false);
    this.isComposingPage.set(true);
  }

  isPageEditorSelected(memberId: string): boolean {
    return this.pageEditorUserIds().includes(memberId);
  }

  togglePageEditorMember(memberId: string): void {
    this.pageEditorUserIds.update((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  }

  onPageEditorSearchChange(query: string): void {
    this.pageEditorSearchQuery.set(query);
    this.pageEditorHighlightIndex.set(0);
  }

  onPageEditorSearchKeydown(event: KeyboardEvent): void {
    const matches = this.filteredComposerMembers();
    if (event.key === 'Escape') {
      event.preventDefault();
      this.pageEditorSearchQuery.set('');
      return;
    }
    if (matches.length === 0) {
      if (event.key === 'Enter') {
        event.preventDefault();
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.pageEditorHighlightIndex.update((i) => (i + 1) % matches.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.pageEditorHighlightIndex.update((i) => (i - 1 + matches.length) % matches.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const idx = Math.min(this.pageEditorHighlightIndex(), matches.length - 1);
      const chosen = matches[idx];
      if (chosen) {
        this.togglePageEditorMember(chosen.id);
      }
    }
  }

  togglePagePermissionsPanel(page: WorldPageRecord): void {
    const next = !this.isManagingPagePermissions();
    if (next) {
      this.quickAllowAllMembersEdit.set(Boolean(page.allow_all_members_edit));
      this.quickEditorUserIds.set([...(page.editor_user_ids ?? [])]);
      this.quickEditorSearchQuery.set('');
      this.quickEditorRoleFilter.set('all');
      this.quickEditorHighlightIndex.set(0);
    }
    this.isManagingPagePermissions.set(next);
  }

  isQuickEditorSelected(memberId: string): boolean {
    return this.quickEditorUserIds().includes(memberId);
  }

  toggleQuickEditorMember(memberId: string): void {
    this.quickEditorUserIds.update((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  }

  onQuickEditorSearchChange(query: string): void {
    this.quickEditorSearchQuery.set(query);
    this.quickEditorHighlightIndex.set(0);
  }

  onQuickEditorSearchKeydown(event: KeyboardEvent): void {
    const matches = this.filteredQuickMembers();
    if (event.key === 'Escape') {
      event.preventDefault();
      this.quickEditorSearchQuery.set('');
      return;
    }
    if (matches.length === 0) {
      if (event.key === 'Enter') {
        event.preventDefault();
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.quickEditorHighlightIndex.update((i) => (i + 1) % matches.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.quickEditorHighlightIndex.update((i) => (i - 1 + matches.length) % matches.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const idx = Math.min(this.quickEditorHighlightIndex(), matches.length - 1);
      const chosen = matches[idx];
      if (chosen) {
        this.toggleQuickEditorMember(chosen.id);
      }
    }
  }

  async onSaveQuickPagePermissions(pageId: string): Promise<void> {
    if (this.isSavingPagePermissions()) return;
    this.isSavingPagePermissions.set(true);
    const ok = await this.worldStore.updatePagePermissions(pageId, {
      allow_all_members_edit: this.quickAllowAllMembersEdit(),
      editor_user_ids: this.quickEditorUserIds(),
    });
    this.isSavingPagePermissions.set(false);
    if (ok) {
      this.isManagingPagePermissions.set(false);
    }
  }

  async onConfirmDeletePage(targetPageId?: string): Promise<void> {
    const pageId = targetPageId || this.editingPageId() || this.worldStore.activePage()?.id;
    const w = this.worldStore.activeWorld();
    if (!pageId || !w || this.isDeletingPage()) return;

    this.isDeletingPage.set(true);
    const ok = await this.worldStore.deletePage(pageId);
    this.isDeletingPage.set(false);

    if (ok) {
      this.isConfirmingDeletePage.set(false);
      this.isConfirmingDeleteActivePage.set(false);
      this.isComposingPage.set(false);
      this.editingPageId.set(null);
      await this.router.navigate(this.worldStore.worldRouteCommands(w));
    }
  }

  selectCategoryChip(cat: string): void {
    this.pageCategory.set(cat);
  }

  // ============================================================================
  // CUSTOMIZABLE INFOBOX BUILDER & PORTRAIT UPLOAD METHODS
  // ============================================================================
  async onInfoboxPortraitSelected(event: Event): Promise<void> {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    if (!file) return;

    this.isUploadingInfoboxImage.set(true);
    const url = await this.worldStore.uploadMediaFile(file);
    this.isUploadingInfoboxImage.set(false);
    inputEl.value = '';

    if (url) {
      this.pageInfoboxImageUrl.set(url);
    }
  }

  private allocateInfoboxNodeId(): number {
    return this.nextInfoboxNodeId++;
  }

  private createComposerLine(value = ''): ComposerInfoboxLine {
    return { id: this.allocateInfoboxNodeId(), value };
  }

  private createComposerField(label = '', values: string[] = ['']): ComposerInfoboxField {
    const normalized = values.length > 0 ? values : [''];
    return {
      id: this.allocateInfoboxNodeId(),
      label,
      lines: normalized.map((v) => this.createComposerLine(v)),
    };
  }

  private createComposerSection(
    title: string,
    fields: { label: string; values?: string[] }[]
  ): ComposerInfoboxSection {
    return {
      id: this.allocateInfoboxNodeId(),
      title,
      fields: fields.map((f) => this.createComposerField(f.label, f.values ?? [''])),
    };
  }

  addInfoboxSection(defaultTitle = 'Basic Information'): void {
    this.pageInfobox.update((sections) => [
      ...sections,
      this.createComposerSection(defaultTitle, [{ label: '' }, { label: '' }]),
    ]);
  }

  removeInfoboxSection(sectionIndex: number): void {
    this.activeInfoboxLinkPicker.set(null);
    this.focusedInfoboxField.set(null);
    this.pageInfobox.update((sections) => sections.filter((_, i) => i !== sectionIndex));
  }

  updateInfoboxSectionTitle(sectionIndex: number, title: string): void {
    this.pageInfobox.update((sections) =>
      sections.map((sec, i) => (i === sectionIndex ? { ...sec, title } : sec))
    );
  }

  addInfoboxField(sectionIndex: number): void {
    this.pageInfobox.update((sections) =>
      sections.map((sec, i) =>
        i === sectionIndex
          ? { ...sec, fields: [...sec.fields, this.createComposerField()] }
          : sec
      )
    );
  }

  removeInfoboxField(sectionIndex: number, fieldIndex: number): void {
    this.activeInfoboxLinkPicker.set(null);
    this.focusedInfoboxField.set(null);
    this.pageInfobox.update((sections) =>
      sections.map((sec, i) =>
        i === sectionIndex
          ? { ...sec, fields: sec.fields.filter((_, fi) => fi !== fieldIndex) }
          : sec
      )
    );
  }

  addInfoboxFieldLine(
    sectionIndex: number,
    fieldIndex: number,
    afterLineIndex?: number
  ): void {
    const newLine = this.createComposerLine('');
    this.pageInfobox.update((sections) =>
      sections.map((sec, i) => {
        if (i !== sectionIndex) return sec;
        return {
          ...sec,
          fields: sec.fields.map((f, fi) => {
            if (fi !== fieldIndex) return f;
            const insertAt =
              afterLineIndex !== undefined &&
              afterLineIndex >= 0 &&
              afterLineIndex < f.lines.length
                ? afterLineIndex + 1
                : f.lines.length;
            const nextLines = [
              ...f.lines.slice(0, insertAt),
              newLine,
              ...f.lines.slice(insertAt),
            ];
            return { ...f, lines: nextLines };
          }),
        };
      })
    );
    if (typeof document !== 'undefined') {
      setTimeout(() => {
        document.getElementById(`infobox-line-input-${newLine.id}`)?.focus();
      }, 0);
    }
  }

  removeInfoboxFieldLine(sectionIndex: number, fieldIndex: number, lineIndex: number): void {
    const field = this.pageInfobox()[sectionIndex]?.fields[fieldIndex];
    if (!field) return;
    if (field.lines.length <= 1) {
      this.removeInfoboxField(sectionIndex, fieldIndex);
      return;
    }
    this.activeInfoboxLinkPicker.set(null);
    this.focusedInfoboxField.set(null);
    this.pageInfobox.update((sections) =>
      sections.map((sec, i) =>
        i === sectionIndex
          ? {
              ...sec,
              fields: sec.fields.map((f, fi) =>
                fi === fieldIndex
                  ? { ...f, lines: f.lines.filter((_, li) => li !== lineIndex) }
                  : f
              ),
            }
          : sec
      )
    );
  }

  updateInfoboxFieldLabel(sectionIndex: number, fieldIndex: number, label: string): void {
    this.pageInfobox.update((sections) =>
      sections.map((sec, i) =>
        i === sectionIndex
          ? {
              ...sec,
              fields: sec.fields.map((f, fi) => (fi === fieldIndex ? { ...f, label } : f)),
            }
          : sec
      )
    );
  }

  updateInfoboxFieldLine(
    sectionIndex: number,
    fieldIndex: number,
    lineIndex: number,
    val: string
  ): void {
    this.focusedInfoboxField.set({
      secIdx: sectionIndex,
      fieldIdx: fieldIndex,
      lineIdx: lineIndex,
    });
    this.infoboxHighlightIndex.set(0);
    const draft = this.getTrailingDraftSegment(val);
    if (draft.length >= 2) {
      void this.worldStore.searchPagesForWikiLink(draft);
    }
    this.pageInfobox.update((sections) =>
      sections.map((sec, i) =>
        i === sectionIndex
          ? {
              ...sec,
              fields: sec.fields.map((f, fi) =>
                fi === fieldIndex
                  ? {
                      ...f,
                      lines: f.lines.map((line, li) =>
                        li === lineIndex ? { ...line, value: val } : line
                      ),
                    }
                  : f
              ),
            }
          : sec
      )
    );
  }

  readonly infoboxHighlightIndex = signal(0);

  onInfoboxValueKeydown(
    event: KeyboardEvent,
    secIdx: number,
    fieldIdx: number,
    lineIdx: number,
    rawValue: string
  ): void {
    const matches = this.inlineInfoboxMatches(rawValue);
    if (matches.length === 0) {
      if (event.key === 'Enter') {
        event.preventDefault();
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.infoboxHighlightIndex.update((i) => (i + 1) % matches.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.infoboxHighlightIndex.update((i) => (i - 1 + matches.length) % matches.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const idx = Math.min(this.infoboxHighlightIndex(), matches.length - 1);
      const chosen = matches[idx];
      if (chosen) {
        this.insertPageLinkIntoInfoboxField(secIdx, fieldIdx, lineIdx, chosen.title, true);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.focusedInfoboxField.set(null);
    }
  }

  onInfoboxPickerSearchChange(val: string): void {
    this.infoboxLinkSearchQuery.set(val);
    this.infoboxHighlightIndex.set(0);
    if (val.trim().length >= 2) {
      void this.worldStore.searchPagesForWikiLink(val.trim());
    }
  }

  onInfoboxPickerSearchKeydown(
    event: KeyboardEvent,
    secIdx: number,
    fieldIdx: number,
    lineIdx: number
  ): void {
    const matches = this.filteredInfoboxLinkTargets();
    if (event.key === 'Escape') {
      event.preventDefault();
      this.activeInfoboxLinkPicker.set(null);
      return;
    }
    if (matches.length === 0) {
      if (event.key === 'Enter') {
        event.preventDefault();
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.infoboxHighlightIndex.update((i) => (i + 1) % matches.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.infoboxHighlightIndex.update((i) => (i - 1 + matches.length) % matches.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const idx = Math.min(this.infoboxHighlightIndex(), matches.length - 1);
      const chosen = matches[idx];
      if (chosen) {
        this.insertPageLinkIntoInfoboxField(secIdx, fieldIdx, lineIdx, chosen.title);
      }
    }
  }

  private findLastValueSeparatorIndex(val: string): number {
    let best = val.lastIndexOf(',');
    for (let i = val.length - 1; i >= 0; i--) {
      if (val[i] === ':') {
        const after = val.slice(i + 1);
        const before = val.slice(0, i);
        if (!after.startsWith('//') && !before.endsWith('#page')) {
          if (i > best) {
            best = i;
          }
          break;
        }
      }
    }
    return best;
  }

  private getTrailingDraftSegment(rawValue: string): string {
    const val = rawValue ?? '';
    const unclosedBracketIdx = val.lastIndexOf('[[');
    const lastClosedBracketIdx = val.lastIndexOf(']]');
    if (unclosedBracketIdx !== -1 && unclosedBracketIdx > lastClosedBracketIdx) {
      return val.slice(unclosedBracketIdx + 2).trim();
    }
    if (val.trimEnd().endsWith(']]')) {
      return '';
    }
    const sepIdx = this.findLastValueSeparatorIndex(val);
    return (sepIdx !== -1 ? val.slice(sepIdx + 1) : val).trim();
  }

  /**
   * Live search suggestions while the user types directly into an Infobox Value input.
   */
  inlineInfoboxMatches(rawValue: string): WikiLinkTarget[] {
    const draft = this.getTrailingDraftSegment(rawValue).toLowerCase();
    const hasOpenBracket =
      (rawValue ?? '').lastIndexOf('[[') > (rawValue ?? '').lastIndexOf(']]');

    if (!draft || (!hasOpenBracket && draft.length < 2)) {
      return [];
    }

    const lowerRaw = (rawValue ?? '').toLowerCase();
    return this.wikiLinkTargets()
      .filter(
        (p) =>
          (p.title.toLowerCase().includes(draft) || p.category.toLowerCase().includes(draft)) &&
          !lowerRaw.includes(`[[${p.title.toLowerCase()}]]`)
      )
      .slice(0, 5);
  }

  toggleInfoboxLinkPicker(secIdx: number, fieldIdx: number, lineIdx: number): void {
    const curr = this.activeInfoboxLinkPicker();
    if (curr && curr.secIdx === secIdx && curr.fieldIdx === fieldIdx && curr.lineIdx === lineIdx) {
      this.activeInfoboxLinkPicker.set(null);
      this.infoboxLinkSearchQuery.set('');
    } else {
      const currentVal =
        this.pageInfobox()[secIdx]?.fields[fieldIdx]?.lines[lineIdx]?.value ?? '';
      this.infoboxLinkSearchQuery.set(this.getTrailingDraftSegment(currentVal));
      this.infoboxHighlightIndex.set(0);
      this.activeInfoboxLinkPicker.set({ secIdx, fieldIdx, lineIdx });
    }
  }

  insertPageLinkIntoInfoboxField(
    secIdx: number,
    fieldIdx: number,
    lineIdx: number,
    targetTitle: string,
    fromInlineAutocomplete = false
  ): void {
    const currentVal =
      this.pageInfobox()[secIdx]?.fields[fieldIdx]?.lines[lineIdx]?.value ?? '';
    const linkToken = `[[${targetTitle}]]`;

    const unclosedBracketIdx = currentVal.lastIndexOf('[[');
    const lastClosedBracketIdx = currentVal.lastIndexOf(']]');
    let nextVal = '';

    if (unclosedBracketIdx !== -1 && unclosedBracketIdx > lastClosedBracketIdx) {
      const prefix = currentVal.slice(0, unclosedBracketIdx).trimEnd();
      nextVal = prefix ? `${prefix} ${linkToken}` : linkToken;
    } else {
      const trailingDraft = this.getTrailingDraftSegment(currentVal);
      const searchQ = this.infoboxLinkSearchQuery().trim();
      const shouldReplaceTrailing =
        Boolean(trailingDraft) &&
        (fromInlineAutocomplete ||
          trailingDraft.toLowerCase() === searchQ.toLowerCase() ||
          targetTitle.toLowerCase().includes(trailingDraft.toLowerCase()));

      if (shouldReplaceTrailing) {
        const sepIdx = this.findLastValueSeparatorIndex(currentVal);
        const prefixWithSep = sepIdx !== -1 ? currentVal.slice(0, sepIdx + 1).trim() : '';
        nextVal = prefixWithSep ? `${prefixWithSep} ${linkToken}` : linkToken;
      } else {
        const trimmed = currentVal.trim();
        if (!trimmed) {
          nextVal = linkToken;
        } else if (/[:\-–—,(]$/.test(trimmed)) {
          nextVal = `${trimmed} ${linkToken}`;
        } else {
          nextVal = `${trimmed}, ${linkToken}`;
        }
      }
    }

    this.updateInfoboxFieldLine(secIdx, fieldIdx, lineIdx, nextVal);
    this.activeInfoboxLinkPicker.set(null);
    this.infoboxLinkSearchQuery.set('');
    this.infoboxHighlightIndex.set(0);
  }

  extractLinkedPagesFromValue(rawValue: string): string[] {
    if (!rawValue) return [];
    const matches: string[] = [];
    const regex = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(rawValue)) !== null) {
      const title = m[1].trim();
      if (title && !matches.includes(title)) {
        matches.push(title);
      }
    }
    return matches;
  }

  removeLinkedPageFromInfoboxField(
    secIdx: number,
    fieldIdx: number,
    lineIdx: number,
    pageTitle: string
  ): void {
    const currentVal =
      this.pageInfobox()[secIdx]?.fields[fieldIdx]?.lines[lineIdx]?.value ?? '';
    const escaped = pageTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const cleaned = currentVal
      .replace(new RegExp(`\\[\\[${escaped}(?:\\|[^\\]]+)?\\]\\]`, 'gi'), '')
      .replace(/,\s*,/g, ',')
      .replace(/^\s*,\s*|\s*,\s*$/g, '')
      .trim();
    this.updateInfoboxFieldLine(secIdx, fieldIdx, lineIdx, cleaned);
  }

  loadSuggestedInfoboxTemplate(): void {
    const cat = this.pageCategory().trim().toLowerCase();
    if (cat.includes('character') || cat.includes('npc') || cat.includes('person')) {
      this.pageInfobox.set([
        this.createComposerSection('Basic Information', [
          { label: 'Aliases' },
          { label: 'Born Date' },
          { label: 'Title / Role' },
          { label: 'Affiliation' },
          { label: 'Relationships' },
          { label: 'Status' },
        ]),
        this.createComposerSection('Physical Information', [
          { label: 'Species / Race' },
          { label: 'Age' },
          { label: 'Hair Color' },
          { label: 'Eye Color' },
        ]),
      ]);
    } else if (cat.includes('organization') || cat.includes('faction') || cat.includes('guild')) {
      this.pageInfobox.set([
        this.createComposerSection('Basic Information', [
          { label: 'Type' },
          { label: 'Leader' },
          { label: 'Headquarters' },
          { label: 'Founded' },
        ]),
      ]);
    } else if (cat.includes('location') || cat.includes('city') || cat.includes('region')) {
      this.pageInfobox.set([
        this.createComposerSection('Basic Information', [
          { label: 'Region' },
          { label: 'Ruler / Faction' },
          { label: 'Population' },
        ]),
      ]);
    } else if (cat.includes('item') || cat.includes('relic')) {
      this.pageInfobox.set([
        this.createComposerSection('Item Information', [
          { label: 'Type & Rarity' },
          { label: 'Attunement' },
          { label: 'Current Holder' },
        ]),
      ]);
    } else if (cat.includes('campaign')) {
      this.pageInfobox.set([
        this.createComposerSection('Campaign Information', [
          { label: 'Status', values: ['Active'] },
          { label: 'Party Level' },
          { label: 'Era / Year' },
          { label: 'Starting Region' },
        ]),
      ]);
    } else {
      this.pageInfobox.set([
        this.createComposerSection('Basic Information', [
          { label: 'Type' },
          { label: 'Origin' },
          { label: 'Status' },
        ]),
      ]);
    }
  }

  // ============================================================================
  // TAG CHIP METHODS
  // ============================================================================
  onTagDraftChange(value: string): void {
    if (value.includes(',')) {
      const parts = value.split(',');
      const trailing = parts.pop() ?? '';
      for (const raw of parts) {
        this.appendUniqueTag(raw);
      }
      this.pageTagDraft.set(trailing);
    } else {
      this.pageTagDraft.set(value);
    }
  }

  onTagInputKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      this.commitDraftTag();
    } else if (event.key === 'Backspace' && !this.pageTagDraft() && this.pageTags().length > 0) {
      this.pageTags.update((tags) => tags.slice(0, -1));
    }
  }

  commitDraftTag(): void {
    const draft = this.pageTagDraft();
    if (draft.trim()) {
      this.appendUniqueTag(draft);
      this.pageTagDraft.set('');
    }
  }

  removeTag(tagToRemove: string): void {
    this.pageTags.update((tags) => tags.filter((t) => t !== tagToRemove));
  }

  private appendUniqueTag(raw: string): void {
    const clean = raw.replace(/^#+/, '').trim();
    if (!clean) return;
    const exists = this.pageTags().some((t) => t.toLowerCase() === clean.toLowerCase());
    if (!exists) {
      this.pageTags.update((tags) => [...tags, clean]);
    }
  }

  async onTogglePageDraftStatus(page: WorldPageRecord, nextIsDraft: boolean): Promise<void> {
    if (this.isTogglingDraftStatus() || !this.worldStore.isActiveWorldOwner()) return;
    this.isTogglingDraftStatus.set(true);
    await this.worldStore.setPageDraftStatus(page.id, nextIsDraft);
    this.isTogglingDraftStatus.set(false);
  }

  async onSavePageSubmit(saveAsDraft?: boolean): Promise<void> {
    const w = this.worldStore.activeWorld();
    if (!w) return;

    const targetIsDraft =
      saveAsDraft !== undefined ? saveAsDraft : this.pageIsDraft();
    this.pageIsDraft.set(targetIsDraft);

    this.commitDraftTag();
    const parsedTags = this.pageTags();
    const portraitUrl = this.pageInfoboxImageUrl().trim();
    const portraitCaption = this.pageInfoboxImageCaption().trim();

    const cleanedInfobox: InfoboxSection[] = this.pageInfobox()
      .map((sec) => ({
        title: (sec.title || 'Basic Information').trim(),
        fields: sec.fields
          .map((f) => {
            const label = f.label.trim();
            const values = f.lines.map((l) => l.value.trim()).filter(Boolean);
            return {
              label,
              value: values.join('\n'),
              ...(values.length > 1 ? { values } : {}),
            };
          })
          .filter((f) => f.label && f.value),
      }))
      .filter((sec) => sec.fields.length > 0);

    if (portraitUrl) {
      if (cleanedInfobox.length > 0) {
        cleanedInfobox[0] = {
          ...cleanedInfobox[0],
          imageUrl: portraitUrl,
          imageCaption: portraitCaption,
        };
      } else {
        cleanedInfobox.push({
          title: '__portrait__',
          imageUrl: portraitUrl,
          imageCaption: portraitCaption,
          fields: [],
        });
      }
    }

    const existingId = this.editingPageId();

    if (existingId) {
      const ok = await this.worldStore.updatePage(existingId, {
        title: this.pageTitle(),
        subtitle: this.pageSubtitle(),
        category: this.pageCategory(),
        tags: parsedTags,
        content: this.pageContent(),
        infobox: cleanedInfobox,
        is_private: this.pageIsPrivate(),
        is_draft: targetIsDraft,
        editor_user_ids: this.pageEditorUserIds(),
        allow_all_members_edit: this.pageAllowAllMembersEdit(),
        secretContent: this.pageSecretContent(),
      });
      if (ok) {
        const chosenTab = this.composerLayerTab();
        this.isComposingPage.set(false);
        this.editingPageId.set(null);
        const updatedPage = this.worldStore.activePage();
        if (updatedPage) {
          await this.router.navigate(this.worldStore.pageRouteCommands(w, updatedPage), {
            replaceUrl: true,
          });
        }
        this.activeLayerTab.set(chosenTab);
      }
    } else {
      const created = await this.worldStore.createPage({
        worldId: w.id,
        title: this.pageTitle(),
        subtitle: this.pageSubtitle(),
        category: this.pageCategory(),
        tags: parsedTags,
        content: this.pageContent(),
        infobox: cleanedInfobox,
        is_private: this.pageIsPrivate(),
        is_draft: targetIsDraft,
        editor_user_ids: this.pageEditorUserIds(),
        allow_all_members_edit: this.pageAllowAllMembersEdit(),
        secretHeading: 'Secret Notes',
        secretContent: this.pageSecretContent(),
      });
      if (created) {
        const chosenTab = this.composerLayerTab();
        this.isComposingPage.set(false);
        await this.router.navigate(this.worldStore.pageRouteCommands(w, created));
        this.activeLayerTab.set(chosenTab);
      }
    }
  }

  openWorldSettings(tab: 'overview' | 'members' | 'danger' = 'overview'): void {
    const w = this.worldStore.activeWorld();
    if (!w) return;
    this.isComposingPage.set(false);
    this.isConfirmingDeleteWorld.set(false);
    this.editName.set(w.name);
    this.editTagline.set(w.tagline);
    this.editSystem.set(w.system);
    this.editOverview.set(w.overview);
    this.editIsPublic.set(w.is_public);
    this.editAllowMemberPageCreation.set(Boolean(w.allow_member_page_creation));
    this.worldSettingsTab.set(tab);
    this.isEditingWorld.set(true);
    void this.router.navigate([...this.worldStore.worldRouteCommands(w), 'settings'], {
      queryParams: tab === 'overview' ? {} : { tab },
    });
  }

  switchWorldSettingsTab(tab: 'overview' | 'members' | 'danger'): void {
    this.worldSettingsTab.set(tab);
    this.isConfirmingDeleteWorld.set(false);
    const w = this.worldStore.activeWorld();
    if (!w) return;
    void this.router.navigate([...this.worldStore.worldRouteCommands(w), 'settings'], {
      queryParams: tab === 'overview' ? {} : { tab },
      replaceUrl: true,
    });
  }

  closeWorldSettings(): void {
    this.isEditingWorld.set(false);
    this.isConfirmingDeleteWorld.set(false);
    const w = this.worldStore.activeWorld();
    if (w) {
      void this.router.navigate(this.worldStore.worldRouteCommands(w));
    }
  }

  async onConfirmDeleteWorld(): Promise<void> {
    const w = this.worldStore.activeWorld();
    if (!w || this.isDeletingWorld()) return;

    this.isDeletingWorld.set(true);
    const ok = await this.worldStore.deleteWorld(w.id);
    this.isDeletingWorld.set(false);

    if (ok) {
      this.isConfirmingDeleteWorld.set(false);
      this.isEditingWorld.set(false);
      await this.router.navigateByUrl('/dashboard');
    }
  }

  openWorldEditor(): void {
    this.openWorldSettings('overview');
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
      allow_member_page_creation: this.editAllowMemberPageCreation(),
    });

    if (ok) {
      this.isEditingWorld.set(false);
      const updatedWorld = this.worldStore.activeWorld();
      if (updatedWorld) {
        await this.router.navigate(this.worldStore.worldRouteCommands(updatedWorld), {
          replaceUrl: true,
        });
      }
    }
  }

  async onToggleAllowMemberPageCreation(enabled: boolean): Promise<void> {
    const w = this.worldStore.activeWorld();
    if (!w || !this.worldStore.isActiveWorldOwner()) return;
    this.editAllowMemberPageCreation.set(enabled);
    await this.worldStore.updateWorldOverview(w.id, {
      name: w.name,
      tagline: w.tagline,
      system: w.system,
      overview: w.overview,
      is_public: w.is_public,
      allow_member_page_creation: enabled,
    });
  }
}
