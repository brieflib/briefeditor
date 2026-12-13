import {Leaf, LeafGroup} from "@/core/normalize/type/leaf";
import tagHierarchy, {TagHierarchy} from "@/core/normalize/type/tag-hierarchy";
import {Display, isSchemaContain, isSchemaContainNodeName} from "@/core/normalize/type/schema";
import {CursorPosition, getCursorPositionFrom, isCollapsed} from "@/core/shared/type/cursor-position";
import {Direction} from "@/core/shared/type/direction";
import {
    charLengthAfter,
    charLengthBefore,
    getBlockElement,
    getElement,
    getFirstText,
    getNextNotBlankLeaf,
    getPreviousNotBlankLeaf,
    hasSelfCloseDescendant,
    imageBlockClass,
    imageSizeClasses,
    isOnlySelfClose,
    removeFollowingElement,
    removePrecedingElement
} from "@/core/shared/element-util";
import {Carrier} from "@/core/carrier/carrier";
import {Attributes} from "@/core/command/type/command";
import {applyAttributes} from "@/core/command/util/command-util";
import {AvailableClasses} from "@/core/shared/available-classes";
import {mergeItems} from "@/core/list/list";
import {getDirectChildren, isListEmpty} from "@/core/list/util/list-util";

/** A node and offset in a rebuilt fragment. */
export interface LeafPosition {
    readonly node: Node;
    readonly offset: number;
}

/** A rebuilt fragment together with the cursor endpoints mapped through the rebuild. */
export interface CollapsedLeaves {
    readonly node: Node;
    readonly start: LeafPosition | undefined;
    readonly end: LeafPosition | undefined;
}

/**
 * Rebuilds a detached fragment into the schema: every leaf is read with the tags that stood
 * over it, any of `tagsToRemove` is dropped, the rest are ordered by the tag hierarchy with
 * consecutive duplicates removed.
 *
 * @returns A new fragment built of cloned elements around the leaves themselves, which are
 * moved out of `toNormalize`, and the cursor endpoints mapped onto those leaves.
 */
export function normalizeNew(contentEditable: Node,
                             block: DocumentFragment,
                             cursorPosition: CursorPosition): CollapsedLeaves {
    const leaves = normalizeLeavesNew(getTextNodes(block)
        .map(textNode => toLeafWithParents(contentEditable, textNode)));

    return collapseLeavesNew(leaves, cursorPosition);
}

/** Rebuilds every leaf into the schema, in one mapper pass per rule. */
function normalizeLeavesNew(leaves: Leaf[]) {
    return leaves
        .map(leaf => divideFirstLevels(leaf))
        .map(leaf => sortLeafParents(leaf))
        .map(leaf => removeSelfCloseInlines(leaf))
        .map(leaf => removeConsecutiveDuplicates(leaf));
}

/**
 * Rebuilds a detached fragment into the schema like {@link normalizeNew}, dropping `tagsToRemove` only from the
 * parents of `selectedTexts`.
 */
export function normalizeRemoveNew(contentEditable: Node,
                                   toNormalize: DocumentFragment,
                                   selectedTexts: Node[],
                                   tagsToRemove: string[],
                                   cursorPosition: CursorPosition): CollapsedLeaves {
    const leaves = getTextNodes(toNormalize)
        .map(textNode => toLeafWithParents(contentEditable, textNode))
        .map(leaf => filterSelectedLeafParentsNew(selectedTexts, tagsToRemove, leaf))
        .map(leaf => divideFirstLevels(leaf))
        .map(leaf => sortLeafParents(leaf))
        .map(leaf => removeSelfCloseInlines(leaf))
        .map(leaf => removeConsecutiveDuplicates(leaf));

    return collapseLeavesNew(leaves, cursorPosition);
}

/** Drops `tagsToRemove` from the leaf's parents when its leaf node is one of `selectedTexts`; other leaves are left as is. */
function filterSelectedLeafParentsNew(selectedTexts: Node[], tagsToRemove: string[], leaf: Leaf) {
    const leafNode = leaf.getNode();
    if (!leafNode || !selectedTexts.includes(leafNode)) {
        return leaf;
    }

    return filterLeafParentsNew(tagsToRemove, leaf);
}

/**
 * Rebuilds a detached fragment into the schema, replacing the selected `blocks`, list items or lines, with
 * `targetTags`. A line the replacement left in a list is divided out of it.
 */
export function normalizeReplaceBlockNew(contentEditable: Node,
                                         toNormalize: DocumentFragment,
                                         blocks: Node[],
                                         targetTags: string[],
                                         cursorPosition: CursorPosition): CollapsedLeaves {
    // Leaves under the same block share its replacement, so they collapse into one block again
    const replacements = new Map<Node, HTMLElement[]>();
    const leaves = getTextNodes(toNormalize)
        .map(textNode => toLeafWithParents(contentEditable, textNode))
        .map(leaf => replaceLeafParentsNew(blocks, targetTags, replacements, leaf))
        .map(leaf => divideFirstLevels(leaf))
        .map(leaf => sortLeafParents(leaf))
        .map(leaf => removeConsecutiveDuplicates(leaf));

    return collapseLeavesNew(leaves, cursorPosition);
}

/** Merges the list item at the caret into the item before it when Backspace stands at the item's start. */
export function mergePreviousListItem(contentEditable: HTMLElement, cursorPosition: CursorPosition): CursorPosition | undefined {
    const lastLine = getElement(contentEditable, cursorPosition.endContainer, [Display.List]);
    if (!lastLine) {
        return;
    }

    const previousLeaf = getPreviousNotBlankLeaf(contentEditable, cursorPosition.startContainer);
    if (!previousLeaf) {
        return;
    }

    const firstLine = getElement(contentEditable, previousLeaf, [Display.List, Display.FirstLevel]);
    if (firstLine && isSchemaContain(firstLine, [Display.List]) && !isOnlySelfClose(lastLine)) {
        removePrecedingElement(contentEditable, cursorPosition);
        return mergeItems(contentEditable, firstLine, lastLine, Direction.Previous, cursorPosition);
    }
}

/** Merges the list item after the caret into the item at the caret when Delete stands at the item's end. */
export function mergeNextListItem(contentEditable: HTMLElement, cursorPosition: CursorPosition): CursorPosition | undefined {
    const firstLine = getElement(contentEditable, cursorPosition.startContainer, [Display.List]);
    if (!firstLine) {
        return;
    }

    const nextLeaf = getNextNotBlankLeaf(contentEditable, cursorPosition.startContainer);
    if (!nextLeaf) {
        return;
    }

    const lastLine = getElement(contentEditable, nextLeaf, [Display.List, Display.FirstLevel]);
    if (lastLine && isSchemaContain(lastLine, [Display.List]) && !isOnlySelfClose(firstLine)) {
        cursorPosition = removeFollowingElement(contentEditable, cursorPosition);
        return mergeItems(contentEditable, firstLine, lastLine, Direction.Next, cursorPosition);
    }
}

/**
 * Merges the empty list item at the caret into the item above it, keeping its nested list, and
 * moves the caret onto that nested line.
 */
export function mergeEmptyItemIntoPrevious(contentEditable: HTMLElement,
                                          cursorPosition: CursorPosition): CursorPosition | undefined {
    const emptyLine = getElement(contentEditable, cursorPosition.startContainer, [Display.List]);
    if (!emptyLine || !isListEmpty(emptyLine)) {
        return;
    }

    const nestedWrapper = getDirectChildren(emptyLine, [Display.ListWrapper])[0];
    if (!nestedWrapper) {
        return;
    }

    const nestedText = getFirstText(nestedWrapper);
    const mergedCursor = mergePreviousListItem(contentEditable, cursorPosition);
    if (!mergedCursor) {
        return;
    }

    return getCursorPositionFrom(nestedText, 0, nestedText, 0);
}

/**
 * Handles Backspace at the start of a line: removes the self-close tag before the caret, then drops what the
 * removal left empty. Anything still holding content merges the caret's line into the line above it.
 */
export function backspaceBlockNew(contentEditable: HTMLElement,
                                  toNormalize: DocumentFragment,
                                  cursorPosition: CursorPosition): CollapsedLeaves {
    const leaves = getTextNodes(toNormalize)
        .map(textNode => toLeafWithParents(contentEditable, textNode));
    const group = new LeafGroup(leaves);

    const cursorLeaf = getCursorLeaf(contentEditable, group.leaves, cursorPosition.startContainer);
    const caretLine = cursorLeaf.getFirstLine();
    const previousLeaf = group.getPrevious(cursorLeaf);

    // An empty line at the caret goes when the line above holds content or there is none above it.
    const droppedLine = getDroppedCaretLine(group, caretLine, previousLeaf);
    if (droppedLine) {
        return collapseBlockLeaves(
            group.withoutLeavesUnder(droppedLine).leaves,
            getDroppedLineCursor(group, cursorLeaf, previousLeaf, cursorPosition)
        );
    }

    // Remove the self-close tag before the caret, the way backspaceCharacterNew removes the character before it.
    const {cursorPosition: cursor, removedLeaf} = backspaceBrNew(group, cursorPosition);

    // The line the removed tag closed is gone, or is still an empty line of another kind: Backspace ends there.
    if (removedLeaf && endsBlockEdit(group, removedLeaf, caretLine)) {
        return collapseBlockLeaves(group.leaves, cursor);
    }

    return normalizeMergeLeavesNew(contentEditable, group.leaves, cursorPosition, Direction.Previous);
}

/**
 * The line an empty caret line is dropped in favour of, or undefined when the caret's line keeps standing.
 * A line holding only self-close tags goes when the line before it holds content, or when there is none.
 */
function getDroppedCaretLine(group: LeafGroup,
                             caretLine: Node | undefined,
                             previousLeaf: Leaf | undefined) {
    if (!group.isOnlySelfClose(caretLine)) {
        return;
    }

    if (!previousLeaf) {
        return caretLine;
    }

    return group.hasContent(previousLeaf.getFirstLine()) ? caretLine : undefined;
}

/** The caret left by dropping the empty caret line: at the end of the content above, or at the start of the next leaf. */
function getDroppedLineCursor(group: LeafGroup,
                              cursorLeaf: Leaf,
                              previousLeaf: Leaf | undefined,
                              cursorPosition: CursorPosition): CursorPosition {
    if (previousLeaf && group.hasContent(previousLeaf.getFirstLine())) {
        return getLeafEndCursor(previousLeaf);
    }

    const nextLeaf = group.getNext(cursorLeaf);

    return nextLeaf ? getLeafStartCursor(nextLeaf) : cursorPosition;
}

/**
 * Whether the edit ends with the removed self-close tag: the line it closed is gone, or is now an empty line
 * of another kind than the caret's.
 */
function endsBlockEdit(group: LeafGroup, removedLeaf: Leaf, caretLine: Node | undefined) {
    const removedLine = removedLeaf.getFirstLine();
    if (group.getLineLeaves(removedLine).length === 0) {
        return true;
    }

    return removedLine?.nodeName !== caretLine?.nodeName && group.isOnlySelfClose(removedLine);
}

/** Rebuilds the leaves into the schema, dropping the text leaves the edit emptied, with the cursor mapped through. */
function collapseBlockLeaves(leaves: Leaf[], cursorPosition: CursorPosition): CollapsedLeaves {
    return collapseLeavesNew(removeEmptyTextLeaves(normalizeLeavesNew(leaves)), cursorPosition);
}

/**
 * Removes the self-close tag standing before the caret, the br closing the line above or the image ending its
 * block, the way {@link backspaceCharacterNew} removes the character before the caret.
 *
 * @returns The unchanged cursor and the leaf the removal took out, if any.
 */
function backspaceBrNew(group: LeafGroup, cursorPosition: CursorPosition) {
    const cursorLeaf = group.leaves.find(leaf => leaf.getNode() === cursorPosition.startContainer);
    if (!cursorLeaf) {
        return {cursorPosition, removedLeaf: undefined};
    }

    const previousLeaf = group.getPrevious(cursorLeaf);
    if (!previousLeaf || !previousLeaf.isSelfClose()) {
        return {cursorPosition, removedLeaf: undefined};
    }

    group.remove(previousLeaf);

    return {cursorPosition, removedLeaf: previousLeaf};
}

/**
 * Handles Delete at the end of a line: removes the self-close tag after the caret, then drops what the
 * removal left empty. Anything still holding content merges the caret's line into the line below it.
 */
export function deleteBlockNew(contentEditable: HTMLElement,
                               toNormalize: DocumentFragment,
                               cursorPosition: CursorPosition): CollapsedLeaves {
    const leaves = getTextNodes(toNormalize)
        .map(textNode => toLeafWithParents(contentEditable, textNode));
    const group = new LeafGroup(leaves);

    const cursorLeaf = getCursorLeaf(contentEditable, group.leaves, cursorPosition.startContainer);
    const caretLine = cursorLeaf.getFirstLine();
    const nextLeaf = group.getNext(cursorLeaf);

    // An empty line at the caret goes when the line below holds content, the caret landing at the start of it.
    if (group.isOnlySelfClose(caretLine) && nextLeaf && group.hasContent(nextLeaf.getFirstLine())) {
        return collapseLeavesNew(
            group.withoutLeavesUnder(caretLine).withoutEmptyText().leaves,
            getLeafStartCursor(nextLeaf)
        );
    }

    // With nothing below it, the empty line goes and the caret lands on the previous leaf.
    if (group.isOnlySelfClose(caretLine) && !nextLeaf) {
        const previousLeaf = group.getPrevious(cursorLeaf);
        if (previousLeaf) {
            return collapseLeavesNew(
                group.withoutLeavesUnder(caretLine).withoutEmptyText().leaves,
                getLeafEndCursor(previousLeaf)
            );
        }

        return collapseLeavesNew(group.withoutLeavesUnder(caretLine).withoutEmptyText().leaves, cursorPosition);
    }

    // Remove the self-close tag after the caret, the way deleteCharacterNew removes the character after it.
    const {cursorPosition: cursor, removedLeaf} = deleteBrNew(group, cursorPosition);
    if (!removedLeaf) {
        return normalizeMergeLeavesNew(contentEditable, group.leaves, cursorPosition, Direction.Next);
    }

    // The line the removed tag closed is gone, or is still an empty line of another kind: Delete ends there.
    const removedLine = removedLeaf.getFirstLine();
    if (group.getLineLeaves(removedLine).length === 0) {
        return collapseLeavesNew(group.withoutEmptyText().leaves, cursor);
    }

    if (removedLine?.nodeName !== caretLine?.nodeName && group.isOnlySelfClose(removedLine)) {
        return collapseLeavesNew(group.withoutEmptyText().leaves, cursor);
    }

    return normalizeMergeLeavesNew(contentEditable, group.leaves, cursorPosition, Direction.Next);
}

/**
 * Removes the self-close tag standing after the caret, the br closing the line below or the image ending its
 * block, the way {@link deleteCharacterNew} removes the character after the caret.
 *
 * @returns The unchanged cursor and the leaf the removal took out, if any.
 */
function deleteBrNew(group: LeafGroup, cursorPosition: CursorPosition) {
    const cursorLeaf = group.leaves.find(leaf => leaf.getNode() === cursorPosition.startContainer);
    if (!cursorLeaf) {
        return {cursorPosition, removedLeaf: undefined};
    }

    const nextLeaf = group.getNext(cursorLeaf);
    if (!nextLeaf || !nextLeaf.isSelfClose()) {
        return {cursorPosition, removedLeaf: undefined};
    }

    group.remove(nextLeaf);

    return {cursorPosition, removedLeaf: nextLeaf};
}

/** A collapsed cursor at the end of `leaf`: after its text, or on a self-close tag. */
function getLeafEndCursor(leaf: Leaf): CursorPosition {
    const node = leaf.getNode() as Node;

    return getCursorPositionFrom(node, leaf.getEndOffset(), node, leaf.getEndOffset());
}

/** A collapsed cursor at the start of `leaf`. */
function getLeafStartCursor(leaf: Leaf): CursorPosition {
    const node = leaf.getNode() as Node;

    return getCursorPositionFrom(node, 0, node, 0);
}

export function getNormalizedCursorPosition(normalized: CollapsedLeaves) {
    const {start, end} = normalized;

    return start && end
        ? getCursorPositionFrom(start.node, start.offset, end.node, end.offset)
        : undefined;
}

/**
 * Rebuilds a detached fragment into the schema, moving the leaves of the moving line into the
 * receiving line chosen by `direction`.
 */
export function normalizeMergeNew(contentEditable: HTMLElement,
                                  toNormalize: DocumentFragment,
                                  cursorPosition: CursorPosition,
                                  direction = Direction.Previous): CollapsedLeaves {
    const leaves = getTextNodes(toNormalize)
        .map(textNode => toLeafWithParents(contentEditable, textNode));

    return normalizeMergeLeavesNew(contentEditable, leaves, cursorPosition, direction);
}

/**
 * Rebuilds leaves into the schema, moving the leaves of the moving line into the receiving line
 * chosen by `direction`.
 */
export function normalizeMergeLeavesNew(contentEditable: HTMLElement,
                                        leaves: Leaf[],
                                        cursorPosition: CursorPosition,
                                        direction = Direction.Previous): CollapsedLeaves {
    const {receivingLine, movingLine} = getMergeLinesNew(contentEditable, leaves, cursorPosition, direction);
    const receivingLeaf = getCursorLeaf(contentEditable, leaves, receivingLine);
    const receivingParents = getLineParents(receivingLeaf, receivingLine);

    // Two empty blocks have no text node to stand for them, so the receiving line keeps its own chain
    let mergeLeaves = leaves;
    if (mergeLeaves.length === 0) {
        mergeLeaves = [receivingLeaf];
    }

    mergeLeaves = mergeLeaves.map(leaf => mergeLeafParentsNew(receivingParents, movingLine, leaf));

    return addPlaceholderIfEmpty(normalizeLeavesNew(mergeLeaves), cursorPosition);
}

/**
 * Finds the line that survives the merge and the line whose leaves move into it. A collapsed
 * caret moves the line on `direction`'s side into the caret's line; a selection moves the line
 * at the end of the cursor into the line at its start.
 *
 * @returns `receivingLine`, which keeps its place, and `movingLine`, whose leaves are re-parented.
 */
function getMergeLinesNew(contentEditable: HTMLElement,
                          leaves: Leaf[],
                          cursorPosition: CursorPosition,
                          direction: Direction): { receivingLine: Node; movingLine: Node } {
    const caretRoot = getCursorRoot(contentEditable, leaves, cursorPosition.endContainer);
    const caretLine = getCursorLine(cursorPosition.endContainer) ?? cursorPosition.endContainer;

    if (!isCollapsed(cursorPosition)) {
        return {
            receivingLine: getCursorRoot(contentEditable, leaves, cursorPosition.startContainer) ??
                getCursorLine(cursorPosition.startContainer) ?? cursorPosition.startContainer,
            movingLine: getCursorLine(cursorPosition.endContainer) ?? cursorPosition.endContainer
        };
    }

    if (direction === Direction.Next) {
        const nextRoot = caretRoot?.nextElementSibling;
        return {
            receivingLine: caretLine,
            movingLine: nextRoot ? getMovingLine(leaves, nextRoot) ?? caretLine : caretLine
        };
    }

    const previousRoot = caretRoot?.previousElementSibling;
    return {
        receivingLine: previousRoot ? getReceivingLine(leaves, previousRoot) ?? caretLine : caretLine,
        movingLine: caretLine
    };
}

/** The root block holding the cursor endpoint, taken from the leaf's own parent chain. */
function getCursorRoot(contentEditable: HTMLElement, leaves: Leaf[], container: Node): HTMLElement | undefined {
    const root = getCursorLeaf(contentEditable, leaves, container).getParents().at(0);

    return root instanceof HTMLElement && isSchemaContain(root, [Display.FirstLevel, Display.List]) ? root : undefined;
}

/** The closest first-level line holding the cursor endpoint. */
function getCursorLine(container: Node) {
    let line: Node | null = container;
    while (line) {
        if (isSchemaContain(line, [Display.FirstLevel, Display.List])) {
            return line;
        }

        line = line.parentElement;
    }

    return undefined;
}

/** The line a boundary Backspace merges into: a list's deepest last line, or the root block itself. */
function getReceivingLine(leaves: Leaf[], root: Node): Node {
    if (!isSchemaContain(root, [Display.ListWrapper])) {
        return getCursorLine(root) ?? root;
    }

    const lastLeaf = leaves.findLast(leaf => leaf.getParents().includes(root));

    return lastLeaf?.getFirstLine() ?? getCursorLine(root) ?? root;
}

/**
 * The line a boundary Delete merges from: a list's first line, or the next root block itself. Taking the
 * wrapper as the moving line would carry the item below it into the receiving line, nesting an item in a
 * block that can't hold one.
 */
function getMovingLine(leaves: Leaf[], root: Node): Node {
    if (!isSchemaContain(root, [Display.ListWrapper])) {
        return getCursorLine(root) ?? root;
    }

    const firstLeaf = leaves.find(leaf => leaf.getParents().includes(root));

    return firstLeaf?.getFirstLine() ?? getCursorLine(root) ?? root;
}

/** The leaf standing at a cursor endpoint: one of the collected leaves, or a chain built from the endpoint itself. */
function getCursorLeaf(contentEditable: HTMLElement, leaves: Leaf[], container: Node): Leaf {
    const leaf = leaves.find(item => item.getNode() === container || item.getParents().includes(container));
    if (leaf) {
        return leaf;
    }

    return toLeafWithParents(contentEditable, container);
}

/** The leaf's parents up to and including `line`, so the moved leaves join the receiving line's own chain. */
function getLineParents(leaf: Leaf, line: Node) {
    const parents = leaf.getParents();
    const lineIndex = parents.indexOf(line);
    if (lineIndex < 0) {
        return [line];
    }

    return parents.slice(0, lineIndex + 1);
}

/**
 * Adds a placeholder br when no rebuilt leaf holds content; otherwise collapses the leaves with the cursor
 * mapped through them.
 */
function addPlaceholderIfEmpty(leaves: Leaf[], cursorPosition: CursorPosition): CollapsedLeaves {
    const leaf = leaves.at(0);
    // The merged result has nothing to render, so add a placeholder br.
    if (leaf && leaves.every(item => !item.hasNodeContent())) {
        const br = addPlaceholderBr(leaf);
        return collapseLeavesNew(leaves, getCursorPositionFrom(br, 0, br, 0));
    }

    return collapseLeavesNew(leaves, getCursorPositionFromLeaves(leaves, cursorPosition));
}

/**
 * Returns `cursorPosition` when both endpoints still stand in `leaves`; when the edit removed or shortened one of
 * them, the caret collapses onto the other.
 */
function getCursorPositionFromLeaves(leaves: Leaf[], cursorPosition: CursorPosition): CursorPosition {
    const hasStart = isLeafEndpoint(leaves, cursorPosition.startContainer, cursorPosition.startOffset);
    const hasEnd = isLeafEndpoint(leaves, cursorPosition.endContainer, cursorPosition.endOffset);
    if (hasStart === hasEnd) {
        return cursorPosition;
    }

    const container = hasStart ? cursorPosition.startContainer : cursorPosition.endContainer;
    const offset = hasStart ? cursorPosition.startOffset : cursorPosition.endOffset;

    return getCursorPositionFrom(container, offset, container, offset);
}

/** Whether `leaves` holds `container`, with `offset` still standing inside its text when it is a text node. */
function isLeafEndpoint(leaves: Leaf[], container: Node, offset: number) {
    const leaf = leaves.find(item => item.getNode() === container);

    return !!leaf && (!(container instanceof Text) || offset <= container.data.length);
}

/**
 * Puts a br in place of `leaf`, inside it when the leaf itself stands for a block, and returns it.
 */
function addPlaceholderBr(leaf: Leaf) {
    const node = leaf.getNode();
    if (node instanceof Text) {
        const br = document.createElement("br");
        leaf.replaceNode(br);
        return br;
    }

    if (isSchemaContain(node, [Display.SelfClose])) {
        return node as HTMLElement;
    }

    const br = document.createElement("br");
    leaf.addParent(br);
    return br;
}

/**
 * Replaces the leaf's parents up to and including `movingLine` with `receivingParents`, so the leaf
 * collapses into the receiving line. A leaf outside `movingLine` is left as is.
 */
export function mergeLeafParentsNew(receivingParents: Node[], movingLine: Node, leaf: Leaf) {
    const parents = leaf.getParents();
    const movingIndex = parents.indexOf(movingLine);
    if (movingIndex < 0) {
        return leaf;
    }

    // The same element instances as the receiving line's own leaves, so collapseLeavesNew groups them together
    leaf.setParents([...receivingParents, ...parents.slice(movingIndex + 1)]);

    return leaf;
}

/**
 * Rebuilds a detached fragment into the schema, dividing `block` at `breakText`: the leaves after it go into a new
 * block of the same tag. `block` must stand in `toNormalize`.
 */
export function normalizeBreakNew(contentEditable: Node,
                                  toNormalize: DocumentFragment,
                                  block: Node,
                                  breakText: Text,
                                  cursorPosition: CursorPosition): CollapsedLeaves {
    addEmptyLinePlaceholders(block, breakText);

    // A new element rather than a clone, so the block's attributes and classes stay with the first line only
    const newBlock = document.createElement(block.nodeName);
    const leaves = getTextNodes(toNormalize)
        .map(textNode => toLeafWithParents(contentEditable, textNode))
        .map(leaf => breakLeafParentsNew(block, newBlock, breakText, leaf))
        .map(leaf => divideFirstLevels(leaf))
        .map(leaf => sortLeafParents(leaf))
        .map(leaf => removeSelfCloseInlines(leaf))
        .map(leaf => removeConsecutiveDuplicates(leaf));

    return collapseLeavesNew(leaves, cursorPosition);
}

/**
 * Puts a br on each side of `breakText` holding no leaf of `block`, since an empty line shows a br. A nested list
 * is a line of its own, so its leaves don't count.
 */
function addEmptyLinePlaceholders(block: Node, breakText: Text) {
    const lineLeaves = Array.from(block.childNodes)
        .filter(child => !isSchemaContain(child, [Display.ListWrapper]))
        .flatMap(child => getTextNodes(child));

    const hasLeafBefore = lineLeaves.some(leaf => breakText.compareDocumentPosition(leaf) & Node.DOCUMENT_POSITION_PRECEDING);
    if (!hasLeafBefore) {
        breakText.before(document.createElement("br"));
    }

    const hasLeafAfter = lineLeaves.some(leaf => breakText.compareDocumentPosition(leaf) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (!hasLeafAfter) {
        breakText.after(document.createElement("br"));
    }
}

/**
 * Replaces `block` among the leaf's parents with `newBlock` when the leaf follows `breakText`. A leaf before the break
 * or outside `block` is left as is.
 */
export function breakLeafParentsNew(block: Node, newBlock: HTMLElement, breakText: Text, leaf: Leaf) {
    const parents = leaf.getParents();
    const blockIndex = parents.indexOf(block);
    const leafNode = leaf.getNode();
    const isAfterBreak = !!leafNode && !!(breakText.compareDocumentPosition(leafNode) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (blockIndex < 0 || !isAfterBreak) {
        return leaf;
    }

    // The same instance for every leaf after the break, so collapseLeavesNew groups them into one block
    leaf.setParents([...parents.slice(0, blockIndex), newBlock, ...parents.slice(blockIndex + 1)]);

    return leaf;
}

/**
 * Rebuilds the block holding the carrier, dropping `tagsToRemove` from the carrier's parents only. Self-closing
 * leaves keep their inline tags, so an empty line like <strong><br></strong> stays as it is.
 */
export function normalizeCarrierNew(contentEditable: Node,
                                    toNormalize: DocumentFragment,
                                    carrierText: Text,
                                    tagsToRemove: string[],
                                    cursorPosition: CursorPosition): CollapsedLeaves {
    const leaves = getTextNodes(toNormalize)
        .map(textNode => toLeafWithParents(contentEditable, textNode))
        .map(leaf => leaf.getNode() === carrierText ? filterLeafParentsNew(tagsToRemove, leaf) : leaf)
        .map(leaf => sortLeafParents(leaf))
        .map(leaf => removeConsecutiveDuplicates(leaf));

    return collapseLeavesNew(leaves, cursorPosition);
}

/** Rebuilds `toNormalize` after Backspace through the Backspace mapper passes. */
export function normalizeBackspaceNew(contentEditable: HTMLElement,
                                      toNormalize: DocumentFragment,
                                      cursorPosition: CursorPosition): CollapsedLeaves {
    const leaves = getTextNodes(toNormalize)
        .map(textNode => toLeafWithParents(contentEditable, textNode));

    cursorPosition = backspaceCharacterNew(leaves, cursorPosition);
    cursorPosition = selfCloseNew(leaves, cursorPosition, Direction.Previous);
    cursorPosition = emptyLinePlaceholderNew(leaves, cursorPosition);

    return collapseLeavesNew(removeEmptyTextLeaves(leaves), cursorPosition);
}

/** Rebuilds `toNormalize` after Delete through the Delete mapper passes. */
export function normalizeDeleteNew(contentEditable: HTMLElement,
                                   toNormalize: DocumentFragment,
                                   cursorPosition: CursorPosition): CollapsedLeaves {
    let leaves = getTextNodes(toNormalize)
        .map(textNode => toLeafWithParents(contentEditable, textNode));

    cursorPosition = deleteCharacterNew(leaves, cursorPosition);
    cursorPosition = selfCloseNew(leaves, cursorPosition, Direction.Next);
    cursorPosition = emptyLinePlaceholderNew(leaves, cursorPosition);

    leaves = removeEmptyTextLeaves(leaves);

    return collapseLeavesNew(leaves, cursorPosition);
}

/** Drops the text leaves an edit emptied when their line still keeps standing through other content. */
function removeEmptyTextLeaves(leaves: Leaf[]) {
    return new LeafGroup(leaves).withoutEmptyText().leaves;
}

/** Gives a line an edit emptied a br to stand on, moving the cursor onto it. */
function emptyLinePlaceholderNew(leaves: Leaf[], cursorPosition: CursorPosition) {
    const leaf = leaves.find(leaf => leaf.getNode() === cursorPosition.startContainer);
    if (!leaf) {
        return cursorPosition;
    }

    if (!leaf.hasContent()) {
        const br = addPlaceholderBr(leaf);
        return getCursorPositionFrom(br, 0, br, 0);
    }

    return cursorPosition;
}

/**
 * Removes the character before the cursor, stepping back over both units of an emoji. With the
 * cursor at the start of its text, the character goes from the closest text before it, found by
 * walking up the leaf's parents.
 */
function backspaceCharacterNew(leaves: Leaf[], cursorPosition: CursorPosition) {
    const leafIndex = leaves.findIndex(leaf => leaf.getNode() === cursorPosition.startContainer);
    const leaf = leaves[leafIndex];
    const text = leaf?.getNode();
    if (!leaf || !(text instanceof Text)) {
        return cursorPosition;
    }

    if (cursorPosition.startOffset > 0) {
        const offset = removeCharacterBefore(text, cursorPosition.startOffset);
        // Text is cleared - move cursor to the previous node.
        if (!text.data && leaf.hasContent()) {
            const previousNode = leaves[leafIndex - 1]?.getNode();
            if (previousNode) {
                const previousOffset = previousNode instanceof Text ? previousNode.data.length : 0;
                return getCursorPositionFrom(previousNode, previousOffset, previousNode, previousOffset);
            }
        }

        return getCursorPositionFrom(text, offset, text, offset);
    }

    const previousText = getPreviousText(leaf, leaves[leafIndex - 1]);
    if (!previousText) {
        return cursorPosition;
    }

    const offset = removeCharacterBefore(previousText, previousText.data.length);
    if (!previousText.data) {
        return getCursorPositionFrom(text, 0, text, 0);
    }
    return getCursorPositionFrom(previousText, offset, previousText, offset);
}

/**
 * Removes the character after the cursor, stepping forward over both units of an emoji. With the
 * cursor at the end of its text, the character goes from the closest text after it, found in the
 * next leaf.
 */
function deleteCharacterNew(leaves: Leaf[], cursorPosition: CursorPosition) {
    const leafIndex = leaves.findIndex(leaf => leaf.getNode() === cursorPosition.startContainer);
    const leaf = leaves[leafIndex];
    const text = leaf?.getNode();
    if (!leaf || !(text instanceof Text)) {
        return cursorPosition;
    }

    if (cursorPosition.startOffset < text.data.length) {
        removeCharacterAfter(text, cursorPosition.startOffset);
        // Text is cleared - move cursor to the next node.
        if (!text.data && leaf.hasContent()) {
            const nextNode = leaves[leafIndex + 1]?.getNode();
            if (nextNode) {
                return getCursorPositionFrom(nextNode, 0, nextNode, 0);
            }
        }

        return getCursorPositionFrom(text, cursorPosition.startOffset, text, cursorPosition.startOffset);
    }

    const nextText = getNextText(leaf, leaves[leafIndex + 1]);
    if (!nextText) {
        return cursorPosition;
    }

    removeCharacterAfter(nextText, 0);
    if (!text.data) {
        return getCursorPositionFrom(nextText, 0, nextText, 0);
    }
    return getCursorPositionFrom(text, text.data.length, text, text.data.length);
}

/**
 * Removes the br at the caret, or the br on `direction`'s side of it, keeping the caret's own
 * br when one still holds it.
 */
function selfCloseNew(leaves: Leaf[], cursorPosition: CursorPosition, direction: Direction) {
    const leafIndex = leaves.findIndex(leaf => leaf.getNode() === cursorPosition.startContainer);
    const leaf = leaves[leafIndex];
    const node = leaf?.getNode();
    if (!leaf || !node) {
        return cursorPosition;
    }

    // Backspace acts at the start of its node, Delete at its end.
    if (direction === Direction.Previous && cursorPosition.startOffset > 0) {
        return cursorPosition;
    }
    if (direction === Direction.Next &&
        node instanceof Text && cursorPosition.startOffset < node.data.length) {
        return cursorPosition;
    }

    let step = -1;
    if (direction === Direction.Next) {
        step = 1;
    }

    const neighbourIndex = leafIndex + step;
    const neighbourLeaf = leaves[neighbourIndex];
    const neighbourNode = neighbourLeaf?.getNode();

    // A br stands on the edit side: remove it, the caret keeps its own node.
    if (neighbourLeaf?.getFirstLine() === leaf.getFirstLine() &&
        isSchemaContain(neighbourNode, [Display.SelfClose])) {
        leaves.splice(neighbourIndex, 1);
        return cursorPosition;
    }

    // The caret is not on a br, so there is no current br to remove.
    if (!isSchemaContain(node, [Display.SelfClose])) {
        return cursorPosition;
    }

    // The caret br ends its line on the edit side: remove it and step that way, or back the other way
    leaves.splice(leafIndex, 1);
    const nextNode = leaves[leafIndex]?.getNode();
    const previousNode = leaves[leafIndex - 1]?.getNode();

    let target: Node | undefined;
    if (direction === Direction.Next) {
        target = nextNode;
        if (!target) {
            target = previousNode;
        }
    } else {
        target = previousNode;
        if (!target) {
            target = nextNode;
        }
    }

    if (!target) {
        return cursorPosition;
    }

    let offset = 0;
    if (target === previousNode && target instanceof Text) {
        offset = target.data.length;
    }

    return getCursorPositionFrom(target, offset, target, offset);
}

/** Deletes the character before `offset` and returns the offset it now stands at. */
function removeCharacterBefore(text: Text, offset: number) {
    const length = charLengthBefore(text.data, offset);
    text.deleteData(offset - length, length);

    return offset - length;
}

/** Deletes the character at `offset`. */
function removeCharacterAfter(text: Text, offset: number) {
    text.deleteData(offset, charLengthAfter(text.data, offset));
}

/**
 * The text holding the character before `leaf`: the previous leaf's text, when it stands on the
 * same line. A br, an image or a text of another line has no character to take.
 */
function getPreviousText(leaf: Leaf, previousLeaf: Leaf | undefined) {
    if (!previousLeaf || previousLeaf.getFirstLine() !== leaf.getFirstLine()) {
        return;
    }

    const text = previousLeaf.getNode();
    return text instanceof Text && text.data ? text : undefined;
}

/**
 * The text holding the character after `leaf`: the next leaf's text, when it stands on the same
 * line. A br, an image or a text of another line has no character to take.
 */
function getNextText(leaf: Leaf, nextLeaf: Leaf | undefined) {
    if (!nextLeaf || nextLeaf.getFirstLine() !== leaf.getFirstLine()) {
        return;
    }

    const text = nextLeaf.getNode();
    return text instanceof Text && text.data ? text : undefined;
}

function replaceWithBr(leaf: Leaf, replaceable: Node, isReplace: boolean) {
    const firstLine = leaf.getFirstLine();
    if (!firstLine) {
        leaf.setParents([document.createElement(replaceable.nodeName), document.createElement("br")]);
        return leaf;
    }

    if (!isReplace || !firstLine.contains(replaceable)) {
        return leaf;
    }

    const parents = leaf.getParents();
    const upper = parents.slice(0, parents.indexOf(firstLine));
    leaf.setParents([...upper, firstLine, document.createElement("br")]);

    return leaf;
}

// /** Rebuilds `toNormalize` after Backspace through the Backspace mapper passes. */
// export function normalizeBackspaceNew(contentEditable: HTMLElement,
//                                       toNormalize: DocumentFragment,
//                                       cursorPosition: CursorPosition,
//                                       isWholeBlockSelected?: boolean): CollapsedLeaves {
//     const context: BackspaceContext = {
//         contentEditable,
//         cursorPosition,
//         isWholeBlockSelected,
//         br: document.createElement("br"),
//         cursor: cursorPosition
//     };
//     const leaves = getTextNodes(toNormalize)
//         .map(textNode => toLeafWithParents(contentEditable, textNode));
//
//     // A whole-block selection can leave the fragment without any leaf, but the mapper still needs one to turn into br.
//     if (!leaves.some(leaf => leaf.getParents().at(-1) === cursorPosition.startContainer)) {
//         leaves.push(toLeafWithParents(contentEditable, cursorPosition.startContainer));
//     }
//
//     return collapseLeavesNew(
//         leaves
//             .map(leaf => backspaceFindLeafNew(leaf, context))
//             .map(leaf => backspaceSelectionNew(leaf, context))
//             .map(leaf => backspaceSelfCloseNew(leaf, context))
//             .map(leaf => backspaceCharacterNew(leaf, context))
//             .map(leaf => divideFirstLevels(leaf))
//             .map(leaf => sortLeafParents(leaf))
//             .map(leaf => removeSelfCloseInlines(leaf))
//             .map(leaf => removeConsecutiveDuplicates(leaf)),
//         context.cursor
//     );
// }

/** Collects the text nodes and the empty elements, such as an empty cell, which have no text node to stand for them. */
export function getTextNodes(element: Node, textNodes: Node[] = []) {
    if (element instanceof Text && (element.data || element === Carrier.getInstance().getCarrier())) {
        textNodes.push(element);
    }

    if (isSchemaContain(element, [Display.SelfClose])) {
        textNodes.push(element);
    }

    // A cell holding a br or an image already has a leaf inside, so only a truly empty cell stands for itself
    if (isSchemaContain(element, [Display.Cell]) && !element.textContent && !hasSelfCloseDescendant(element)) {
        textNodes.push(element);
    }

    for (const child of element.childNodes) {
        getTextNodes(child, textNodes);
    }

    return textNodes;
}

export function maybeInsertCarrier(contentEditable: HTMLElement, tags: string[], cursorPosition: CursorPosition) {
    const carrier = Carrier.getInstance();
    const firstTag = tags.at(0);
    if (firstTag && tags.length === 1 && carrier.isInsertAllowed(cursorPosition)) {
        carrier.insertCarrier(cursorPosition, firstTag);
        const carrierText = carrier.getCarrier();
        if (carrierText instanceof Text) {
            const range = new Range();
            range.selectNodeContents(getBlockElement(contentEditable, carrierText));
            const normalized = normalizeCarrierNew(contentEditable, range.extractContents(), carrierText, tags, cursorPosition);
            range.insertNode(normalized.node);
        }
        return true;
    }

    return false;
}

export function toLeafWithParents(findTill: Node, leafNode: Node, leaf: Leaf = new Leaf()) {
    if (findTill === leafNode) {
        return leaf;
    }

    let parent = leafNode.parentElement;

    leaf.unshiftParent(leafNode);
    while (parent && parent !== findTill) {
        leaf.unshiftParent(parent);
        parent = parent.parentElement;
    }

    return leaf;
}

export function filterLeafParentsNew(tagsToRemove: string[], leaf: Leaf) {
    const clearedParents = leaf.getParents().filter(parent => !tagsToRemove.includes(parent.nodeName));
    leaf.setParents(clearedParents);

    return leaf;
}

/**
 * Replaces the leaf's closest selected block with `tagsToReplace` elements. A leaf outside the selected blocks is
 * left as is.
 */
export function replaceLeafParentsNew(blocks: Node[],
                                      tagsToReplace: string[],
                                      replacements: Map<Node, HTMLElement[]>,
                                      leaf: Leaf) {
    const parents = leaf.getParents();
    // Parents go from the most distant one to the leaf itself, so the last selected one is the closest
    const blockIndex = parents.findLastIndex(parent => blocks.includes(parent));
    const block = parents[blockIndex];
    if (!block) {
        return leaf;
    }

    const {start, end} = getReplacedRange(parents, blockIndex, tagsToReplace);
    // Keyed by the block, so every list item or line becomes a block of its own
    const replacement = getReplacement(replacements, block, tagsToReplace);
    leaf.setParents([...parents.slice(0, start), ...replacement, ...parents.slice(end)]);

    return leaf;
}

/**
 * Returns the parents the replacement takes the place of: the closest wrapper of the item for a lone wrapper, the
 * item with its wrapper for anything else, or the line itself.
 */
function getReplacedRange(parents: Node[], blockIndex: number, tagsToReplace: string[]) {
    const hasWrapper = isSchemaContain(parents[blockIndex - 1], [Display.ListWrapper]);
    if (!hasWrapper) {
        return {start: blockIndex, end: blockIndex + 1};
    }

    const isWrapperOnly = tagsToReplace.length === 1 && isSchemaContainNodeName(tagsToReplace[0], [Display.ListWrapper]);
    if (isWrapperOnly) {
        return {start: blockIndex - 1, end: blockIndex};
    }

    return {start: blockIndex - 1, end: blockIndex + 1};
}

/**
 * Keeps the parents from the leaf's closest first level on when a line stands among several first levels. A line
 * can't hold or be held by another first level, while lists nested in list items stay as they are.
 */
export function divideFirstLevels(leaf: Leaf) {
    const parents = leaf.getParents();
    const firstLevels = parents.filter(parent => isSchemaContain(parent, [Display.FirstLevel]));
    const hasLine = firstLevels.some(parent => isSchemaContain(parent, [Display.Line]));
    const closest = firstLevels.at(-1);
    if (!hasLine || firstLevels.length < 2 || !closest) {
        return leaf;
    }

    leaf.setParents(parents.slice(parents.indexOf(closest)));

    return leaf;
}

/** Returns the elements standing for the source element, creating them when it's replaced for the first time. */
function getReplacement(replacements: Map<Node, HTMLElement[]>, source: Node, tagsToReplace: string[]) {
    let replacement = replacements.get(source);
    if (!replacement) {
        replacement = tagsToReplace.map(tag => document.createElement(tag));
        replacements.set(source, replacement);
    }

    return replacement;
}

/** Drops the inline tags around a self-closing leaf such as an image or a br, since it holds nothing inline to tag. */
export function removeSelfCloseInlines(leaf: Leaf) {
    const parents = leaf.getParents();

    // The last parent is the leaf itself
    const leafNode = leaf.getNode();
    const isSelfClose = isSchemaContain(leafNode, [Display.SelfClose]);
    if (!isSelfClose) {
        return leaf;
    }

    const parentsWithoutInlines = parents.filter(parent =>
        !isSchemaContain(parent, [Display.Collapse, Display.Link]) ||
        isSchemaContain(parent, [Display.ListWrapper]));
    leaf.setParents(parentsWithoutInlines);

    return leaf;
}

interface EndpointState {
    readonly startLeaf: Node;
    readonly endLeaf: Node;
    start?: LeafPosition;
    end?: LeafPosition;
}

/**
 * Rebuilds the leaves into the markup they were written in and maps the cursor endpoints through the
 * rebuild. A leaf keeps its identity unless it is merged into the text before it, where its position
 * becomes that text plus the length it had before the merge.
 */
export function collapseLeavesNew(leaves: Leaf[],
                                  cursorPosition: CursorPosition,
                                  container: Node = document.createDocumentFragment()): CollapsedLeaves {
    const state: EndpointState = {
        startLeaf: cursorPosition.startContainer,
        endLeaf: cursorPosition.endContainer
    };
    const node = collapseLeafGroups(leaves, container, state);

    return {
        node,
        start: applyCursorOffset(state.start, cursorPosition.startContainer, cursorPosition.startOffset),
        end: applyCursorOffset(state.end, cursorPosition.endContainer, cursorPosition.endOffset)
    };
}

/** Adds the cursor's own offset when its endpoint is text; a self-close leaf or cell stands at offset zero. */
function applyCursorOffset(position: LeafPosition | undefined, container: Node, offset: number) {
    if (!position || container.nodeType !== Node.TEXT_NODE) {
        return position;
    }

    return {node: position.node, offset: position.offset + offset};
}

function collapseLeafGroups(leaves: Leaf[], container: Node, state: EndpointState): Node {
    const parent = getSameFirstParent(leaves);

    for (const leafGroup of parent) {
        let firstParentElement = shiftFirstParent(leafGroup.leaves);
        firstParentElement = clearNode(firstParentElement);

        if (!firstParentElement) {
            return container;
        }
        insertToContainer(container, collapseLeafGroups(leafGroup.leaves, firstParentElement, state), state);
    }

    return container;
}

function recordEndpoint(state: EndpointState, leaf: Node, node: Node, offset: number) {
    if (leaf === state.startLeaf && !state.start) {
        state.start = {node, offset};
    }
    if (leaf === state.endLeaf && !state.end) {
        state.end = {node, offset};
    }
}

/**
 * Hands back the node the leaves are collapsed into, emptied: a clone takes the node's place, so
 * the node itself is left as it stands.
 */
function clearNode(node: Node | undefined) {
    if (!node) {
        return;
    }

    if (node instanceof Text) {
        return node;
    }

    if (node instanceof HTMLElement) {
        const cleared = node.cloneNode(false) as HTMLElement;
        node.replaceWith(cleared);
        cleared.append(...node.childNodes);
        removeAttributesNew(node);
    }

    return node;
}

/** Drops every attribute but a link's href and the editor's own classes (the image block mark and sizes); any other class goes. */
function removeAttributesNew(element: HTMLElement) {
    const kept = AvailableClasses.getInstance().getClasses().filter((name) => element.classList.contains(name));
    for (const name of element.getAttributeNames()) {
        if (name === "href" || name === "src") {
            continue;
        }
        element.removeAttribute(name);
    }

    if (kept.length) {
        element.className = kept.join(" ");
    }
}

/** Returns a cursor position spanning the inserted nodes together with their neighbouring siblings, taken whole. */
export function getInvolvedCursorPosition(first: Node | undefined, last: Node | undefined) {
    if (!first || !last) {
        return;
    }

    const range = new Range();
    range.setStartBefore(getSiblingWithContent(first, node => node.previousSibling));
    range.setEndAfter(getSiblingWithContent(last, node => node.nextSibling));

    return getCursorPositionFrom(range.startContainer, range.startOffset, range.endContainer, range.endOffset);
}

/**
 * Returns the closest sibling holding content, passing over the empty text nodes and emptied tags an extraction leaves
 * where it cut. Without one, returns the farthest empty sibling or the node itself, so the rebuild still drops them.
 */
function getSiblingWithContent(node: Node, next: (node: Node) => Node | null) {
    let farthest = node;
    let sibling = next(node);

    while (sibling && !sibling.textContent) {
        farthest = sibling;
        sibling = next(sibling);
    }

    return sibling ?? farthest;
}

/**
 * Appends the collapsed content to the container it belongs in, joining it with the leaf before
 * it when both are text.
 */
function insertToContainer(container: Node, insert: Node, state: EndpointState) {
    const previousText = container.lastChild;

    if (previousText instanceof Text && insert instanceof Text) {
        recordEndpoint(state, insert, previousText, previousText.data.length);
        previousText.appendData(insert.data);
        return;
    }

    recordEndpoint(state, insert, insert, 0);
    container.appendChild(insert);
}

export function wrapInTagNew(documentFragment: DocumentFragment, tag: string, attributes?: Attributes) {
    const wrapper = document.createElement(tag);
    applyAttributes(wrapper, attributes);
    wrapper.appendChild(documentFragment);
    const documentFragmentWrappedInTag = document.createDocumentFragment();
    documentFragmentWrappedInTag.appendChild(wrapper);
    return documentFragmentWrappedInTag;
}

export function getLeafNodes(element: Node, leafNodes: Node[] = []) {
    if ((element.nodeType === Node.TEXT_NODE && element.textContent) ||
        element === Carrier.getInstance().getCarrier() ||
        isSchemaContain(element, [Display.SelfClose]) ||
        isEmptyCell(element)) {
        leafNodes.push(element);
        return leafNodes;
    }

    for (const child of element.childNodes) {
        getLeafNodes(child, leafNodes);
    }

    return leafNodes;
}

/**
 * An empty cell holds no br to stand in for content, so it's treated as its own leaf -
 * otherwise the collapse would have nothing to rebuild it from and drop it from the table.
 */
function isEmptyCell(element: Node) {
    return isSchemaContain(element, [Display.Cell]) && !element.textContent;
}

export function setLeafParents(findTill: Node, leafNode: Node, leaf: Leaf = new Leaf()) {
    const parents: HTMLElement[] = [];
    let parent = leafNode.parentElement;

    while (parent && parent !== findTill) {
        parents.unshift(parent);
        parent = parent.parentElement;
    }

    for (const add of parents) {
        leaf.addParent(add);
    }
    leaf.addParent(leafNode);

    return leaf;
}

export function sortLeafParents(toSort: Leaf) {
    const sortedParents = toSort
        .getParents()
        .map(element => ({
            element: element,
            priority: tagHierarchy.get(element.nodeName) ?? -1
        } as TagHierarchy))
        .sort((first, second) => {
            if (isSchemaContain(first.element, [Display.ListWrapper, Display.List]) && isSchemaContain(second.element, [Display.ListWrapper, Display.List])) {
                return 0;
            }
            return second.priority - first.priority
        })
        .map(item => item.element);
    toSort.setParents(sortedParents);

    return toSort;
}

export function collapseLeaves(leaves: Leaf[],
                               container: DocumentFragment = nodeToFragment(document.createElement("div"))): DocumentFragment {
    const parent = getSameFirstParent(leaves);

    for (const leafGroup of parent) {
        let firstParentElement = shiftFirstParent(leafGroup.leaves);
        firstParentElement = clearElementHTML(firstParentElement);

        if (!firstParentElement) {
            return container;
        }
        insertAfterLastChild(container, collapseLeaves(leafGroup.leaves, nodeToFragment(firstParentElement)));
    }

    return container;
}

export function getSameFirstParent(leaves: Leaf[]): LeafGroup[] {
    const sameConsecutive: LeafGroup[] = [];
    let leafGroup = new LeafGroup();

    if (leaves.length === 1) {
        leafGroup.leaves = leaves;
        return [leafGroup];
    }

    for (let i = 0; i < leaves.length; i++) {
        const leaf = leaves[i];
        const nextLeaf = leaves[i + 1];

        if (leaf) {
            leafGroup.leaves.push(leaf);
        }

        if (!willElementsMerge(leaf?.getParents()[0], nextLeaf?.getParents()[0])) {
            sameConsecutive.push(leafGroup);
            leafGroup = new LeafGroup();
        }
    }

    return sameConsecutive;
}

function willElementsMerge(element: Node | undefined, compareTo: Node | undefined) {
    if (!element && !compareTo) {
        return true;
    }

    if (element === compareTo) {
        return true;
    }

    if (element?.nodeName === compareTo?.nodeName && isSchemaContain(element, [Display.Collapse])) {
        return true;
    }

    // Links with the same href are one link, the ones pointing elsewhere stay apart
    if (element && compareTo && isSchemaContain(element, [Display.Link]) &&
        element.cloneNode(false).isEqualNode(compareTo.cloneNode(false))) {
        return true;
    }


    return false;
}

export function filterLeafParents(element: Node, tagsToRemove: string[], leaf: Leaf) {
    const leafParents = leaf.getParents();

    if (leafParents.includes(element)) {
        leaf.setParents(leaf.getParents().filter(parent => !tagsToRemove.includes(parent.nodeName)));
    }

    return leaf;
}

export function replaceLeafParents(element: Node, replaceToElement: HTMLElement[], replaceFrom: string[], leaf: Leaf, isClosest = false) {
    if (leaf.getParents() && leaf.getParents().includes(element)) {
        const parents = leaf.getParents()
            .flatMap(parent => {
                if (isClosest && !Array.from(parent.childNodes).some(child => child === element)) {
                    return parent;
                }

                if (replaceFrom.includes(parent.nodeName)) {
                    return replaceToElement;
                }

                return parent;
            });
        leaf.setParents(parents);
    }

    return leaf;
}

export function extractFirstLevel(leaf: Leaf): Leaf {
    const parents = leaf.getParents();
    const innermost = parents
        .map((parent, index) => isBlockFirstLevel(parent) ? index : -1)
        .reduce((last, index) => index > last ? index : last, -1);

    if (innermost < 0) {
        return leaf;
    }

    const result = parents.filter((parent, index) =>
        index >= innermost || !isContainer(parent));
    leaf.setParents(result);

    return leaf;
}

function isBlockFirstLevel(node: Node) {
    return isSchemaContain(node, [Display.FirstLevel]) &&
        !isSchemaContain(node, [Display.ListWrapper]);
}

function isContainer(node: Node) {
    return isSchemaContain(node, [Display.FirstLevel, Display.List]);
}

export function removeConsecutiveDuplicates(leaf: Leaf): Leaf {
    const parents = leaf.getParents();

    if (parents.length === 0) {
        return leaf;
    }

    const result: Node[] = [];

    for (let i = 0; i <= parents.length; i++) {
        const parent = parents[i];
        const nextParent = parents[i + 1];

        if (!parent) {
            continue;
        }

        if (i === 0 && !hasDuplicateList(parent)) {
            result.push(parent);
        }
        if (!nextParent) {
            continue;
        }

        if (hasDuplicateList(nextParent)) {
            continue;
        }
        if (isSchemaContain(nextParent, [Display.ListWrapper])) {
            result.push(nextParent);
            continue;
        }
        if (parent.nodeName !== nextParent.nodeName) {
            result.push(nextParent);
        }
    }

    leaf.setParents(result);

    return leaf;
}

/**
 * Re-anchors a cursor endpoint resting on an element (rather than a leaf) onto the leaf its
 * offset points at - typically the br of an empty block, the very node the browser anchors
 * on once that block is typed into.
 *
 * @remarks
 * Only leaves keep their identity through a collapse (every parent is cloned), so an
 * element-anchored cursor wouldn't survive one, and no character offset can name a br
 * directly since it holds no text. An element with no leaves at all is left untouched.
 */
export function anchorCursorOnLeaf(cursor: CursorPosition): CursorPosition {
    const start = anchorContainerOnLeaf(cursor.startContainer, cursor.startOffset);
    const end = anchorContainerOnLeaf(cursor.endContainer, cursor.endOffset);

    if (start.container === cursor.startContainer && end.container === cursor.endContainer) {
        return cursor;
    }

    return getCursorPositionFrom(start.container, start.offset, end.container, end.offset);
}

function anchorContainerOnLeaf(container: Node, offset: number) {
    if (container.nodeType !== Node.ELEMENT_NODE) {
        return {container: container, offset: offset};
    }

    const leafNodes = getLeafNodes(container);
    const child = container.childNodes[offset];
    // An offset standing before a list nested in an item is the end of the item's own line,
    // not the start of the nested item's: the cursor belongs at the end of the leaf before it.
    if (child && isSchemaContain(child, [Display.ListWrapper])) {
        const lineEnd = leafNodes.filter(leaf => leaf.compareDocumentPosition(child) & Node.DOCUMENT_POSITION_FOLLOWING).pop();
        if (lineEnd) {
            return {container: lineEnd, offset: lineEnd.textContent?.length ?? 0};
        }
    }

    const following = child && leafNodes.find(leaf => leaf === child || child.contains(leaf));
    if (following) {
        return {container: following, offset: 0};
    }

    // The offset points past the last child, so the cursor belongs at the end of the last leaf.
    const preceding = leafNodes[leafNodes.length - 1];
    if (!preceding) {
        return {container: container, offset: offset};
    }

    return {container: preceding, offset: preceding.textContent?.length ?? 0};
}

export function maybeAppendCarrier(documentFragment: DocumentFragment) {
    if (!documentFragment.textContent && Carrier.getInstance().isCursorCollapsed()) {
        const carrier = document.createTextNode("");
        Carrier.getInstance().setCarrier(carrier);
        documentFragment.appendChild(carrier);
    }
}

function hasDuplicateList(node: Node | undefined) {
    if (!node) {
        return false;
    }

    if (isSchemaContain(node, [Display.List])) {
        if (isSchemaContain(node.firstChild, [Display.ListWrapper])) {
            return true;
        }
    }

    if (isSchemaContain(node, [Display.ListWrapper])) {
        const li = (node as HTMLElement).querySelectorAll("li")[0];
        if (li && isSchemaContain(li.firstChild, [Display.ListWrapper])) {
            return true;
        }
    }

    return false;
}

export function nodeToFragment(node: Node) {
    const fragment = new DocumentFragment();
    fragment.appendChild(node);
    return fragment;
}

function insertAfterLastChild(container: DocumentFragment, insertElement: DocumentFragment) {
    const containerChild = container.lastChild;
    const insertNode = insertElement.firstChild;

    if (!containerChild || !insertNode) {
        return;
    }

    const previousText = asText(containerChild.lastChild);
    const insertText = asText(insertNode);

    // Two text leaves combine into one node - the whole of what the insert had to give.
    if (previousText && insertText) {
        mergeText(previousText, insertText);
        return;
    }

    if (insertElement.textContent || hasSelfCloseDescendant(insertElement) || holdsCarrier(insertElement) ||
        holdsCell(insertElement)) {
        containerChild.appendChild(insertElement);
    }
}

/** Whether an empty cell is kept in the fragment, so its table isn't thrown away for holding no text. */
function holdsCell(fragment: DocumentFragment) {
    return !!fragment.querySelector("th, td");
}

function asText(node: Node | null): Text | null {
    return node && node.nodeType === Node.TEXT_NODE ? node as Text : null;
}

function holdsCarrier(insertElement: DocumentFragment) {
    return Carrier.getInstance().isCarrierExist() && insertElement.contains(Carrier.getInstance().getCarrier());
}

/**
 * Merges two adjacent text leaves. When both carry text, a fresh node replaces the original
 * rather than appending in place - appending while detached is a change the history
 * MutationObserver can't see, which would lose the leaf's pre-merge text on undo. When one
 * side is empty the append only touches an empty node and is safe to do in place, which
 * matters for the carrier: it's such a node, and the one leaf a cursor is restored onto by name.
 */
function mergeText(previousText: Text, insertText: Text) {
    if (previousText.length > 0 && insertText.length > 0) {
        previousText.replaceWith(document.createTextNode(previousText.data + insertText.data));
        return;
    }

    previousText.appendData(insertText.data);
}

/**
 * Shifts the leaves' first parent off. A parent an earlier group already holds is handed out as an empty clone,
 * so the node itself stays with the first group.
 */
function shiftFirstParent(leaves: Leaf[]) {
    return leaves.map(leaf => leaf.getParents().shift())[0];
}

function clearElementHTML(node: Node | undefined) {
    if (!node) {
        return;
    }

    // An empty cell is a leaf and keeps its identity through the rebuild, so a cursor sitting
    // on it stays connected; a non-empty cell is only ever a parent here and is cloned below.
    if (node.nodeType === Node.TEXT_NODE || isSchemaContain(node, [Display.SelfClose]) || isEmptyCell(node)) {
        return node;
    }

    const cloned = node.cloneNode(false) as HTMLElement;
    removeAttributes(cloned);

    return cloned;
}

/** Drops every attribute but a link's href and the editor's own classes (the image block mark and sizes); any other class goes. */
function removeAttributes(element: HTMLElement) {
    const kept = [imageBlockClass, ...imageSizeClasses].filter((name) => element.classList.contains(name));
    for (const name of element.getAttributeNames()) {
        if (name === "href" || name === "src") {
            continue;
        }
        element.removeAttribute(name);
    }

    if (kept.length) {
        element.className = kept.join(" ");
    }
}

