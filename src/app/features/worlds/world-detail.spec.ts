import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { WorldDetailComponent } from './world-detail';
import { WorldPageRecord, WorldStore } from './world.store';

describe('WorldDetailComponent — Multi-line Infobox', () => {
  let component: WorldDetailComponent;
  let worldStore: WorldStore;

  const samplePage: WorldPageRecord = {
    id: 'page-child',
    world_id: 'world-1',
    creator_id: 'owner-1',
    title: 'Lady Lyra',
    slug: 'lady-lyra',
    subtitle: 'Heir of Valenwood',
    category: 'Character',
    tags: [],
    content: '<p>Lore</p>',
    infobox: [
      {
        title: 'Basic Information',
        fields: [
          {
            label: 'Relationships',
            value: '[[Lord Cassian]] (Father)\n[[Lady Evelyn]] (Mother)',
            values: ['[[Lord Cassian]] (Father)', '[[Lady Evelyn]] (Mother)'],
          },
          {
            label: 'Status',
            value: 'Alive',
          },
        ],
      },
    ],
    is_private: false,
    is_draft: false,
    trusted_user_ids: [],
    editor_user_ids: [],
    allow_all_members_edit: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    hasLoadedBody: true,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WorldDetailComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    worldStore = TestBed.inject(WorldStore);
    const fixture = TestBed.createComponent(WorldDetailComponent);
    component = fixture.componentInstance;
  });

  it('adds, updates, and removes multiple item lines on an infobox field', () => {
    component.addInfoboxSection('Basic Information');
    component.updateInfoboxFieldLabel(0, 0, 'Relationships');
    component.updateInfoboxFieldLine(0, 0, 0, 'Lord Cassian (Father)');
    component.addInfoboxFieldLine(0, 0, 0);
    component.updateInfoboxFieldLine(0, 0, 1, 'Lady Evelyn (Mother)');
    // Inserting right after index 0 places the new line between index 0 and index 1
    component.addInfoboxFieldLine(0, 0, 0);
    component.updateInfoboxFieldLine(0, 0, 1, 'Ser Marcus (Uncle)');

    const field = component.pageInfobox()[0].fields[0];
    expect(field.label).toBe('Relationships');
    expect(field.lines.map((l) => l.value)).toEqual([
      'Lord Cassian (Father)',
      'Ser Marcus (Uncle)',
      'Lady Evelyn (Mother)',
    ]);

    // Removing the middle line keeps the remaining lines on the field
    component.removeInfoboxFieldLine(0, 0, 1);
    // Removing one more line leaves 1 line
    component.removeInfoboxFieldLine(0, 0, 0);
    expect(component.pageInfobox()[0].fields[0].lines.map((l) => l.value)).toEqual([
      'Lady Evelyn (Mother)',
    ]);

    // Removing the last remaining line removes the field row itself
    const initialFieldCount = component.pageInfobox()[0].fields.length;
    component.removeInfoboxFieldLine(0, 0, 0);
    expect(component.pageInfobox()[0].fields.length).toBe(initialFieldCount - 1);
  });

  it('inserts and removes wiki page links independently per line (including "Father: ..." prefixes)', () => {
    vi.spyOn(worldStore, 'searchPagesForWikiLink').mockResolvedValue([]);

    component.addInfoboxSection('Basic Information');
    component.updateInfoboxFieldLabel(0, 0, 'Relationships');
    component.updateInfoboxFieldLine(0, 0, 0, 'Father: Lord Cas');
    component.insertPageLinkIntoInfoboxField(0, 0, 0, 'Lord Cassian', true);

    component.addInfoboxFieldLine(0, 0);
    component.updateInfoboxFieldLine(0, 0, 1, 'Lady Ev');
    component.insertPageLinkIntoInfoboxField(0, 0, 1, 'Lady Evelyn', true);

    const lines = component.pageInfobox()[0].fields[0].lines;
    expect(lines[0].value).toBe('Father: [[Lord Cassian]]');
    expect(lines[1].value).toBe('[[Lady Evelyn]]');

    component.removeLinkedPageFromInfoboxField(0, 0, 1, 'Lady Evelyn');
    expect(component.pageInfobox()[0].fields[0].lines[1].value).toBe('');
    expect(component.pageInfobox()[0].fields[0].lines[0].value).toBe('Father: [[Lord Cassian]]');
  });

  it('hydrates multi-line and legacy newline-separated fields on edit and saves cleaned lines', async () => {
    const legacyPage: WorldPageRecord = {
      ...samplePage,
      infobox: [
        {
          title: 'Basic Information',
          fields: [
            {
              label: 'Relationships',
              value: '[[Lord Cassian]] (Father)\n[[Lady Evelyn]] (Mother)',
            },
            {
              label: 'Status',
              value: 'Alive',
            },
          ],
        },
      ],
    };

    component.openEditPageComposer(legacyPage, 'public', 'infobox');
    const sec = component.pageInfobox()[0];
    expect(sec.fields[0].lines.map((l) => l.value)).toEqual([
      '[[Lord Cassian]] (Father)',
      '[[Lady Evelyn]] (Mother)',
    ]);
    expect(sec.fields[1].lines.map((l) => l.value)).toEqual(['Alive']);

    // Add an empty trailing line and verify it is stripped when saving
    component.addInfoboxFieldLine(0, 0);

    vi.spyOn(worldStore, 'activeWorld').mockReturnValue({
      id: 'world-1',
      owner_id: 'owner-1',
      name: 'Valenwood',
      tagline: '',
      system: '5e',
      overview: '',
      is_public: true,
      created_at: '',
      updated_at: '',
    });
    const updateSpy = vi.spyOn(worldStore, 'updatePage').mockResolvedValue(true);

    await component.onSavePageSubmit();

    expect(updateSpy).toHaveBeenCalledTimes(1);
    const savedInfobox = updateSpy.mock.calls[0][1].infobox;
    expect(savedInfobox).toEqual([
      {
        title: 'Basic Information',
        fields: [
          {
            label: 'Relationships',
            value: '[[Lord Cassian]] (Father)\n[[Lady Evelyn]] (Mother)',
            values: ['[[Lord Cassian]] (Father)', '[[Lady Evelyn]] (Mother)'],
          },
          {
            label: 'Status',
            value: 'Alive',
          },
        ],
      },
    ]);
  });

  it('extracts clean stacked lines for Infobox display from both values[] and newline strings', () => {
    expect(
      component.getInfoboxFieldLines({
        label: 'Relationships',
        value: 'Father\nMother',
        values: [' [[Lord Cassian]] (Father) ', '  ', '[[Lady Evelyn]] (Mother)'],
      })
    ).toEqual(['[[Lord Cassian]] (Father)', '[[Lady Evelyn]] (Mother)']);

    expect(
      component.getInfoboxFieldLines({
        label: 'Aliases',
        value: 'The Ashen Heir\r\nStar of the North',
      })
    ).toEqual(['The Ashen Heir', 'Star of the North']);
  });
});
