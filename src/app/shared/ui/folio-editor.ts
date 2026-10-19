import {
  AfterViewInit,
  Component,
  computed,
  effect,
  ElementRef,
  HostListener,
  input,
  OnDestroy,
  output,
  signal,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Editor } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import StarterKit from '@tiptap/starter-kit';
import { IconComponent } from './icon';

export interface WikiLinkTarget {
  id: string;
  title: string;
  category: string;
}

@Component({
  selector: 'app-folio-editor',
  imports: [FormsModule, IconComponent],
  template: `
    <div
      [class]="
        variant() === 'secret'
          ? 'relative bg-[#FFFBFB] border-[1.5px] border-[#DC2626] shadow-[2px_2px_0px_#DC2626]'
          : 'relative input-group-tactile'
      "
    >
      <!-- Top Formatting Toolbar -->
      <div
        [class]="
          variant() === 'secret'
            ? 'flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 bg-[#FEF2F2] border-b-[1.5px] border-[#DC2626]'
            : 'flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 bg-[#EAE4DC] border-b-[1.5px] border-[#18181B]'
        "
      >
        <div class="flex flex-wrap items-center gap-1">
          <!-- Headings -->
          <button
            type="button"
            (click)="toggleHeading(1)"
            [class]="toolbarBtnClass(isActive('heading', { level: 1 }))"
            title="Heading 1 (# + space)"
          >
            H1
          </button>
          <button
            type="button"
            (click)="toggleHeading(2)"
            [class]="toolbarBtnClass(isActive('heading', { level: 2 }))"
            title="Heading 2 (## + space)"
          >
            H2
          </button>
          <button
            type="button"
            (click)="toggleHeading(3)"
            [class]="toolbarBtnClass(isActive('heading', { level: 3 }))"
            title="Heading 3 (### + space)"
          >
            H3
          </button>

          <span class="w-[1px] h-4 bg-[#18181B]/30 mx-0.5"></span>

          <!-- Bold / Italic / Quote -->
          <button
            type="button"
            (click)="toggleBold()"
            [class]="toolbarBtnClass(isActive('bold'))"
            title="Bold (Ctrl+B)"
          >
            <app-icon name="bold" [size]="13" />
          </button>
          <button
            type="button"
            (click)="toggleItalic()"
            [class]="toolbarBtnClass(isActive('italic'))"
            title="Italic (Ctrl+I)"
          >
            <app-icon name="italic" [size]="13" />
          </button>
          <button
            type="button"
            (click)="toggleBlockquote()"
            [class]="toolbarBtnClass(isActive('blockquote'))"
            title="Blockquote (> + space)"
          >
            <app-icon name="quote" [size]="13" />
          </button>

          <span class="w-[1px] h-4 bg-[#18181B]/30 mx-0.5"></span>

          <!-- Bullet & Numbered Lists -->
          <button
            type="button"
            (click)="toggleBulletList()"
            [class]="toolbarBtnClass(isActive('bulletList'))"
            title="Bullet List (- + space)"
          >
            <app-icon name="list" [size]="14" />
          </button>
          <button
            type="button"
            (click)="toggleOrderedList()"
            [class]="toolbarBtnClass(isActive('orderedList'))"
            title="Numbered List (1. + space)"
          >
            <app-icon name="list-ordered" [size]="14" />
          </button>

          <span class="w-[1px] h-4 bg-[#18181B]/30 mx-0.5"></span>

          <!-- Link & Image / Gallery Actions -->
          <button
            type="button"
            (click)="openToolbarLinkMenu('wiki', $event)"
            [class]="toolbarBtnClass(isActive('link') || (menuOpen() && menuTab() === 'wiki'))"
            title="Link to Wiki Page (or Right-Click selected text)"
          >
            <app-icon name="link" [size]="13" />
            <span>Wiki Link</span>
          </button>
          <button
            type="button"
            (click)="openToolbarLinkMenu('external', $event)"
            [class]="toolbarBtnClass(menuOpen() && menuTab() === 'external')"
            title="Add External URL Link"
          >
            <app-icon name="external-link" [size]="13" />
            <span>Web URL</span>
          </button>
          <button
            type="button"
            (click)="openToolbarLinkMenu('media', $event)"
            [class]="toolbarBtnClass((menuOpen() && menuTab() === 'media') || cursorGalleryCount() > 0)"
            title="Insert Image/Gallery, or Edit Selected Image/Gallery"
          >
            <app-icon name="image" [size]="13" />
            <span>
              {{
                cursorGalleryCount() > 1
                  ? 'Edit Gallery (' + cursorGalleryCount() + ')'
                  : cursorGalleryCount() === 1
                    ? 'Edit Image / Add Gallery'
                    : 'Image / Gallery'
              }}
            </span>
          </button>

          @if (isActive('link')) {
            <button
              type="button"
              (click)="removeLink()"
              class="px-2 py-1 text-xs font-bold bg-[#DC2626] text-white border border-[#18181B] inline-flex items-center gap-1 cursor-pointer"
              title="Remove Link"
            >
              <app-icon name="unlink" [size]="12" />
              <span>Unlink</span>
            </button>
          }
        </div>

        <span class="text-[11px] font-mono text-[#52525B] hidden sm:inline">
          Click any image to edit gallery • Right-click text to link
        </span>
      </div>

      <!-- Editable ProseMirror Surface -->
      <div
        #editorHost
        (click)="onEditorSurfaceClick($event)"
        (contextmenu)="onEditorContextMenu($event)"
        class="folio-prose p-4 sm:p-5 bg-white cursor-text"
      ></div>

      <!-- ====================================================================
           OBSIDIAN-STYLE RIGHT-CLICK / LINK & MEDIA POPOVER MENU
           ==================================================================== -->
      @if (menuOpen()) {
        <div
          (click)="$event.stopPropagation()"
          [style.left.px]="menuX()"
          [style.top.px]="menuY()"
          class="fixed z-50 w-96 max-w-[calc(100vw-2rem)] bg-[#FAF8F5] border-2 border-[#18181B] shadow-[4px_4px_0px_#18181B] text-xs"
        >
          <!-- Menu Header -->
          <div class="bg-[#18181B] text-[#FAF8F5] px-3 py-2 flex items-center justify-between">
            <span class="font-display text-xs tracking-wide truncate">
              {{
                menuTab() === 'media' && activeGalleryParaPos() !== null
                  ? 'EDIT IMAGE / GALLERY (' + galleryItems().length + ')'
                  : selectedTextPreview()
                    ? 'LINK / FORMAT: "' + selectedTextPreview() + '"'
                    : 'EDITOR ACTIONS, LINKS & MEDIA'
              }}
            </span>
            <button
              type="button"
              (click)="closeMenu()"
              class="text-zinc-400 hover:text-white cursor-pointer shrink-0"
            >
              <app-icon name="x" [size]="13" />
            </button>
          </div>

          <!-- Quick Format Strip -->
          <div class="p-2 bg-[#EAE4DC] border-b border-[#18181B] flex flex-wrap items-center gap-1">
            <button type="button" (click)="toggleHeading(1); closeMenu()" class="px-2 py-0.5 bg-white border border-[#18181B] font-bold cursor-pointer hover:bg-[#1E40AF] hover:text-white">H1</button>
            <button type="button" (click)="toggleHeading(2); closeMenu()" class="px-2 py-0.5 bg-white border border-[#18181B] font-bold cursor-pointer hover:bg-[#1E40AF] hover:text-white">H2</button>
            <button type="button" (click)="toggleHeading(3); closeMenu()" class="px-2 py-0.5 bg-white border border-[#18181B] font-bold cursor-pointer hover:bg-[#1E40AF] hover:text-white">H3</button>
            <button type="button" (click)="toggleBold(); closeMenu()" class="px-2 py-0.5 bg-white border border-[#18181B] font-bold cursor-pointer hover:bg-[#1E40AF] hover:text-white">Bold</button>
            <button type="button" (click)="toggleItalic(); closeMenu()" class="px-2 py-0.5 bg-white border border-[#18181B] font-bold cursor-pointer hover:bg-[#1E40AF] hover:text-white">Italic</button>
            <button type="button" (click)="toggleBulletList(); closeMenu()" class="px-2 py-0.5 bg-white border border-[#18181B] font-bold cursor-pointer hover:bg-[#1E40AF] hover:text-white">• List</button>
            <button type="button" (click)="toggleOrderedList(); closeMenu()" class="px-2 py-0.5 bg-white border border-[#18181B] font-bold cursor-pointer hover:bg-[#1E40AF] hover:text-white">1. List</button>
          </div>

          <!-- Mode Switcher (Wiki Link | External URL | Image & Gallery) -->
          <div class="grid grid-cols-3 border-b border-[#18181B]">
            <button
              type="button"
              (click)="menuTab.set('wiki')"
              [class]="
                menuTab() === 'wiki'
                  ? 'py-2 font-bold bg-[#1E40AF] text-white flex items-center justify-center gap-1 cursor-pointer'
                  : 'py-2 font-bold bg-white text-[#18181B] hover:bg-[#EAE4DC] flex items-center justify-center gap-1 cursor-pointer'
              "
            >
              <app-icon name="link" [size]="12" />
              <span>Wiki Page</span>
            </button>
            <button
              type="button"
              (click)="menuTab.set('external')"
              [class]="
                menuTab() === 'external'
                  ? 'py-2 font-bold bg-[#1E40AF] text-white flex items-center justify-center gap-1 cursor-pointer'
                  : 'py-2 font-bold bg-white text-[#18181B] hover:bg-[#EAE4DC] flex items-center justify-center gap-1 cursor-pointer'
              "
            >
              <app-icon name="external-link" [size]="12" />
              <span>Web URL</span>
            </button>
            <button
              type="button"
              (click)="menuTab.set('media')"
              [class]="
                menuTab() === 'media'
                  ? 'py-2 font-bold bg-[#1E40AF] text-white flex items-center justify-center gap-1 cursor-pointer'
                  : 'py-2 font-bold bg-white text-[#18181B] hover:bg-[#EAE4DC] flex items-center justify-center gap-1 cursor-pointer'
              "
            >
              <app-icon name="image" [size]="12" />
              <span>Image / Gallery</span>
            </button>
          </div>

          @if (menuTab() === 'wiki') {
            <div class="p-3 space-y-2">
              <input
                type="text"
                [ngModel]="wikiSearchQuery()"
                (ngModelChange)="onWikiSearchQueryChange($event)"
                (keydown)="onWikiSearchKeydown($event)"
                placeholder="Search pages in this World (↑/↓ + Enter)..."
                class="input-tactile py-1.5 text-xs"
              />
              <div class="max-h-40 overflow-y-auto divide-y divide-[#D6D0C4] border border-[#18181B] bg-white">
                @for (target of filteredWikiTargets(); track target.id; let idx = $index) {
                  <button
                    type="button"
                    (mouseenter)="wikiHighlightIndex.set(idx)"
                    (click)="applyWikiPageLink(target)"
                    [class]="
                      idx === wikiHighlightIndex()
                        ? 'w-full text-left px-2.5 py-2 bg-[#1E40AF] text-white flex items-center justify-between gap-2 transition cursor-pointer'
                        : 'w-full text-left px-2.5 py-2 hover:bg-[#1E40AF] hover:text-white flex items-center justify-between gap-2 transition cursor-pointer'
                    "
                  >
                    <span class="font-bold truncate">{{ target.title }}</span>
                    <span class="px-1.5 py-0.2 bg-[#EAE4DC] text-[#18181B] text-[10px] font-mono font-bold uppercase shrink-0">
                      {{ target.category }}
                    </span>
                  </button>
                } @empty {
                  <div class="p-3 text-xs text-[#52525B] text-center">
                    No matching pages found in this World yet.
                  </div>
                }
              </div>
            </div>
          } @else if (menuTab() === 'external') {
            <div class="p-3 space-y-2.5">
              <div>
                <label class="label-tactile">External Web Address (URL)</label>
                <input
                  type="url"
                  [ngModel]="externalUrlInput()"
                  (ngModelChange)="externalUrlInput.set($event)"
                  (keydown.enter)="$event.preventDefault(); applyExternalLink()"
                  placeholder="https://example.com"
                  class="input-tactile py-1.5 text-xs font-mono"
                />
              </div>
              <div class="flex justify-end gap-1.5">
                @if (isActive('link')) {
                  <button
                    type="button"
                    (click)="removeLink(); closeMenu()"
                    class="btn-secondary py-1 px-2.5 text-[#DC2626]"
                  >
                    Remove Link
                  </button>
                }
                <button
                  type="button"
                  (click)="applyExternalLink()"
                  class="btn-primary py-1 px-3"
                >
                  Apply Link
                </button>
              </div>
            </div>
          } @else {
            <!-- IMAGE & GALLERY INSERTION / EDITING TAB -->
            <div class="p-3 space-y-3 max-h-[70vh] overflow-y-auto">
              @if (activeGalleryParaPos() !== null && galleryItems().length > 0) {
                <!-- EXISTING IMAGE / GALLERY MANAGER -->
                <div class="space-y-2 pb-2.5 border-b border-[#D6D0C4]">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[11px] font-mono font-bold uppercase text-[#1E40AF]">
                      Current {{ galleryItems().length === 1 ? 'Image (Add more to create Gallery)' : 'Gallery (' + galleryItems().length + ' Images)' }}
                    </span>
                    <button
                      type="button"
                      (click)="switchToNewMediaBlock()"
                      class="text-[10px] font-mono font-bold text-[#52525B] hover:text-[#18181B] underline cursor-pointer"
                    >
                      + New Separate Block
                    </button>
                  </div>

                  <div class="max-h-40 overflow-y-auto space-y-1.5 pr-0.5">
                    @for (imgUrl of galleryItems(); track $index; let imgIdx = $index) {
                      <div class="flex items-center gap-1.5 p-1.5 bg-white border border-[#18181B]">
                        <img
                          [src]="imgUrl"
                          alt="Gallery item"
                          class="w-9 h-9 object-cover border border-[#18181B] bg-zinc-100 shrink-0"
                        />
                        <input
                          type="text"
                          [ngModel]="imgUrl"
                          [ngModelOptions]="{ standalone: true }"
                          (ngModelChange)="updateGalleryImageUrl(imgIdx, $event)"
                          class="input-tactile py-1 px-1.5 text-[11px] font-mono flex-1 min-w-0"
                        />
                        @if (galleryItems().length > 1) {
                          <div class="flex flex-col gap-0.5 shrink-0">
                            <button
                              type="button"
                              (click)="moveGalleryImage(imgIdx, -1)"
                              [disabled]="imgIdx === 0"
                              class="px-1 text-[10px] font-bold bg-[#EAE4DC] border border-[#18181B] disabled:opacity-30 cursor-pointer"
                              title="Move image earlier"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              (click)="moveGalleryImage(imgIdx, 1)"
                              [disabled]="imgIdx === galleryItems().length - 1"
                              class="px-1 text-[10px] font-bold bg-[#EAE4DC] border border-[#18181B] disabled:opacity-30 cursor-pointer"
                              title="Move image later"
                            >
                              ↓
                            </button>
                          </div>
                        }
                        <button
                          type="button"
                          (click)="removeGalleryImage(imgIdx)"
                          class="p-1 text-[#52525B] hover:text-[#DC2626] cursor-pointer shrink-0"
                          title="Remove this image from gallery"
                        >
                          <app-icon name="x" [size]="13" />
                        </button>
                      </div>
                    }
                  </div>
                </div>
              }

              @if (uploadHandler()) {
                <div>
                  <label class="label-tactile">
                    {{
                      activeGalleryParaPos() !== null
                        ? '+ Upload More Image(s) to This Gallery'
                        : 'Upload Image(s) from Computer'
                    }}
                  </label>
                  <label class="btn-secondary w-full py-2 flex items-center justify-center gap-1.5 cursor-pointer">
                    <app-icon name="upload" [size]="13" />
                    <span>
                      {{
                        isUploadingMedia()
                          ? 'Uploading...'
                          : activeGalleryParaPos() !== null
                            ? 'Select Image(s) to Add to Gallery'
                            : 'Choose 1 Image or Multiple for Gallery'
                      }}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      (change)="onMediaFilesSelected($event)"
                      [disabled]="isUploadingMedia()"
                      class="hidden"
                    />
                  </label>
                </div>
              }

              <div>
                <label class="label-tactile">
                  {{
                    activeGalleryParaPos() !== null
                      ? '+ Add Image URL(s) to This Gallery (1 per line)'
                      : 'Or Paste Image URL(s) (1 per line for a Gallery)'
                  }}
                </label>
                <textarea
                  rows="2"
                  [ngModel]="mediaUrlsInput()"
                  (ngModelChange)="mediaUrlsInput.set($event)"
                  placeholder="https://example.com/art1.jpg&#10;https://example.com/art2.jpg"
                  class="input-tactile py-1.5 text-xs font-mono"
                ></textarea>
              </div>

              <div class="flex items-center justify-between gap-2">
                <span class="text-[11px] text-[#52525B]">
                  2+ images automatically form a grid gallery
                </span>
                <button
                  type="button"
                  (click)="applyMediaUrls()"
                  [disabled]="!mediaUrlsInput().trim() || isUploadingMedia()"
                  class="btn-primary py-1 px-3 shrink-0"
                >
                  {{ activeGalleryParaPos() !== null ? '+ Add to Gallery' : 'Insert Media' }}
                </button>
              </div>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class FolioEditorComponent implements AfterViewInit, OnDestroy {
  @ViewChild('editorHost', { static: true }) editorHost!: ElementRef<HTMLElement>;

  readonly content = input<string>('');
  readonly placeholder = input<string>('Write lore, session notes, headings, or links...');
  readonly variant = input<'public' | 'secret'>('public');
  readonly wikiPages = input<WikiLinkTarget[]>([]);
  readonly uploadHandler = input<((file: File) => Promise<string | null>) | null>(null);

  readonly contentChange = output<string>();

  private editor: Editor | null = null;
  private isInternalUpdate = false;

  // Reactivity counter so toolbar active states update on cursor/selection change
  readonly editorTick = signal(0);

  // Right-Click / Popover Menu State
  readonly menuOpen = signal(false);
  readonly menuTab = signal<'wiki' | 'external' | 'media'>('wiki');
  readonly menuX = signal(120);
  readonly menuY = signal(120);
  readonly selectedTextPreview = signal('');
  readonly wikiSearchQuery = signal('');
  readonly wikiHighlightIndex = signal(0);
  readonly externalUrlInput = signal('https://');
  readonly mediaUrlsInput = signal('');
  readonly isUploadingMedia = signal(false);

  // Active Image / Gallery Paragraph Editing State
  readonly activeGalleryParaPos = signal<number | null>(null);
  readonly galleryItems = signal<string[]>([]);

  /**
   * Number of images in the paragraph where the editor cursor/selection currently sits.
   */
  readonly cursorGalleryCount = computed<number>(() => {
    this.editorTick();
    const detected = this.detectImageParagraphAtSelection();
    return detected ? detected.urls.length : 0;
  });

  readonly filteredWikiTargets = computed(() => {
    const q = this.wikiSearchQuery().trim().toLowerCase();
    const all = this.wikiPages();
    if (!q) return all;
    return all.filter(
      (p) => p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
    );
  });

  constructor() {
    effect(() => {
      const incoming = this.content();
      if (!this.editor) return;
      if (this.isInternalUpdate) {
        this.isInternalUpdate = false;
        return;
      }
      const currentHtml = this.editor.getHTML();
      const normalizedIncoming = this.normalizeInitialContent(incoming);
      if (currentHtml !== normalizedIncoming) {
        this.editor.commands.setContent(normalizedIncoming, { emitUpdate: false });
      }
    });
  }

  ngAfterViewInit(): void {
    this.editor = new Editor({
      element: this.editorHost.nativeElement,
      extensions: [
        StarterKit.configure({
          heading: {
            levels: [1, 2, 3],
          },
          link: {
            openOnClick: false,
            HTMLAttributes: {
              rel: 'noopener noreferrer',
            },
          },
        }),
        Image.configure({
          inline: true,
          allowBase64: true,
        }),
        Placeholder.configure({
          placeholder: this.placeholder(),
        }),
      ],
      content: this.normalizeInitialContent(this.content()),
      onUpdate: ({ editor }) => {
        this.isInternalUpdate = true;
        this.editorTick.update((n) => n + 1);
        this.contentChange.emit(editor.getHTML());
      },
      onSelectionUpdate: () => {
        this.editorTick.update((n) => n + 1);
      },
      onTransaction: () => {
        this.editorTick.update((n) => n + 1);
      },
    });
  }

  ngOnDestroy(): void {
    this.editor?.destroy();
    this.editor = null;
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.menuOpen()) {
      this.closeMenu();
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.menuOpen()) {
      this.closeMenu();
    }
  }

  toolbarBtnClass(active: boolean): string {
    if (active) {
      return 'px-2 py-1 text-xs font-bold bg-[#18181B] text-[#FAF8F5] border border-[#18181B] inline-flex items-center gap-1 cursor-pointer';
    }
    return 'px-2 py-1 text-xs font-bold bg-white text-[#18181B] border border-[#18181B] hover:bg-[#1E40AF] hover:text-white inline-flex items-center gap-1 cursor-pointer transition';
  }

  isActive(name: string, attrs?: Record<string, unknown>): boolean {
    this.editorTick();
    if (!this.editor) return false;
    return this.editor.isActive(name, attrs);
  }

  toggleHeading(level: 1 | 2 | 3): void {
    this.editor?.chain().focus().toggleHeading({ level }).run();
  }

  toggleBold(): void {
    this.editor?.chain().focus().toggleBold().run();
  }

  toggleItalic(): void {
    this.editor?.chain().focus().toggleItalic().run();
  }

  toggleBlockquote(): void {
    this.editor?.chain().focus().toggleBlockquote().run();
  }

  toggleBulletList(): void {
    this.editor?.chain().focus().toggleBulletList().run();
  }

  toggleOrderedList(): void {
    this.editor?.chain().focus().toggleOrderedList().run();
  }

  removeLink(): void {
    this.editor?.chain().focus().unsetLink().run();
  }

  onWikiSearchQueryChange(val: string): void {
    this.wikiSearchQuery.set(val);
    this.wikiHighlightIndex.set(0);
  }

  onWikiSearchKeydown(event: KeyboardEvent): void {
    const targets = this.filteredWikiTargets();
    if (targets.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.wikiHighlightIndex.update((i) => (i + 1) % targets.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.wikiHighlightIndex.update((i) => (i - 1 + targets.length) % targets.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const idx = Math.min(this.wikiHighlightIndex(), targets.length - 1);
      const chosen = targets[idx];
      if (chosen) {
        this.applyWikiPageLink(chosen);
      }
    }
  }

  /**
   * Clicking directly on an image inside the editor opens the Image / Gallery Editor
   * pre-loaded with all images in that gallery paragraph so the user can add more images,
   * reorder them, or delete individual images!
   */
  onEditorSurfaceClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target || target.tagName !== 'IMG' || !this.editor) return;

    event.stopPropagation();
    const detected = this.detectImageParagraphFromDom(target);
    if (detected) {
      this.activeGalleryParaPos.set(detected.paraPos);
      this.galleryItems.set(detected.urls);
      const rect = target.getBoundingClientRect();
      this.openMenuAt(rect.left, rect.bottom + 8, 'media', true);
    }
  }

  onEditorContextMenu(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();

    const target = event.target as HTMLElement | null;
    if (target?.tagName === 'IMG' && this.editor) {
      const detected = this.detectImageParagraphFromDom(target);
      if (detected) {
        this.activeGalleryParaPos.set(detected.paraPos);
        this.galleryItems.set(detected.urls);
        this.openMenuAt(event.clientX, event.clientY, 'media', true);
        return;
      }
    }

    this.openMenuAt(event.clientX, event.clientY, 'wiki');
  }

  openToolbarLinkMenu(tab: 'wiki' | 'external' | 'media', event?: MouseEvent): void {
    event?.preventDefault();
    event?.stopPropagation();

    if (this.menuOpen() && this.menuTab() === tab) {
      this.closeMenu();
      return;
    }

    const triggerEl = (event?.currentTarget as HTMLElement | null) ?? this.editorHost.nativeElement;
    const rect = triggerEl.getBoundingClientRect();
    this.openMenuAt(rect.left, rect.bottom + 6, tab);
  }

  private openMenuAt(
    clientX: number,
    clientY: number,
    defaultTab: 'wiki' | 'external' | 'media',
    preserveLoadedGallery = false
  ): void {
    if (!this.editor) return;

    if (!preserveLoadedGallery) {
      const detected = this.detectImageParagraphAtSelection();
      if (detected) {
        this.activeGalleryParaPos.set(detected.paraPos);
        this.galleryItems.set(detected.urls);
      } else {
        this.activeGalleryParaPos.set(null);
        this.galleryItems.set([]);
      }
    }

    const { from, to } = this.editor.state.selection;
    const selectedText = this.editor.state.doc.textBetween(from, to, ' ').trim();
    this.selectedTextPreview.set(selectedText.slice(0, 24));
    this.wikiSearchQuery.set(selectedText);
    this.wikiHighlightIndex.set(0);
    this.mediaUrlsInput.set('');

    const existingHref = (this.editor.getAttributes('link')['href'] as string) || '';
    if (existingHref && !existingHref.startsWith('#page:') && defaultTab !== 'media') {
      this.externalUrlInput.set(existingHref);
      this.menuTab.set('external');
    } else {
      this.externalUrlInput.set('https://');
      this.menuTab.set(defaultTab);
    }

    const maxX = Math.max(16, window.innerWidth - 400);
    const maxY = Math.max(16, window.innerHeight - 420);
    this.menuX.set(Math.min(clientX, maxX));
    this.menuY.set(Math.min(clientY, maxY));
    this.menuOpen.set(true);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }

  switchToNewMediaBlock(): void {
    this.activeGalleryParaPos.set(null);
    this.galleryItems.set([]);
  }

  private detectImageParagraphFromDom(
    imgEl: HTMLElement
  ): { paraPos: number; urls: string[] } | null {
    if (!this.editor) return null;
    try {
      const pos = this.editor.view.posAtDOM(imgEl, 0);
      const $pos = this.editor.state.doc.resolve(pos);
      return this.extractImageParagraphFromResolvedPos($pos);
    } catch {
      return null;
    }
  }

  private detectImageParagraphAtSelection(): { paraPos: number; urls: string[] } | null {
    if (!this.editor) return null;
    const { $from } = this.editor.state.selection;
    return this.extractImageParagraphFromResolvedPos($from);
  }

  private extractImageParagraphFromResolvedPos(
    $pos: any
  ): { paraPos: number; urls: string[] } | null {
    for (let d = $pos.depth; d >= 1; d--) {
      const node = $pos.node(d);
      if (node.type.name === 'paragraph') {
        const urls: string[] = [];
        node.forEach((child: any) => {
          if (child.type.name === 'image' && child.attrs?.src) {
            urls.push(child.attrs.src);
          }
        });
        if (urls.length > 0) {
          return { paraPos: $pos.before(d), urls };
        }
      }
    }
    return null;
  }

  updateGalleryImageUrl(index: number, newUrl: string): void {
    const next = this.galleryItems().map((u, i) => (i === index ? newUrl : u));
    this.applyUpdatedGalleryItems(next);
  }

  moveGalleryImage(index: number, delta: -1 | 1): void {
    const items = [...this.galleryItems()];
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= items.length) return;
    const [moved] = items.splice(index, 1);
    items.splice(targetIdx, 0, moved);
    this.applyUpdatedGalleryItems(items);
  }

  removeGalleryImage(index: number): void {
    const next = this.galleryItems().filter((_, i) => i !== index);
    this.applyUpdatedGalleryItems(next);
  }

  private applyUpdatedGalleryItems(nextUrls: string[]): void {
    const paraPos = this.activeGalleryParaPos();
    if (!this.editor || paraPos === null) return;

    const { state, view } = this.editor;
    const paraNode = state.doc.nodeAt(paraPos);
    if (!paraNode || paraNode.type.name !== 'paragraph') return;

    const cleanUrls = nextUrls.map((u) => u.trim()).filter(Boolean);
    if (cleanUrls.length === 0) {
      const tr = state.tr.delete(paraPos, paraPos + paraNode.nodeSize);
      view.dispatch(tr);
      this.activeGalleryParaPos.set(null);
      this.galleryItems.set([]);
      this.closeMenu();
      return;
    }

    const imageType = state.schema.nodes['image'];
    if (!imageType) return;

    const newImageNodes = cleanUrls.map((src) =>
      imageType.create({ src, alt: 'Wiki illustration' })
    );
    const tr = state.tr.replaceWith(paraPos + 1, paraPos + paraNode.nodeSize - 1, newImageNodes);
    view.dispatch(tr);
    this.galleryItems.set(cleanUrls);
  }

  applyWikiPageLink(target: WikiLinkTarget): void {
    if (!this.editor) return;
    const href = `#page:${target.id}`;
    const { from, to } = this.editor.state.selection;

    if (from === to) {
      this.editor
        .chain()
        .focus()
        .insertContent(`<a href="${href}">${this.escapeHtml(target.title)}</a> `)
        .run();
    } else {
      this.editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    }
    this.closeMenu();
  }

  applyExternalLink(): void {
    if (!this.editor) return;
    const rawUrl = this.externalUrlInput().trim();
    if (!rawUrl) return;

    const href = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    const { from, to } = this.editor.state.selection;

    if (from === to) {
      this.editor
        .chain()
        .focus()
        .insertContent(`<a href="${this.escapeHtml(href)}" target="_blank">${this.escapeHtml(href)}</a> `)
        .run();
    } else {
      this.editor
        .chain()
        .focus()
        .extendMarkRange('link')
        .setLink({ href, target: '_blank' })
        .run();
    }
    this.closeMenu();
  }

  async onMediaFilesSelected(event: Event): Promise<void> {
    const inputEl = event.target as HTMLInputElement;
    const files = Array.from(inputEl.files ?? []);
    const handler = this.uploadHandler();
    if (files.length === 0 || !handler) return;

    this.isUploadingMedia.set(true);
    const uploadedUrls: string[] = [];

    for (const file of files) {
      const url = await handler(file);
      if (url) {
        uploadedUrls.push(url);
      }
    }

    this.isUploadingMedia.set(false);
    inputEl.value = '';

    if (uploadedUrls.length > 0) {
      if (this.activeGalleryParaPos() !== null) {
        this.applyUpdatedGalleryItems([...this.galleryItems(), ...uploadedUrls]);
      } else {
        this.insertImagesIntoEditor(uploadedUrls);
        this.closeMenu();
      }
    }
  }

  applyMediaUrls(): void {
    const urls = this.mediaUrlsInput()
      .split(/[\n,]+/)
      .map((u) => u.trim())
      .filter(Boolean);

    if (urls.length === 0) return;

    if (this.activeGalleryParaPos() !== null) {
      this.applyUpdatedGalleryItems([...this.galleryItems(), ...urls]);
      this.mediaUrlsInput.set('');
    } else {
      this.insertImagesIntoEditor(urls);
      this.closeMenu();
    }
  }

  private insertImagesIntoEditor(urls: string[]): void {
    if (!this.editor || urls.length === 0) return;
    const imageNodes = urls.map((src) => ({
      type: 'image',
      attrs: { src, alt: 'Wiki illustration' },
    }));
    this.editor
      .chain()
      .focus()
      .insertContent([
        {
          type: 'paragraph',
          content: imageNodes,
        },
        {
          type: 'paragraph',
        },
      ])
      .run();
  }

  private normalizeInitialContent(raw: string): string {
    const trimmed = (raw ?? '').trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('<') && trimmed.endsWith('>')) {
      return trimmed;
    }
    return trimmed
      .split(/\n{2,}/)
      .map((para) => `<p>${this.escapeHtml(para).replace(/\n/g, '<br>')}</p>`)
      .join('');
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
