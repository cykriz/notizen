import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import fs from 'fs/promises';
import path from 'path';
import {
  createNote,
  listNotes,
  getNote,
  updateNote,
  listAttachments,
  saveAttachment,
  deleteAttachment,
} from './fsNotes';
import { attachmentDownloadPath } from './attachmentUpload';
import { moveNoteToTrash, restoreNoteFromTrash } from './fsTrash';
import { listAllTags } from './tagTree';

describe('fsNotes', () => {
  const originalRoot = process.env.NOTES_ROOT;
  const testRoot = path.join(process.cwd(), `.test-notes-${String(Date.now())}`);

  beforeAll(() => {
    process.env.NOTES_ROOT = testRoot;
  });

  afterAll(async () => {
    if (originalRoot === undefined) {
      delete process.env.NOTES_ROOT;
    } else {
      process.env.NOTES_ROOT = originalRoot;
    }

    await fs.rm(testRoot, { recursive: true, force: true });
  });

  // Single sequential lifecycle: each step depends on the previous one's mutation
  // of shared filesystem state, so splitting into independent `test`s would either
  // require per-test fixtures or break under randomized order.
  test('full CRUD lifecycle (create → list → update → tags → attach → detach → delete)', async () => {
    const note = await createNote({ title: 'Test Note', content: '# Hello World', tags: ['dev/ts'] }, testRoot);
    expect(note.slug).toMatch(/^\d{4}-\d{2}-\d{2}-test-note-[a-f0-9]+$/);
    expect(note.tags[0]).toBe('dev/ts');
    expect(note.pinned).toBe(false);

    const listed = await listNotes(testRoot);
    expect(listed).toHaveLength(1);
    expect(listed[0].tags[0]).toBe('dev/ts');

    const fetched = await getNote(note.id, testRoot);
    expect(fetched?.content).toBe('# Hello World');

    const updated = await updateNote(note.id, { title: 'Updated', content: '# Updated', tags: ['a/b'], pinned: true }, testRoot);
    expect(updated.title).toBe('Updated');
    expect(updated.tags[0]).toBe('a/b');
    expect(updated.pinned).toBe(true);

    const allTags = listAllTags(await listNotes(testRoot));
    expect(allTags[0]).toBe('a/b');

    const att = await saveAttachment(note.id, new File(['data'], 'test.txt', { type: 'text/plain' }), testRoot);
    expect(att.id).toMatch(/^[a-f0-9]{8}$/);

    const atts = await listAttachments(note.id, testRoot);
    expect(atts).toHaveLength(1);

    await deleteAttachment(note.id, att.id, testRoot);
    expect(await listAttachments(note.id, testRoot)).toHaveLength(0);

    await moveNoteToTrash(note.id, testRoot);
    expect(await listNotes(testRoot)).toHaveLength(0);
  });

  // Removing a link from the body only unlinks the file: the note's "Anhänge"
  // list shows it again. Deletion is an explicit per-attachment action.
  test('an update never removes attachments, whatever the body', async () => {
    const note = await createNote({ title: 'Keep Files', content: 'text' }, testRoot);
    const image = await saveAttachment(note.id, new File(['img'], 'pic.png', { type: 'image/png' }), testRoot);
    const file = await saveAttachment(note.id, new File(['doc'], 'doc.pdf', { type: 'application/pdf' }), testRoot);
    const stored = async () => (await listAttachments(note.id, testRoot)).map((a) => a.id).sort();
    const countInList = async () => (await listNotes(testRoot)).find((n) => n.id === note.id)?.attachmentCount;
    const expected = [image.id, file.id].sort();

    // Unlinked attachments count: every stored file is visible on the note page.
    expect(await countInList()).toBe(2);
    expect((await getNote(note.id, testRoot))?.attachmentCount).toBe(2);

    const linkedBody = `![pic.png](${attachmentDownloadPath(note.id, image.id)})\n`
      + `[doc.pdf](${attachmentDownloadPath(note.id, file.id)})`;
    expect((await updateNote(note.id, { content: linkedBody }, testRoot)).attachmentCount).toBe(2);

    for (const content of ['text without links', '']) {
      const updated = await updateNote(note.id, { content }, testRoot);
      expect(updated.attachments.map((a) => a.id).sort()).toEqual(expected);
      expect(updated.attachmentCount).toBe(2);
      expect(await stored()).toEqual(expected);
      expect(await countInList()).toBe(2);
      await updateNote(note.id, { content: linkedBody }, testRoot);
    }

    // A title change renames the folder; the files move with it.
    await updateNote(note.id, { title: 'Keep Files Renamed', content: 'no links' }, testRoot);
    expect(await stored()).toEqual(expected);

    await moveNoteToTrash(note.id, testRoot);
  });

  // A body that starts with its own ---…--- block must not be read as the file's
  // frontmatter on write (it was merged into it, or written as char-indexed YAML).
  test('a body starting with a ---…--- block survives create, update, trash and restore', async () => {
    for (const content of ['---\nname: x\ndescription: y\n---\nBody', '---\ntext\n---\nBody']) {
      const note = await createNote({ title: 'Fenced Body', content }, testRoot);
      expect((await getNote(note.id, testRoot))?.content.trim()).toBe(content);
      await updateNote(note.id, { pinned: true }, testRoot);
      const updated = await getNote(note.id, testRoot);
      expect(updated?.content.trim()).toBe(content);
      expect(updated?.title).toBe('Fenced Body');
      await moveNoteToTrash(note.id, testRoot);
      await restoreNoteFromTrash(note.id, testRoot);
      expect((await getNote(note.id, testRoot))?.content.trim()).toBe(content);
      await moveNoteToTrash(note.id, testRoot);
    }
  });
});
