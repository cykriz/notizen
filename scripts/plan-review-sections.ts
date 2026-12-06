/**
 * Fence-aware `## …` section reads over plan text. A heading is a `#`/`##` line outside a code fence;
 * a section runs from its heading to the next one. Deeper headings (`###`) stay inside their section.
 */

interface Section {
  /** The heading line, `null` for the text before the first heading. */
  heading: string | null;
  lines: string[];
}

function splitSections(text: string): Section[] {
  const sections: Section[] = [{ heading: null, lines: [] }];
  let inFence = false;

  for (const line of text.split('\n')) {
    if (/^(```|~~~)/.test(line.trim())) {
      inFence = !inFence;
    }

    if (!inFence && /^#{1,2} /.test(line)) {
      sections.push({ heading: line, lines: [] });
    } else {
      sections[sections.length - 1].lines.push(line);
    }
  }

  return sections;
}

/** Body of a `## …` section without its heading, or `null`. Headings inside code fences don't count. */
export function extractSection(text: string, heading: string): string | null {
  const section = splitSections(text).find((s) => s.heading?.trim() === heading);
  const body = section?.lines.join('\n').trim() ?? '';

  return body.length > 0 ? body : null;
}

/** The text with the first section under `heading` (heading line included) removed; the rest verbatim. */
export function withoutSection(text: string, heading: string): string {
  const sections = splitSections(text);
  const index = sections.findIndex((s) => s.heading?.trim() === heading);

  return sections
    .filter((_, i) => i !== index)
    .flatMap((s) => (s.heading === null ? s.lines : [s.heading, ...s.lines]))
    .join('\n');
}
