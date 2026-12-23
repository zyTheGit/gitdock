/** Pure three-way line merge and character diff helpers (ADR-0048 §2.6). */

export type BlockChoice = "ours" | "theirs" | "both" | "base" | "manual";

export interface MergeBlock {
  id: number;
  base: string;
  ours: string;
  theirs: string;
  /** "ours" / "theirs" = one-sided change; "none" = two-sided conflict. */
  nonConflict: "none" | "ours" | "theirs";
  note?: string;
  /** True when LCS budget exceeded and the whole text became one fallback block. */
  degraded?: boolean;
}

export type MergeSegment = { type: "common"; text: string } | { type: "block"; block: MergeBlock };

export type BlockResolutions = Record<number, { choice: BlockChoice; manual?: string }>;

interface LineHunk {
  start: number;
  end: number;
  otherStart: number;
  otherEnd: number;
}

const LCS_CELL_LIMIT = 2_000_000;
export const BLOCK_DEGRADE_LIMIT = 5000;

/** Split keeping line endings so concatenation reproduces exact input text. */
function splitLines(text: string): string[] {
  return text.length === 0 ? [] : (text.match(/[^\n]*\n|[^\n]+$/g) ?? []);
}

/** Compute changed base intervals between baseMid and otherMid via LCS; null = budget exceeded. */
function diffLineHunks(base: string[], other: string[]): LineHunk[] | null {
  let prefix = 0;
  while (prefix < base.length && prefix < other.length && base[prefix] === other[prefix]) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < base.length - prefix &&
    suffix < other.length - prefix &&
    base[base.length - 1 - suffix] === other[other.length - 1 - suffix]
  ) {
    suffix++;
  }
  const a = base.slice(prefix, base.length - suffix);
  const b = other.slice(prefix, other.length - suffix);
  const n = a.length;
  const m = b.length;
  if (n === 0 && m === 0) return [];
  if (n * m > LCS_CELL_LIMIT) return null;

  const width = m + 1;
  const dp = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * width + j] =
        a[i] === b[j]
          ? dp[(i + 1) * width + j + 1] + 1
          : Math.max(dp[(i + 1) * width + j], dp[i * width + j + 1]);
    }
  }

  const matches: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      matches.push([i, j]);
      i++;
      j++;
    } else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) {
      i++;
    } else {
      j++;
    }
  }

  const hunks: LineHunk[] = [];
  let curA = 0;
  let curB = 0;
  for (const [mi, mj] of matches) {
    if (mi > curA || mj > curB) {
      hunks.push({
        start: prefix + curA,
        end: prefix + mi,
        otherStart: prefix + curB,
        otherEnd: prefix + mj,
      });
    }
    curA = mi + 1;
    curB = mj + 1;
  }
  if (curA < n || curB < m) {
    hunks.push({
      start: prefix + curA,
      end: prefix + n,
      otherStart: prefix + curB,
      otherEnd: prefix + m,
    });
  }
  return hunks;
}

/** Build ordered common segments and numbered diff/conflict blocks. */
export function buildMergeSegments(base: string, ours: string, theirs: string): MergeSegment[] {
  const baseLines = splitLines(base);
  const oursHunks = diffLineHunks(baseLines, splitLines(ours));
  const theirsHunks = diffLineHunks(baseLines, splitLines(theirs));
  if (oursHunks === null || theirsHunks === null) {
    return [
      {
        type: "block",
        block: { id: 1, base, ours, theirs, nonConflict: "none", degraded: true },
      },
    ];
  }

  const tagged: Array<{ start: number; end: number; side: "ours" | "theirs"; hunk: LineHunk }> = [
    ...oursHunks.map((hunk) => ({ start: hunk.start, end: hunk.end, side: "ours" as const, hunk })),
    ...theirsHunks.map((hunk) => ({ start: hunk.start, end: hunk.end, side: "theirs" as const, hunk })),
  ].sort((x, y) => x.start - y.start || x.end - y.end || (x.side === "ours" ? -1 : 1));

  const oursLines = splitLines(ours);
  const theirsLines = splitLines(theirs);
  const segments: MergeSegment[] = [];
  let cursor = 0;
  let nextId = 1;
  let index = 0;

  while (index < tagged.length) {
    const first = tagged[index];
    let groupEnd = first.end;
    let oursStart = Infinity;
    let oursEnd = -1;
    let theirsStart = Infinity;
    let theirsEnd = -1;
    let groupStart = first.start;

    while (index < tagged.length && tagged[index].start <= groupEnd) {
      const item = tagged[index];
      groupStart = Math.min(groupStart, item.start);
      groupEnd = Math.max(groupEnd, item.end);
      if (item.side === "ours") {
        oursStart = Math.min(oursStart, item.hunk.otherStart);
        oursEnd = Math.max(oursEnd, item.hunk.otherEnd);
      } else {
        theirsStart = Math.min(theirsStart, item.hunk.otherStart);
        theirsEnd = Math.max(theirsEnd, item.hunk.otherEnd);
      }
      index++;
    }

    if (groupStart > cursor) {
      segments.push({ type: "common", text: baseLines.slice(cursor, groupStart).join("") });
    }
    const hasOurs = oursEnd >= 0;
    const hasTheirs = theirsEnd >= 0;
    const baseSlice = baseLines.slice(groupStart, groupEnd).join("");
    const oursText = hasOurs ? oursLines.slice(oursStart, oursEnd).join("") : baseSlice;
    const theirsText = hasTheirs ? theirsLines.slice(theirsStart, theirsEnd).join("") : baseSlice;
    segments.push({
      type: "block",
      block: {
        id: nextId++,
        base: baseSlice,
        ours: oursText,
        theirs: theirsText,
        nonConflict: hasOurs && hasTheirs ? "none" : hasOurs ? "ours" : "theirs",
      },
    });
    cursor = groupEnd;
  }

  if (cursor < baseLines.length) {
    segments.push({ type: "common", text: baseLines.slice(cursor).join("") });
  }
  return segments;
}

function withNewline(text: string): string {
  if (!text) return "";
  return text.endsWith("\n") ? text : `${text}\n`;
}

function joinBoth(ours: string, theirs: string): string {
  if (!ours) return theirs;
  if (!theirs) return ours;
  return withNewline(ours) + theirs.replace(/^\r?\n/, "");
}

function conflictMarkers(ours: string, theirs: string, oursLabel: string, theirsLabel: string): string {
  return `<<<<<<< ${oursLabel}\n${withNewline(ours)}=======\n${withNewline(theirs)}>>>>>>> ${theirsLabel}\n`;
}

function blockContent(
  block: MergeBlock,
  entry: { choice: BlockChoice; manual?: string } | undefined,
  oursLabel: string,
  theirsLabel: string,
): string {
  if (!entry) {
    if (block.nonConflict === "ours") return block.ours;
    if (block.nonConflict === "theirs") return block.theirs;
    return conflictMarkers(block.ours, block.theirs, oursLabel, theirsLabel);
  }
  switch (entry.choice) {
    case "ours":
      return block.ours;
    case "theirs":
      return block.theirs;
    case "base":
      return block.base;
    case "both":
      return joinBoth(block.ours, block.theirs);
    case "manual":
      return entry.manual ?? "";
  }
}

/** Assemble full result text; unresolved conflict blocks keep standard markers. */
export function assembleResult(
  segments: MergeSegment[],
  resolutions: BlockResolutions,
  sidesLabel?: { ours: string; theirs: string },
): string {
  const oursLabel = sidesLabel?.ours || "ours";
  const theirsLabel = sidesLabel?.theirs || "theirs";
  let out = "";
  for (const segment of segments) {
    const piece =
      segment.type === "common"
        ? segment.text
        : blockContent(segment.block, resolutions[segment.block.id], oursLabel, theirsLabel);
    if (!piece) continue;
    if (out && !out.endsWith("\n")) out += "\n";
    out += piece;
  }
  return out;
}

export function buildInitialResult(
  segments: MergeSegment[],
  sidesLabel?: { ours: string; theirs: string },
): string {
  return assembleResult(segments, {}, sidesLabel);
}

export function countMergeBlocks(segments: MergeSegment[]): { total: number; conflicts: number } {
  let total = 0;
  let conflicts = 0;
  for (const segment of segments) {
    if (segment.type === "block") {
      total++;
      if (segment.block.nonConflict === "none") conflicts++;
    }
  }
  return { total, conflicts };
}

export function countPendingBlocks(segments: MergeSegment[], resolutions: BlockResolutions): number {
  let pending = 0;
  for (const segment of segments) {
    if (segment.type === "block" && segment.block.nonConflict === "none" && !resolutions[segment.block.id]) {
      pending++;
    }
  }
  return pending;
}

/** Trigger high-volume fallback above 5000 total blocks or LCS budget degradation. */
export function shouldDegradeBlocks(segments: MergeSegment[], limit = BLOCK_DEGRADE_LIMIT): boolean {
  return (
    countMergeBlocks(segments).total > limit ||
    segments.some((segment) => segment.type === "block" && segment.block.degraded)
  );
}

export interface CharSegments {
  a: Array<{ text: string; changed: boolean }>;
  b: Array<{ text: string; changed: boolean }>;
}

/** Highlight changed middle span after trimming common prefix/suffix; long lines highlight whole text. */
export function diffChars(a: string, b: string): CharSegments {
  if (a === b) {
    return { a: a ? [{ text: a, changed: false }] : [], b: b ? [{ text: b, changed: false }] : [] };
  }
  if (a.length > 3000 || b.length > 3000) {
    return { a: a ? [{ text: a, changed: true }] : [], b: b ? [{ text: b, changed: true }] : [] };
  }
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++;
  }
  const segA: Array<{ text: string; changed: boolean }> = [];
  const segB: Array<{ text: string; changed: boolean }> = [];
  const push = (arr: Array<{ text: string; changed: boolean }>, text: string, changed: boolean) => {
    if (text) arr.push({ text, changed });
  };
  push(segA, a.slice(0, prefix), false);
  push(segB, b.slice(0, prefix), false);
  push(segA, a.slice(prefix, a.length - suffix), true);
  push(segB, b.slice(prefix, b.length - suffix), true);
  push(segA, suffix > 0 ? a.slice(a.length - suffix) : "", false);
  push(segB, suffix > 0 ? b.slice(b.length - suffix) : "", false);
  return { a: segA, b: segB };
}
