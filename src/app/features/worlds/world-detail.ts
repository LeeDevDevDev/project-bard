import { Component, computed, effect, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import { ToastStore } from '../../core/ui/toast.store';
import { AlertComponent } from '../../shared/ui/alert';
import { FolioEditorComponent, WikiLinkTarget } from '../../shared/ui/folio-editor';
import { IconComponent, IconName } from '../../shared/ui/icon';
import { CategoryGroup, InfoboxSection, WorldPageRecord, WorldStore } from './world.store';

export interface TocItem {
  id: string;
  text: string;
  level: 1 | 2 | 3;
}

@Component({
  selector: 'app-world-detail',
  imports: [FormsModule, RouterLink, AlertComponent, IconComponent, FolioEditorComponent],
  templateUrl: './world-detail.html',
})
export class WorldDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly toast = inject(ToastStore);
  readonly auth = inject(AuthStore);
  readonly worldStore = inject(WorldStore);

  private loadedWorldId: string | null = null;

  // Sidebar search filter & collapsed-by-default category state
  readonly archiveSearch = signal('');
  readonly expandedCategories = signal<Set<string>>(new Set());
  readonly expandedFullCategories = signal<Set<string>>(new Set());
  readonly sidebarCategoryPageLimit = 15;

  // Active reading tab on a Wiki Page ('public' = Public Wiki, 'secret' = Secret Notes)
  readonly activeLayerTab = signal<'public' | 'secret'>('public');

  // Lightbox image preview state (when clicking any image in Infobox or Page Content)
  readonly lightboxImageUrl = signal<string | null>(null);

  // Edit World Overview State
  readonly isEditingWorld = signal(false);
  readonly editName = signal('');
  readonly editTagline = signal('');
  readonly editSystem = signal('');
  readonly editOverview = signal('');
  readonly editIsPublic = signal(true);

  // Page Composer State (Used for both Creating and Editing a Wiki Page / Note)
  readonly isComposingPage = signal(false);
  readonly editingPageId = signal<string | null>(null);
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
  readonly pageInfobox = signal<InfoboxSection[]>([]);
  readonly isUploadingInfoboxImage = signal(false);
  readonly activeInfoboxLinkPicker = signal<{ secIdx: number; fieldIdx: number } | null>(null);
  readonly infoboxLinkSearchQuery = signal('');
  readonly focusedInfoboxField = signal<{ secIdx: number; fieldIdx: number } | null>(null);
  readonly pageIsPrivate = signal(false);

  /**
   * Bound upload handler passed into <app-folio-editor> for direct file uploads to Supabase Storage.
   */
  readonly editorUploadHandler = (file: File): Promise<string | null> =>
    this.worldStore.uploadMediaFile(file);

  /**
   * Top 3 most recently updated/created pages in the active World for quick sidebar access.
   */
  readonly recentPages = computed<WorldPageRecord[]>(() =>
    this.worldStore.activeWorldPages().slice(0, 3)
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
   * Filters the dynamic sidebar category groups by the search query or active tag filter.
   */
  readonly filteredCategoryGroups = computed<CategoryGroup[]>(() => {
    const query = this.archiveSearch().trim().toLowerCase();
    const groups = this.worldStore.pagesByCategory();
    if (!query) return groups;

    return groups
      .map((group) => ({
        category: group.category,
        pages: group.pages.filter(
          (p) =>
            p.title.toLowerCase().includes(query) ||
            p.category.toLowerCase().includes(query) ||
            p.subtitle.toLowerCase().includes(query) ||
            p.tags.some((t) => t.toLowerCase().includes(query))
        ),
      }))
      .filter((group) => group.pages.length > 0);
  });

  /**
   * Categories are collapsed by default so the sidebar stays clean,
   * and open when clicked or when searching.
   */
  toggleCategoryCollapse(category: string): void {
    this.expandedCategories.update((prev) => {
      const next = new Set(prev);
      if (next.has(category)) {
        next.delete(category);
      } else {
        next.add(category);
      }
      return next;
    });
  }

  isCategoryCollapsed(category: string): boolean {
    if (this.archiveSearch().trim()) return false;
    return !this.expandedCategories().has(category);
  }

  visiblePagesForCategory(group: CategoryGroup): WorldPageRecord[] {
    if (this.archiveSearch().trim() || this.expandedFullCategories().has(group.category)) {
      return group.pages;
    }
    return group.pages.slice(0, this.sidebarCategoryPageLimit);
  }

  hasMorePagesInCategory(group: CategoryGroup): boolean {
    if (this.archiveSearch().trim() || this.expandedFullCategories().has(group.category)) {
      return false;
    }
    return group.pages.length > this.sidebarCategoryPageLimit;
  }

  expandAllInCategory(category: string): void {
    this.expandedFullCategories.update((prev) => {
      const next = new Set(prev);
      next.add(category);
      return next;
    });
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
   * Non-empty Infobox sections for the currently viewed Wiki Page.
   */
  readonly activePageVisibleInfobox = computed<InfoboxSection[]>(() => {
    const page = this.worldStore.activePage();
    if (!page?.infobox || !Array.isArray(page.infobox)) return [];
    return page.infobox
      .map((sec) => ({
        title: (sec.title || 'Information').trim(),
        fields: (sec.fields ?? []).filter((f) => f.label?.trim() && f.value?.trim()),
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
      }
    });
  }

  ngOnInit(): void {
    this.route.paramMap.subscribe(async (params) => {
      const ownerParam = params.get('ownerParam');
      const worldParam = params.get('worldId');
      const pageParam = params.get('pageId');
      if (!worldParam) return;

      this.isComposingPage.set(false);
      this.editingPageId.set(null);
      this.activeLayerTab.set('public');

      const isDifferentWorld = !this.worldStore.matchesActiveWorld(worldParam, ownerParam);

      if (isDifferentWorld) {
        this.expandedCategories.set(new Set());
        await this.worldStore.loadWorldById(worldParam, pageParam, ownerParam);
        this.loadedWorldId = this.worldStore.activeWorld()?.id ?? null;
      } else {
        await this.worldStore.selectPage(pageParam);
      }

      // Automatically normalize UUID or redirected URLs in the address bar to `/worlds/:username/:worldSlug`
      const activeWorld = this.worldStore.activeWorld();
      if (activeWorld) {
        const canonicalOwner = this.worldStore.worldOwnerUsername(activeWorld);
        const canonicalWorldSlug = this.worldStore.worldSlug(activeWorld);
        const activePage = this.worldStore.activePage();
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

    // 1. Replace [[Page Title]] syntax
    text = text.replace(/\[\[([^\]]+)\]\]/g, (_m, innerTitle: string) => {
      const cleanTitle = innerTitle.trim();
      const found = pages.find((p) => p.title.toLowerCase() === cleanTitle.toLowerCase());
      if (found) {
        return saveToken(`<a href="#page:${found.id}" class="wiki-link">${cleanTitle}</a>`);
      }
      return cleanTitle;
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

    // Restore tokens
    const finalHtml = text.replace(/@@WIKITOKEN_(\d+)@@/g, (_m, idxStr) => tokens[Number(idxStr)] ?? '');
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
    this.editingPageId.set(null);
    this.composerLayerTab.set(initialTab);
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
    this.isComposingPage.set(true);
  }

  openEditPageComposer(page: WorldPageRecord, initialTab: 'public' | 'secret' = this.activeLayerTab()): void {
    this.editingPageId.set(page.id);
    this.composerLayerTab.set(initialTab);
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
        .map((sec) => ({
          title: sec.title === '__portrait__' ? 'Basic Information' : sec.title,
          fields: (sec.fields ?? []).map((f) => ({ label: f.label, value: f.value })),
        }))
    );
    this.activeInfoboxLinkPicker.set(null);
    this.pageIsPrivate.set(page.is_private);
    this.isComposingPage.set(true);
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

  addInfoboxSection(defaultTitle = 'Basic Information'): void {
    this.pageInfobox.update((sections) => [
      ...sections,
      {
        title: defaultTitle,
        fields: [
          { label: '', value: '' },
          { label: '', value: '' },
        ],
      },
    ]);
  }

  removeInfoboxSection(sectionIndex: number): void {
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
          ? { ...sec, fields: [...sec.fields, { label: '', value: '' }] }
          : sec
      )
    );
  }

  removeInfoboxField(sectionIndex: number, fieldIndex: number): void {
    this.pageInfobox.update((sections) =>
      sections.map((sec, i) =>
        i === sectionIndex
          ? { ...sec, fields: sec.fields.filter((_, fi) => fi !== fieldIndex) }
          : sec
      )
    );
  }

  updateInfoboxField(
    sectionIndex: number,
    fieldIndex: number,
    key: 'label' | 'value',
    val: string
  ): void {
    if (key === 'value') {
      this.focusedInfoboxField.set({ secIdx: sectionIndex, fieldIdx: fieldIndex });
      this.infoboxHighlightIndex.set(0);
    }
    this.pageInfobox.update((sections) =>
      sections.map((sec, i) =>
        i === sectionIndex
          ? {
              ...sec,
              fields: sec.fields.map((f, fi) => (fi === fieldIndex ? { ...f, [key]: val } : f)),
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
        this.insertPageLinkIntoInfoboxField(secIdx, fieldIdx, chosen.title, true);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.focusedInfoboxField.set(null);
    }
  }

  onInfoboxPickerSearchChange(val: string): void {
    this.infoboxLinkSearchQuery.set(val);
    this.infoboxHighlightIndex.set(0);
  }

  onInfoboxPickerSearchKeydown(
    event: KeyboardEvent,
    secIdx: number,
    fieldIdx: number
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
        this.insertPageLinkIntoInfoboxField(secIdx, fieldIdx, chosen.title);
      }
    }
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
    const lastCommaIdx = val.lastIndexOf(',');
    return (lastCommaIdx !== -1 ? val.slice(lastCommaIdx + 1) : val).trim();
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

  toggleInfoboxLinkPicker(secIdx: number, fieldIdx: number): void {
    const curr = this.activeInfoboxLinkPicker();
    if (curr && curr.secIdx === secIdx && curr.fieldIdx === fieldIdx) {
      this.activeInfoboxLinkPicker.set(null);
      this.infoboxLinkSearchQuery.set('');
    } else {
      const currentVal = this.pageInfobox()[secIdx]?.fields[fieldIdx]?.value ?? '';
      this.infoboxLinkSearchQuery.set(this.getTrailingDraftSegment(currentVal));
      this.infoboxHighlightIndex.set(0);
      this.activeInfoboxLinkPicker.set({ secIdx, fieldIdx });
    }
  }

  insertPageLinkIntoInfoboxField(
    secIdx: number,
    fieldIdx: number,
    targetTitle: string,
    fromInlineAutocomplete = false
  ): void {
    const currentVal = this.pageInfobox()[secIdx]?.fields[fieldIdx]?.value ?? '';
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
        const lastCommaIdx = currentVal.lastIndexOf(',');
        const prefix = lastCommaIdx !== -1 ? currentVal.slice(0, lastCommaIdx).trim() : '';
        nextVal = prefix ? `${prefix}, ${linkToken}` : linkToken;
      } else {
        nextVal = currentVal.trim() ? `${currentVal.trim()}, ${linkToken}` : linkToken;
      }
    }

    this.updateInfoboxField(secIdx, fieldIdx, 'value', nextVal);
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

  removeLinkedPageFromInfoboxField(secIdx: number, fieldIdx: number, pageTitle: string): void {
    const currentVal = this.pageInfobox()[secIdx]?.fields[fieldIdx]?.value ?? '';
    const escaped = pageTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const cleaned = currentVal
      .replace(new RegExp(`\\[\\[${escaped}(?:\\|[^\\]]+)?\\]\\]`, 'gi'), '')
      .replace(/,\s*,/g, ',')
      .replace(/^\s*,\s*|\s*,\s*$/g, '')
      .trim();
    this.updateInfoboxField(secIdx, fieldIdx, 'value', cleaned);
  }

  loadSuggestedInfoboxTemplate(): void {
    const cat = this.pageCategory().trim().toLowerCase();
    if (cat.includes('character') || cat.includes('npc') || cat.includes('person')) {
      this.pageInfobox.set([
        {
          title: 'Basic Information',
          fields: [
            { label: 'Aliases', value: '' },
            { label: 'Born Date', value: '' },
            { label: 'Title / Role', value: '' },
            { label: 'Affiliation', value: '' },
            { label: 'Status', value: '' },
          ],
        },
        {
          title: 'Physical Information',
          fields: [
            { label: 'Species / Race', value: '' },
            { label: 'Age', value: '' },
            { label: 'Hair Color', value: '' },
            { label: 'Eye Color', value: '' },
          ],
        },
      ]);
    } else if (cat.includes('organization') || cat.includes('faction') || cat.includes('guild')) {
      this.pageInfobox.set([
        {
          title: 'Basic Information',
          fields: [
            { label: 'Type', value: '' },
            { label: 'Leader', value: '' },
            { label: 'Headquarters', value: '' },
            { label: 'Founded', value: '' },
          ],
        },
      ]);
    } else if (cat.includes('location') || cat.includes('city') || cat.includes('region')) {
      this.pageInfobox.set([
        {
          title: 'Basic Information',
          fields: [
            { label: 'Region', value: '' },
            { label: 'Ruler / Faction', value: '' },
            { label: 'Population', value: '' },
          ],
        },
      ]);
    } else if (cat.includes('item') || cat.includes('relic')) {
      this.pageInfobox.set([
        {
          title: 'Item Information',
          fields: [
            { label: 'Type & Rarity', value: '' },
            { label: 'Attunement', value: '' },
            { label: 'Current Holder', value: '' },
          ],
        },
      ]);
    } else if (cat.includes('campaign')) {
      this.pageInfobox.set([
        {
          title: 'Campaign Information',
          fields: [
            { label: 'Status', value: 'Active' },
            { label: 'Party Level', value: '' },
            { label: 'Era / Year', value: '' },
            { label: 'Starting Region', value: '' },
          ],
        },
      ]);
    } else {
      this.pageInfobox.set([
        {
          title: 'Basic Information',
          fields: [
            { label: 'Type', value: '' },
            { label: 'Origin', value: '' },
            { label: 'Status', value: '' },
          ],
        },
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

  async onSavePageSubmit(): Promise<void> {
    const w = this.worldStore.activeWorld();
    if (!w) return;

    this.commitDraftTag();
    const parsedTags = this.pageTags();
    const portraitUrl = this.pageInfoboxImageUrl().trim();
    const portraitCaption = this.pageInfoboxImageCaption().trim();

    const cleanedInfobox: InfoboxSection[] = this.pageInfobox()
      .map((sec) => ({
        title: (sec.title || 'Basic Information').trim(),
        fields: sec.fields
          .map((f) => ({ label: f.label.trim(), value: f.value.trim() }))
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
      const updatedWorld = this.worldStore.activeWorld();
      if (updatedWorld) {
        await this.router.navigate(this.worldStore.worldRouteCommands(updatedWorld), {
          replaceUrl: true,
        });
      }
    }
  }
}
