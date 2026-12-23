import { test, expect, type Locator, type Page } from '@playwright/test';
import { PHONE_VIEWPORT, deleteAllTodos, goOffline, goOnline, watchForHydrationErrors } from './helpers';
import { boxOf } from './geometry';
import {
  ADD_DETAILED_LABEL,
  CLEAR_DONE_LABEL,
  DO_FULL_PLACEHOLDER,
  DO_LIMIT,
  TODO_COLUMN_META,
} from '../../lib/todoColumns';
import { QUADRANT } from '../../lib/constants';
import { TODO_SECTION, TODO_SECTION_LABEL } from '../../lib/todoSections';
import type { TodoQuadrant, TodoSectionKey } from '../../lib/types';

const [INBOX_META, DO_META, DONE_META] = TODO_COLUMN_META;

/** The quick-add footer of one column. Erledigt has none. */
function quickAdd(page: Page, label: string) {
  return page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByText(label, { exact: true }) })
    .getByPlaceholder(/Neue Aufgabe|Slots belegt/);
}

function column(page: Page, label: string) {
  return page.locator('[data-slot="card"]').filter({ has: page.getByText(label, { exact: true }) });
}

async function addToInbox(page: Page, title: string): Promise<void> {
  const input = quickAdd(page, INBOX_META.label);
  await input.fill(title);
  await input.press('Enter');
  await expect(page.getByText(title)).toBeVisible({ timeout: 10_000 });
}

const SEED_TITLES = ['Erste', 'Zweite', 'Dritte'];

/** Three todos in Eingang, created in order. */
async function seedInbox(page: Page): Promise<void> {
  for (const title of SEED_TITLES) {
    await addToInbox(page, title);
  }
}

function inboxCards(page: Page) {
  return column(page, INBOX_META.label).locator('[data-todo-id]');
}

/** Move a todo into Erledigen through the dialog — the keyboard path, and the one
 *  Playwright can drive reliably (the board's drag & drop is native HTML5). */
async function moveToDo(page: Page, title: string): Promise<void> {
  await page.getByText(title).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('combobox').first().click();
  await page.getByRole('option', { name: DO_META.label }).click();
  await dialog.getByRole('button', { name: /Speichern/ }).click();
  await expect(dialog).toBeHidden();
}

test.describe('Todo board', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/todos');
    await deleteAllTodos(page);
    await page.goto('/todos');
  });

  test('shows exactly three columns', async ({ page }) => {
    for (const meta of TODO_COLUMN_META) {
      await expect(page.getByText(meta.label, { exact: true }).first()).toBeVisible();
    }
    await expect(page.locator('[data-slot="card"]')).toHaveCount(TODO_COLUMN_META.length);

    // The old model's two planning columns are gone without replacement.
    await expect(page.getByText('Einplanen', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Eingeplant', { exact: true })).toHaveCount(0);
  });

  /** Geometry, not visibility: `toBeVisible`/`toHaveCount` were true even when
   *  CardHeader's base `grid` broke the header into two rows and the counter landed
   *  below the title. Only the position of the two relative to each other detects that. */
  test('column header keeps counter and title on one row', async ({ page }) => {
    await addToInbox(page, 'Erste');
    await addToInbox(page, 'Zweite');

    const header = column(page, INBOX_META.label).locator('[data-slot="card-header"]');
    const title = await boxOf(header.locator('[data-slot="card-title"]'));
    const counter = await boxOf(header.getByText('2', { exact: true }));

    // Overlapping vertically means: one row. The horizontal axis is no use here — `ml-auto`
    // pushes the counter to the right even on a row of its own taking the full width,
    // so on that axis the broken variant looked exactly like the correct one.
    expect(counter.y).toBeLessThan(title.y + title.height);
    expect(title.y).toBeLessThan(counter.y + counter.height);
  });

  test('"Erledigen" locks as soon as 3 slots are taken', async ({ page }) => {
    for (let i = 1; i <= DO_LIMIT; i++) {
      await addToInbox(page, `Slot${String(i)}`);
      await moveToDo(page, `Slot${String(i)}`);
    }

    // Quick-add and the pencil of the full column are locked …
    const doColumn = column(page, DO_META.label);
    await expect(doColumn.getByPlaceholder(DO_FULL_PLACEHOLDER)).toBeDisabled();
    await expect(doColumn.getByRole('button', { name: ADD_DETAILED_LABEL })).toBeDisabled();

    // … and the dialog no longer offers "Erledigen".
    await addToInbox(page, 'Vierter');
    await page.getByText('Vierter').first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox').first().click();
    await expect(page.getByRole('option', { name: DO_META.label })).toBeDisabled();
  });

  test('checking moves to "Erledigt", unchecking with "Erledigen" full moves to "Eingang"', async ({ page }) => {
    await addToInbox(page, 'Wanderer');
    await moveToDo(page, 'Wanderer');
    await expect(column(page, DO_META.label).getByText('Wanderer')).toBeVisible();

    await column(page, DO_META.label).getByRole('checkbox').click();
    await expect(column(page, DONE_META.label).getByText('Wanderer')).toBeVisible();

    // Fill the slots with other todos while 'Wanderer' is done.
    for (let i = 1; i <= DO_LIMIT; i++) {
      await addToInbox(page, `Fueller${String(i)}`);
      await moveToDo(page, `Fueller${String(i)}`);
    }

    // Unchecking must not break the limit — the todo lands in "Eingang".
    await column(page, DONE_META.label).getByRole('checkbox').click();
    await expect(column(page, INBOX_META.label).getByText('Wanderer')).toBeVisible();
    await expect(column(page, DO_META.label).getByText('Wanderer')).toHaveCount(0);
  });

  test('unchecking with a free slot brings the todo back to "Erledigen"', async ({ page }) => {
    await addToInbox(page, 'Rueckkehrer');
    await moveToDo(page, 'Rueckkehrer');
    await column(page, DO_META.label).getByRole('checkbox').click();
    await expect(column(page, DONE_META.label).getByText('Rueckkehrer')).toBeVisible();

    await column(page, DONE_META.label).getByRole('checkbox').click();
    await expect(column(page, DO_META.label).getByText('Rueckkehrer')).toBeVisible();
  });

  test('clearing "Erledigt" moves to the trash', async ({ page }) => {
    await addToInbox(page, 'Fertig');
    await column(page, INBOX_META.label).getByRole('checkbox').click();
    await expect(column(page, DONE_META.label).getByText('Fertig')).toBeVisible();

    await column(page, DONE_META.label).getByRole('button', { name: new RegExp(CLEAR_DONE_LABEL) }).click();
    await expect(page.getByText('Fertig')).toHaveCount(0);

    // Soft delete: restorable, nothing is lost.
    const trash = await page.request.get('/api/trash');
    const body = (await trash.json()) as { todos: { title: string }[] };
    expect(body.todos.map((t) => t.title)).toContain('Fertig');
  });

  /** The manual Eingang order. The board's drag & drop is native HTML5, which Playwright
   *  cannot drive — the pointer geometry is covered by lib/todoOrder.test.ts. What is
   *  asserted here is the rest of the chain: schema, API, pull, merge and comparator. */
  test('new todos land at the bottom of Eingang, in creation order', async ({ page }) => {
    await seedInbox(page);

    await page.reload();
    const titles = await inboxCards(page).allInnerTexts();
    expect(titles.map((t) => t.split('\n')[0].trim())).toEqual(SEED_TITLES);
  });

  /** The marker slot is a layout element, so it needs geometry, not just visibility:
   *  it sits between every pair of cards and sets their spacing. */
  test('the drop marker reserves its slot between cards', async ({ page }) => {
    await seedInbox(page);

    const cards = inboxCards(page);
    const first = await boxOf(cards.nth(0));
    const second = await boxOf(cards.nth(1));
    const gap = second.y - (first.y + first.height);
    expect(gap).toBeGreaterThanOrEqual(3);
    expect(gap).toBeLessThanOrEqual(5);
  });

  test('a written order decides the rendered sequence', async ({ page }) => {
    await seedInbox(page);

    const lastId = await inboxCards(page).last().getAttribute('data-todo-id');
    // Rank 1 is below every createdAt fallback, so this row must sort to the top.
    const response = await page.request.put(`/api/todos/${String(lastId)}`, { data: { order: 1 } });
    expect(response.ok()).toBe(true);

    await page.reload();
    await expect(inboxCards(page).first()).toContainText(SEED_TITLES[2]);
  });
});

/** Creates a todo over the API with a stored deadline of any shape; returns its id. */
async function seedWithDue(
  page: Page,
  title: string,
  dueDate: string,
  quadrant: TodoQuadrant = QUADRANT.INBOX,
): Promise<string> {
  const response = await page.request.post('/api/todos', { data: { title, quadrant, dueDate } });
  expect(response.ok()).toBe(true);
  return ((await response.json()) as { id: string }).id;
}

async function storedDue(page: Page, id: string): Promise<string | undefined> {
  const response = await page.request.get(`/api/todos/${id}`);
  return ((await response.json()) as { dueDate?: string }).dueDate;
}

function card(page: Page, title: string) {
  return page.locator('[data-todo-id]').filter({ hasText: title });
}

function sectionTrigger(page: Page, section: TodoSectionKey) {
  return column(page, INBOX_META.label).getByRole('button', { name: TODO_SECTION_LABEL[section] });
}

/** Far-off todos start hidden in a closed section, again after every load. */
async function openSection(page: Page, section: TodoSectionKey): Promise<void> {
  const trigger = sectionTrigger(page, section);
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
}

async function openCard(page: Page, title: string) {
  await card(page, title).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

async function save(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /Speichern|Erstellen/ }).click();
  await expect(dialog).toBeHidden();
}

test.describe('Todo deadline', () => {
  let hydrationErrors: string[];

  test.beforeEach(async ({ page }) => {
    hydrationErrors = watchForHydrationErrors(page);
    await page.goto('/todos');
    await deleteAllTodos(page);
    await page.goto('/todos');
  });

  test.afterEach(() => {
    expect(hydrationErrors).toEqual([]);
  });

  test('is optional, can be set on create and removed again', async ({ page }) => {
    await addToInbox(page, 'Ohne');
    await expect(card(page, 'Ohne').locator('[data-slot="badge"]')).toHaveCount(0);

    await column(page, INBOX_META.label).getByRole('button', { name: ADD_DETAILED_LABEL }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByPlaceholder('Titel…').fill('Steuer');
    await dialog.getByLabel('Frist (optional)').fill('2099-01-15');
    await save(page);
    await openSection(page, TODO_SECTION.LATER);
    await expect(card(page, 'Steuer').getByText('15.01.2099', { exact: true })).toBeVisible();
    await page.reload();
    await openSection(page, TODO_SECTION.LATER);
    await expect(card(page, 'Steuer').getByText('15.01.2099', { exact: true })).toBeVisible();

    await openCard(page, 'Steuer');
    await dialog.getByRole('button', { name: 'Frist entfernen' }).click();
    await save(page);
    await expect(card(page, 'Steuer').locator('[data-slot="badge"]')).toHaveCount(0);
    await page.reload();
    await expect(card(page, 'Steuer')).toBeVisible();
    await expect(card(page, 'Steuer').locator('[data-slot="badge"]')).toHaveCount(0);
  });

  test('marks a passed deadline until the todo is ticked off', async ({ page }) => {
    await seedWithDue(page, 'Verpasst', '2020-01-15');
    await page.reload();
    await expect(card(page, 'Verpasst').getByText('Überfällig: 15.01.2020')).toBeVisible();

    await card(page, 'Verpasst').getByRole('checkbox').click();
    await expect(column(page, DONE_META.label).getByText('15.01.2020', { exact: true })).toBeVisible();
    await expect(page.getByText('Überfällig')).toHaveCount(0);
  });

  test('a half-typed date is not saved as removed', async ({ page }) => {
    const id = await seedWithDue(page, 'Halb', '2099-01-15');
    await page.reload();
    await openSection(page, TODO_SECTION.LATER);
    const dialog = await openCard(page, 'Halb');
    // Chromium focuses the first segment; Backspace empties just that one.
    await dialog.getByLabel('Frist (optional)').focus();
    await page.keyboard.press('Backspace');
    await expect(dialog.getByLabel('Frist (optional)')).toHaveValue('');
    await dialog.getByRole('button', { name: 'Speichern' }).click();

    await expect(dialog.locator('#todo-due:invalid')).toBeVisible();
    expect(await storedDue(page, id)).toBe('2099-01-15');

    // Removing on purpose still works from the half-typed state.
    await dialog.getByRole('button', { name: 'Frist entfernen' }).click();
    await save(page);
    await expect.poll(() => storedDue(page, id)).toBeUndefined();
  });

  test('a title edit keeps a stored timestamp and an unreadable value as they are', async ({ page }) => {
    const timestamp = '2099-01-15T23:30:00Z';
    const stampId = await seedWithDue(page, 'Stempel', timestamp);
    const oddId = await seedWithDue(page, 'Kaputt', 'irgendwann');
    await page.reload();
    await openSection(page, TODO_SECTION.LATER);
    // 23:30Z is already the next day in Berlin.
    await expect(card(page, 'Stempel').getByText('16.01.2099', { exact: true })).toBeVisible();
    await expect(card(page, 'Kaputt').getByText('Frist unlesbar')).toBeVisible();

    for (const [title, id, due] of [['Stempel', stampId, timestamp], ['Kaputt', oddId, 'irgendwann']]) {
      const dialog = await openCard(page, title);
      await dialog.getByPlaceholder('Titel…').fill(`${title} neu`);
      const saved = page.waitForResponse((r) => r.url().endsWith(`/api/todos/${id}`) && r.request().method() === 'PUT');
      await save(page);
      await saved;
      expect(await storedDue(page, id)).toBe(due);
    }

    const dialog = await openCard(page, 'Kaputt neu');
    await expect(dialog.getByText('irgendwann')).toBeVisible();
    await dialog.getByRole('button', { name: 'Frist entfernen' }).click();
    await save(page);
    await expect(page.getByText('Frist unlesbar')).toHaveCount(0);
    await expect.poll(() => storedDue(page, oddId)).toBeUndefined();
  });

  test('an idle board turns a card overdue at midnight in Berlin', async ({ page }) => {
    await seedWithDue(page, 'Heute', '2099-06-10');
    // 23:59 in Berlin (UTC+2).
    await page.clock.install({ time: new Date('2099-06-10T21:59:00Z') });
    await page.reload();
    await expect(card(page, 'Heute').getByText('10.06.2099', { exact: true })).toBeVisible();

    await page.clock.runFor(120_000);
    await expect(card(page, 'Heute').getByText('Überfällig: 10.06.2099')).toBeVisible();
  });

  test('a deadline set offline syncs once back online', async ({ page }) => {
    const id = await seedWithDue(page, 'Unterwegs', '2099-01-15');
    await page.reload();
    await openSection(page, TODO_SECTION.LATER);
    await expect(card(page, 'Unterwegs')).toBeVisible();
    await goOffline(page);

    const dialog = await openCard(page, 'Unterwegs');
    await dialog.getByLabel('Frist (optional)').fill('2099-02-20');
    await save(page);
    await expect(card(page, 'Unterwegs').getByText('20.02.2099', { exact: true })).toBeVisible();

    await goOnline(page);
    await expect.poll(() => storedDue(page, id), { timeout: 20_000 }).toBe('2099-02-20');
  });

  // 360px is the narrowest phone the row must fit; below that it wraps.
  for (const viewport of [{ width: 360, height: 800 }, PHONE_VIEWPORT, { width: 1280, height: 720 }]) {
    test(`deadline, remove button and column share one row at ${String(viewport.width)}px`, async ({ page }) => {
      // "Erledigen" is the widest column label.
      await seedWithDue(page, 'Schmal', '2099-01-15', QUADRANT.DO);
      await page.setViewportSize(viewport);
      await page.reload();
      const dialog = await openCard(page, 'Schmal');
      const dateInput = dialog.getByLabel('Frist (optional)');
      const select = dialog.getByLabel('Spalte');
      await expect(select).toHaveText(DO_META.label);
      const field = await boxOf(dateInput);
      const remove = await boxOf(dialog.getByRole('button', { name: 'Frist entfernen' }));
      const trigger = await boxOf(select);
      const frame = await boxOf(dialog);

      expect(remove.x).toBeGreaterThanOrEqual(field.x + field.width);
      expect(remove.y).toBeLessThan(field.y + field.height);
      expect(trigger.x).toBeGreaterThanOrEqual(remove.x + remove.width);
      expect(trigger.y).toBeLessThan(field.y + field.height);
      expect(trigger.y + trigger.height).toBeGreaterThan(field.y);
      expect(trigger.x + trigger.width).toBeLessThanOrEqual(frame.x + frame.width);

      // A squeezed date input clips its text without any overflow to measure, so compare
      // its width with the one its content asks for.
      const date = await dateInput.evaluate((el: HTMLInputElement) => {
        const actual = el.offsetWidth;
        el.style.cssText = 'width: max-content; min-width: max-content; flex: none';
        const needed = el.offsetWidth;
        el.style.cssText = '';
        return { actual, needed };
      });
      expect(date.actual).toBeGreaterThanOrEqual(date.needed);

      const overflowOf = (box: Locator) => box.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(await overflowOf(select.locator('[data-slot="select-value"]'))).toBeLessThanOrEqual(0);
      expect(await overflowOf(dialog)).toBeLessThanOrEqual(0);
      expect(await overflowOf(dialog.locator('[data-slot="todo-fields"]'))).toBeLessThanOrEqual(0);
      const title = await boxOf(dialog.getByPlaceholder('Titel…'));
      const saveButton = await boxOf(dialog.getByRole('button', { name: 'Speichern' }));
      expect(saveButton.x + saveButton.width).toBeLessThanOrEqual(title.x + title.width + 1);
      // At 360px the readable date takes more than an equal share.
      if (viewport.width >= PHONE_VIEWPORT.width) {
        const selectWidth = await select.evaluate((el: HTMLElement) => el.offsetWidth);
        expect(Math.abs(date.actual - selectWidth)).toBeLessThanOrEqual(1);
      }
    });
  }

  for (const viewport of [{ width: 360, height: 640 }, { width: 375, height: 667 }, { width: 1280, height: 540 }]) {
    test(`the dialog fits ${String(viewport.width)}x${String(viewport.height)}, only the description scrolls`, async ({ page }) => {
      const description = Array.from({ length: 60 }, (_, i) => `Zeile ${String(i + 1)}`).join('\n\n');
      const id = await seedWithDue(page, 'Lang', '2099-01-15', QUADRANT.DO);
      const response = await page.request.put(`/api/todos/${id}`, { data: { description } });
      expect(response.ok()).toBe(true);
      await page.setViewportSize(viewport);
      await page.reload();
      const dialog = await openCard(page, 'Lang');

      const expectFits = async () => {
        for (const box of [dialog, dialog.locator('[data-slot="todo-fields"]')]) {
          const overflow = await box.evaluate((el) => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight]);
          expect(overflow).toEqual([0, 0]);
        }
        await expect(dialog.getByRole('heading', { name: 'Aufgabe bearbeiten' })).toBeInViewport({ ratio: 1 });
        await expect(dialog.getByRole('button', { name: 'Speichern' })).toBeInViewport({ ratio: 1 });
      };

      const lastLine = dialog.getByText('Zeile 60', { exact: true });
      await expect(lastLine).not.toBeInViewport();
      await expectFits();
      await lastLine.scrollIntoViewIfNeeded();
      await expect(lastLine).toBeInViewport();
      await expectFits();

      await dialog.getByRole('radio', { name: 'Bearbeiten' }).click();
      const source = dialog.locator('.cm-scroller');
      await expect.poll(() => source.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
      await expectFits();
    });
  }

  test('on a landscape phone the fields scroll without overlapping, title and buttons stay', async ({ page }) => {
    const id = await seedWithDue(page, 'Quer', '2099-01-15', QUADRANT.DO);
    // Unknown ids still render as badges, which is all the height needs.
    const linkedNoteIds = Array.from({ length: 12 }, () => crypto.randomUUID());
    const response = await page.request.put(`/api/todos/${id}`, { data: { linkedNoteIds } });
    expect(response.ok()).toBe(true);
    await page.setViewportSize({ width: 667, height: 375 });
    await page.reload();
    const dialog = await openCard(page, 'Quer');
    await expect(dialog.getByText('Unbekannte Notiz')).toHaveCount(linkedNoteIds.length);

    const description = await boxOf(dialog.locator('.todo-description'));
    const label = await boxOf(dialog.getByText('Frist (optional)'));
    expect(description.height).toBeGreaterThan(80);
    expect(description.y + description.height).toBeLessThanOrEqual(label.y);

    await dialog.getByText('Unbekannte Notiz').last().scrollIntoViewIfNeeded();
    await expect(dialog.getByText('Unbekannte Notiz').last()).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole('heading', { name: 'Aufgabe bearbeiten' })).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole('button', { name: 'Speichern' })).toBeInViewport({ ratio: 1 });
  });
});

test.describe('Eingang sections', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/todos');
    await deleteAllTodos(page);
    // Noon in Berlin; every deadline below is relative to this day.
    await page.clock.install({ time: new Date('2099-06-10T10:00:00Z') });
  });

  test('far-off todos start closed with a count and run by deadline', async ({ page }) => {
    await seedWithDue(page, 'Bald', '2099-06-17');
    await seedWithDue(page, 'Herbst', '2099-10-01');
    await seedWithDue(page, 'Sommer', '2099-07-01');
    await seedWithDue(page, 'Irgendwann', '2100-10-01');
    await page.goto('/todos');

    await expect(sectionTrigger(page, TODO_SECTION.MONTHS)).toContainText('2');
    await expect(sectionTrigger(page, TODO_SECTION.LATER)).toContainText('1');
    await expect(inboxCards(page)).toHaveText([/Bald/]);

    // A new todo without a deadline must not vanish into a closed section.
    await addToInbox(page, 'Spontan');
    await expect(inboxCards(page)).toHaveText([/Bald/, /Spontan/]);

    await openSection(page, TODO_SECTION.MONTHS);
    await openSection(page, TODO_SECTION.LATER);
    await expect(inboxCards(page)).toHaveText([/Bald/, /Spontan/, /Sommer/, /Herbst/, /Irgendwann/]);
  });

  test('without far-off todos there are no section headings', async ({ page }) => {
    await seedWithDue(page, 'Bald', '2099-06-17');
    await page.goto('/todos');
    await expect(card(page, 'Bald')).toBeVisible();
    for (const label of Object.values(TODO_SECTION_LABEL)) {
      await expect(page.getByText(label, { exact: true })).toHaveCount(0);
    }
  });

  test('an idle board moves a todo up once it is seven days away', async ({ page }) => {
    await seedWithDue(page, 'Rutscht', '2099-06-18');
    await page.goto('/todos');
    await expect(sectionTrigger(page, TODO_SECTION.MONTHS)).toBeVisible();
    await expect(card(page, 'Rutscht')).toHaveCount(0);
    await expect(column(page, INBOX_META.label).getByText('Keine Aufgaben')).toBeVisible();

    await page.clock.fastForward('13:00:00');
    await expect(card(page, 'Rutscht')).toBeVisible();
    await expect(sectionTrigger(page, TODO_SECTION.MONTHS)).toHaveCount(0);
  });

  for (const viewport of [PHONE_VIEWPORT, { width: 1280, height: 720 }]) {
    test(`section heading and cards line up at ${String(viewport.width)}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      for (const [title, due] of [['A1', '2099-06-11'], ['A2', '2099-06-12'], ['B1', '2099-08-01'], ['B2', '2099-08-02']]) {
        await seedWithDue(page, title, due);
      }
      await page.goto('/todos');
      await openSection(page, TODO_SECTION.MONTHS);
      await expect(inboxCards(page)).toHaveCount(4);

      const trigger = sectionTrigger(page, TODO_SECTION.MONTHS);
      const frame = await boxOf(trigger);
      const label = await boxOf(trigger.getByText(TODO_SECTION_LABEL[TODO_SECTION.MONTHS]));
      const count = await boxOf(trigger.getByText('2', { exact: true }));
      const chevron = await boxOf(trigger.locator('svg'));
      const middle = (box: { y: number; height: number }) => box.y + box.height / 2;
      expect(Math.abs(middle(chevron) - middle(label))).toBeLessThanOrEqual(2);
      expect(Math.abs(middle(count) - middle(label))).toBeLessThanOrEqual(2);
      expect(chevron.x + chevron.width).toBeLessThanOrEqual(label.x);
      expect(frame.x + frame.width - (count.x + count.width)).toBeLessThanOrEqual(12);

      const weekHeading = column(page, INBOX_META.label).locator('p').filter({ hasText: TODO_SECTION_LABEL[TODO_SECTION.WEEK] });
      const weekLabel = await boxOf(weekHeading.getByText(TODO_SECTION_LABEL[TODO_SECTION.WEEK], { exact: true }));
      const weekCount = await boxOf(weekHeading.getByText('2', { exact: true }));
      expect(Math.abs(middle(weekCount) - middle(weekLabel))).toBeLessThanOrEqual(2);
      expect(Math.abs(weekCount.x + weekCount.width - (count.x + count.width))).toBeLessThanOrEqual(1);

      const [a1, a2, b1, b2] = await Promise.all([0, 1, 2, 3].map((i) => boxOf(inboxCards(page).nth(i))));
      expect(Math.abs(frame.width - a1.width)).toBeLessThanOrEqual(1);
      expect(Math.abs((b2.y - b1.y - b1.height) - (a2.y - a1.y - a1.height))).toBeLessThanOrEqual(1);
    });
  }
});
