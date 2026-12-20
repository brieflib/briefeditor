import {
    collapseLeaves,
    extractFirstLevel,
    filterLeafParents,
    getInvolvedCursorPosition,
    getLeafNodes,
    getNormalizedCursorPosition,
    maybeInsertCarrier,
    maybeMergeListItem,
    normalizeBreakNew,
    normalizeCharacterEditNew,
    normalizeMergeNew,
    normalizeNew,
    normalizeRemoveNew,
    normalizeReplaceBlockNew,
    normalizeSelfCloseNew,
    removeConsecutiveDuplicates,
    replaceLeafParents,
    setLeafParents,
    sortLeafParents,
    wrapInTagNew
} from "@/core/normalize/util/normalize-util";
import {
    addPlaceholder,
    ensureEditorContent,
    getElement,
    getRootElement,
    isOnlySelfClose
} from "@/core/shared/element-util";
import {
    anchorEmptyItemCursor,
    getCursorAnchor,
    isCursorOnWholeLines,
    resolveCursorAnchor
} from "@/core/cursor/util/cursor-util";
import {
    CursorPosition,
    deleteContents,
    extractContents,
    getCursorPosition,
    getCursorPositionFrom,
    getSelectedTexts,
    insertNode,
    isCollapsed,
    isCursorPositionEqual,
    whenCursorSpansElements,
    wrapCursorPosition,
    wrapWithNeighbours
} from "@/core/shared/type/cursor-position";
import {Direction} from "@/core/shared/type/direction";
import {getFirstSelectedRoot, getSelectedBlock, getSelectedBlocks, getSelectedRoot} from "@/core/selection/selection";
import {getNextListWrapper, getPreviousListWrapper} from "@/core/list/util/list-util";
import {Attributes} from "@/core/command/type/command";
import {Carrier} from "@/core/carrier/carrier";
import {isAtLineEnd, isAtLineStart, isCursorIntersectBlocks} from "@/core/cursor/cursor";
import {Display, isSchemaContain} from "@/core/normalize/type/schema";
import {maybeNormalizeAdjacentList, mergeItems} from "@/core/list/list";

export class Normalizer {
    private readonly contentEditable: HTMLElement;

    constructor(contentEditable: HTMLElement) {
        this.contentEditable = contentEditable;
    }

    public normalize(cursorPosition = getCursorPosition()): CursorPosition | undefined {
        const blocks = getSelectedBlocks(this.contentEditable, cursorPosition);
        const wrappedCursorPosition = wrapWithNeighbours(blocks.at(0), blocks.at(-1));

        if (!wrappedCursorPosition) {
            return cursorPosition;
        }

        const fragment = extractContents(wrappedCursorPosition);
        const normalized = normalizeNew(this.contentEditable, fragment, cursorPosition);
        insertNode(wrappedCursorPosition, normalized.node);

        return getNormalizedCursorPosition(normalized);
    }

    public appendTag(tag: string, attributes?: Attributes, cursorPosition = getCursorPosition()): CursorPosition | undefined {
        const carrier = Carrier.getInstance();
        if (carrier.isInsertAllowed(cursorPosition)) {
            carrier.insertCarrier(cursorPosition, tag);
            return getCursorPosition();
        }

        const blocks = getSelectedBlocks(this.contentEditable, cursorPosition);
        for (const textCursorPosition of getSelectedTexts(this.contentEditable, cursorPosition)) {
            const fragment = extractContents(textCursorPosition);
            const wrapped = wrapInTagNew(fragment, tag, attributes);
            insertNode(textCursorPosition, wrapped);
        }

        const wrappedCursorPosition = wrapCursorPosition(blocks.at(0), blocks.at(-1));
        if (!wrappedCursorPosition) {
            return cursorPosition;
        }

        const fragment = extractContents(wrappedCursorPosition);
        const normalized = normalizeNew(this.contentEditable, fragment, cursorPosition);
        insertNode(wrappedCursorPosition, normalized.node);

        return getNormalizedCursorPosition(normalized);
    }

    public removeTags(tags: string[], cursorPosition = getCursorPosition()): CursorPosition | undefined {
        const isCarrierInserted = maybeInsertCarrier(this.contentEditable, tags, cursorPosition);
        if (isCarrierInserted) {
            return getCursorPosition();
        }

        const blocks = getSelectedBlocks(this.contentEditable, cursorPosition);
        // Each selected piece of text becomes its own node, so only its tags are removed
        const selectedTexts: Node[] = [];
        for (const text of getSelectedTexts(this.contentEditable, cursorPosition)) {
            const fragment = extractContents(text);
            selectedTexts.push(...fragment.childNodes);
            insertNode(text, fragment);
        }

        const wrappedCursorPosition = wrapCursorPosition(blocks.at(0), blocks.at(-1));
        if (!wrappedCursorPosition) {
            return cursorPosition;
        }

        const fragment = extractContents(wrappedCursorPosition);
        const normalized = normalizeRemoveNew(this.contentEditable, fragment, selectedTexts, tags, cursorPosition);
        insertNode(wrappedCursorPosition, normalized.node);

        return getNormalizedCursorPosition(normalized);
    }

    /**
     * Replaces every selected list item or line with `targetTags`: a lone wrapper changes only the item's wrapper,
     * anything else replaces the item with its wrapper, or the line.
     */
    public replaceBlockTags(targetTags: string[], cursorPosition = getCursorPosition()): CursorPosition | undefined {
        // Read before the extraction, which moves the blocks into the fragment as they are
        const blocks = getSelectedBlock(this.contentEditable, cursorPosition);
        const roots = getSelectedBlocks(this.contentEditable, cursorPosition);
        const involved = getInvolvedCursorPosition(roots.at(0), roots.at(-1));
        if (!involved) {
            return cursorPosition;
        }

        const fragment = extractContents(involved);
        const normalized = normalizeReplaceBlockNew(this.contentEditable, fragment, blocks, targetTags, cursorPosition);
        involved.range.insertNode(normalized.node);

        return getNormalizedCursorPosition(normalized);
    }

    /**
     * Merges the block pair on `direction`'s side of the cursor into one, rebuilding every root
     * between them.
     */
    public mergeBlocks(cursorPosition = getCursorPosition(),
                       direction = Direction.Previous): CursorPosition | undefined {
        // First and last nodes are lists. Delegate to List module's merge.
        const listCursor = maybeMergeListItem(this.contentEditable, cursorPosition, direction);
        if (listCursor) {
            return maybeNormalizeAdjacentList(this.contentEditable, this.normalizeSelfClose(cursorPosition, direction) ?? cursorPosition);
        }

        const blocks = getSelectedBlocks(this.contentEditable, cursorPosition);
        const wrappedCursorPosition = wrapWithNeighbours(blocks.at(0), blocks.at(-1));
        if (!wrappedCursorPosition) {
            return cursorPosition;
        }

        const fragment = extractContents(wrappedCursorPosition);
        const normalized = normalizeMergeNew(this.contentEditable, fragment, cursorPosition, direction);
        insertNode(wrappedCursorPosition, normalized.node);

        const mergedCursorPosition = getNormalizedCursorPosition(normalized);
        if (!mergedCursorPosition) {
            return mergedCursorPosition;
        }

        return maybeNormalizeAdjacentList(this.contentEditable, mergedCursorPosition);
    }

    /** Removes the boundary self-close leaf in a rebuilt fragment and returns the mapped cursor. */
    public normalizeSelfClose(cursorPosition = getCursorPosition(),
                              direction = Direction.Previous): CursorPosition | undefined {
        const current = getRootElement(this.contentEditable, cursorPosition.endContainer);
        const involved = wrapWithNeighbours(current, current);
        if (!involved) {
            return cursorPosition;
        }

        const fragment = extractContents(involved);
        const normalized = normalizeSelfCloseNew(this.contentEditable, fragment, cursorPosition, direction);
        insertNode(involved, normalized.node);

        return getNormalizedCursorPosition(normalized);
    }

    /** Divides `block` at `breakText`, moving the leaves after it into a new block of the same tag. */
    public insertBreak(block: HTMLElement, breakText: Text, cursorPosition = getCursorPosition()): CursorPosition | undefined {
        const root = getRootElement(this.contentEditable, block);
        const wrappedCursorPosition = wrapCursorPosition(root, root);
        if (!wrappedCursorPosition) {
            return cursorPosition;
        }

        const fragment = extractContents(wrappedCursorPosition);
        const normalized = normalizeBreakNew(this.contentEditable, fragment, block, breakText, cursorPosition);
        insertNode(wrappedCursorPosition, normalized.node);

        return getNormalizedCursorPosition(normalized);
    }

    public backspaceEnsureEditorContent(cursorPosition = getCursorPosition()) {
        return ensureEditorContent(this.contentEditable, this.erase(cursorPosition, Direction.Previous));
    }

    public deleteEnsureEditorContent(cursorPosition = getCursorPosition()) {
        return ensureEditorContent(this.contentEditable, this.erase(cursorPosition, Direction.Next));
    }

    /**
     * Deletes the character on `direction`'s side of the cursor, merging the block into its neighbour at a block
     * boundary. A selection spanning whole blocks is replaced by one empty block holding a br.
     */
    private erase(cursorPosition: CursorPosition, direction: Direction): CursorPosition | undefined {
        cursorPosition = whenCursorSpansElements(this.contentEditable, cursorPosition);
        cursorPosition = anchorEmptyItemCursor(cursorPosition);

        if (!isCollapsed(cursorPosition)) {
            return this.removeSelection(cursorPosition);
        }

        const container = cursorPosition.startContainer;
        const isAtBoundary = isCollapsed(cursorPosition) && (direction === Direction.Previous
            ? isAtLineStart(this.contentEditable, container, cursorPosition.startOffset)
            : isAtLineEnd(this.contentEditable, container, cursorPosition.startOffset));

        const current = getRootElement(this.contentEditable, cursorPosition.endContainer);
        const involved = wrapWithNeighbours(current, current);
        if (!involved) {
            return cursorPosition;
        }

        if (isAtBoundary) {
            return this.mergeBlocks(cursorPosition, direction);
        }

        const fragment = extractContents(involved);
        const normalized = normalizeCharacterEditNew(this.contentEditable, fragment, cursorPosition, direction);
        insertNode(involved, normalized.node);

        const normalizedCursorPosition = getNormalizedCursorPosition(normalized);
        if (!normalizedCursorPosition) {
            return;
        }

        // A boundary edit can leave an emptied item above its nested list.
        if (!isAtBoundary) {
            return normalizedCursorPosition;
        }

        return maybeNormalizeAdjacentList(this.contentEditable, normalizedCursorPosition);
    }

    public letter(letter: string, cursorPosition = getCursorPosition()): CursorPosition | undefined {
        // Read before deleting: only a selection crossing blocks joins the blocks afterwards.
        const spansBlocks = isCursorIntersectBlocks(this.contentEditable, cursorPosition);
        // Read before deleting: a list selection is merged from its own first and last lines.
        const firstLine = getElement(this.contentEditable, cursorPosition.startContainer, [Display.FirstLevel, Display.List]);
        const lastLine = getElement(this.contentEditable, cursorPosition.endContainer, [Display.FirstLevel, Display.List]);

        cursorPosition = deleteContents(cursorPosition);

        const text = document.createTextNode(letter);
        insertNode(cursorPosition, text);
        cursorPosition = getCursorPositionFrom(text, letter.length, text, letter.length);

        if (!spansBlocks) {
            return cursorPosition;
        }

        // Merging two list items is the list module's job, the same as erase does.
        if (firstLine && lastLine &&
            isSchemaContain(firstLine, [Display.List]) && isSchemaContain(lastLine, [Display.List])) {
            return mergeItems(this.contentEditable, firstLine, lastLine, cursorPosition);
        }

        return this.mergeBlocks(cursorPosition, Direction.Next);
    }

    /** Removes a selection, keeping the start line empty when whole lines were selected. */
    private removeSelection(cursorPosition: CursorPosition): CursorPosition | undefined {
        const firstBlock = getSelectedBlock(this.contentEditable, cursorPosition)[0];
        const lastRoot = getRootElement(this.contentEditable, cursorPosition.endContainer);
        const isWholeLines = isCursorOnWholeLines(this.contentEditable, cursorPosition);

        deleteContents(cursorPosition);

        // A selection ending inside a list leaves its wrapper behind, holding only a br.
        if (firstBlock && !lastRoot.contains(firstBlock) && lastRoot.isConnected && isOnlySelfClose(lastRoot)) {
            lastRoot.remove();
        }

        // A selection covering the whole line leaves that line empty, so the edit keeps it with its br.
        if (isWholeLines && firstBlock && firstBlock.isConnected) {
            const br = addPlaceholder(firstBlock);
            return this.normalize(getCursorPositionFrom(br, 0, br, 0));
        }

        const mergedCursorPosition = this.mergeBlocks(cursorPosition);
        if (!mergedCursorPosition) {
            return mergedCursorPosition;
        }

        // mergeBlocks keeps the mapped range for its own callers.
        return getCursorPositionFrom(mergedCursorPosition.startContainer, mergedCursorPosition.startOffset,
            mergedCursorPosition.startContainer, mergedCursorPosition.startOffset);
    }
}

export function normalize(contentEditable: HTMLElement, ...cursorPosition: CursorPosition[]) {
    let resultCursorPosition = cursorPosition[0] as CursorPosition;

    for (let i = 0; i < cursorPosition.length; i++) {
        const currentCursorPosition = cursorPosition[i];
        const nextCursorPosition = cursorPosition[i + 1];

        if (!currentCursorPosition) {
            return resultCursorPosition;
        }

        if (!nextCursorPosition) {
            const rootElement = getFirstSelectedRoot(contentEditable, resultCursorPosition);
            return removeAndNormalize(contentEditable, rootElement, [], resultCursorPosition);
        }

        if (isCursorPositionEqual(currentCursorPosition, nextCursorPosition)) {
            const rootElement = getFirstSelectedRoot(contentEditable, nextCursorPosition);
            resultCursorPosition = removeAndNormalize(contentEditable, rootElement, [], nextCursorPosition);
        }

        if (!isCursorPositionEqual(currentCursorPosition, nextCursorPosition)) {
            let rootElement = getFirstSelectedRoot(contentEditable, currentCursorPosition);
            removeAndNormalize(contentEditable, rootElement, [], currentCursorPosition);
            rootElement = getFirstSelectedRoot(contentEditable, nextCursorPosition);
            resultCursorPosition = removeAndNormalize(contentEditable, rootElement, [], nextCursorPosition);
        }
    }

    return resultCursorPosition;
}

/**
 * Rebuilds the markup around `removeTagFrom`, dropping any of `tags` found among its leaves'
 * ancestors, and remaps the cursor across the rebuild.
 *
 * @remarks
 * The rebuild replaces every element it touches but writes no text of its own, so the cursor
 * is read as a position in the text beforehand and restored from the same text afterwards.
 */
export function removeAndNormalize(contentEditable: HTMLElement,
                                   removeTagFrom: HTMLElement,
                                   tags: string[],
                                   cursorPosition: CursorPosition,
                                   cursorAnchor = getCursorAnchor(contentEditable, cursorPosition)) {
    const rootElement = getRootElement(contentEditable, removeTagFrom);

    const leaves = getLeafNodes(rootElement)
        .map(node => setLeafParents(contentEditable, node))
        .filter(leaf => filterLeafParents(removeTagFrom, tags, leaf))
        .map(leaf => sortLeafParents(leaf))
        .map(leaf => removeConsecutiveDuplicates(leaf))
        .map(leaf => extractFirstLevel(leaf));

    replaceElement(collapseLeaves(leaves), rootElement);

    return resolveCursorAnchor(contentEditable, cursorAnchor);
}

export function replaceTags(contentEditable: HTMLElement, replaceTagFrom: HTMLElement, replaceFrom: string[], replaceTo: string[], isClosest = false) {
    const rootElement = getRootElement(contentEditable, replaceTagFrom);
    const elementsToReplace = buildElementsToReplace(replaceTo);

    const leaves = getLeafNodes(rootElement)
        .map(node => setLeafParents(contentEditable, node))
        .filter(leaf => replaceLeafParents(replaceTagFrom, elementsToReplace, replaceFrom, leaf, isClosest))
        .map(leaf => sortLeafParents(leaf))
        .map(leaf => removeConsecutiveDuplicates(leaf));

    replaceElement(collapseLeaves(leaves), rootElement);
}

/**
 * Rebuilds the whole list run the cursor is in as one root, joining its wrappers and
 * sanitizing every line the way {@link removeAndNormalize} does.
 *
 * @returns The cursor as it stands whenever the rebuild left its leaf in place, and the remapped
 * one otherwise; unchanged if the cursor is in no run.
 *
 * @remarks
 * The run is joined into its first wrapper, so a cursor that stood in a later one is remapped by
 * an offset read against a block that now holds every line of the run - it would name a line of
 * the first wrapper. The rebuild reuses the leaves, so a cursor still connected is already where
 * it belongs and is the better answer.
 */
export function mergeLists(contentEditable: HTMLElement, cursorPosition: CursorPosition = getCursorPosition()): CursorPosition {
    const rootElements = getSelectedRoot(contentEditable, cursorPosition);

    const firstRoot = rootElements[0];
    if (!firstRoot) {
        return cursorPosition;
    }

    // Collect the previous ul/ol/li siblings. The run ends at any text written between
    // two lists, the same as everywhere else a run is walked.
    let previousListWrapper = getPreviousListWrapper(firstRoot);
    while (previousListWrapper) {
        rootElements.unshift(previousListWrapper as HTMLElement);
        previousListWrapper = getPreviousListWrapper(previousListWrapper);
    }

    // Fill array with next ul, ol and li
    const lastRoot = rootElements[rootElements.length - 1];
    if (!lastRoot) {
        return cursorPosition;
    }
    let nextListWrapper = getNextListWrapper(lastRoot);
    while (nextListWrapper) {
        rootElements.push(nextListWrapper as HTMLElement);
        nextListWrapper = getNextListWrapper(nextListWrapper);
    }

    // Wrap all elements in tag and normalize
    const wrapper = document.createElement("DELETED");
    firstRoot.before(wrapper);
    wrapper.append(...rootElements);

    const mergedCursorPosition = removeAndNormalize(contentEditable, wrapper, ["DELETED"], cursorPosition);

    return cursorPosition.startContainer.isConnected && cursorPosition.endContainer.isConnected
        ? cursorPosition : mergedCursorPosition;
}

function buildElementsToReplace(replaceTo: string[]) {
    const elementsToReplace: HTMLElement[] = [];
    for (const replaceTag of replaceTo) {
        const element = document.createElement(replaceTag);
        elementsToReplace.push(element);
    }

    return elementsToReplace;
}

/**
 * Replaces `replaceableElement` with the rebuilt content in `container`, using a private
 * `Range` as scratch space so the caller's own cursor (the live selection) is left untouched.
 */
function replaceElement(container: DocumentFragment, replaceableElement: HTMLElement) {
    if (!replaceableElement.parentNode) {
        return;
    }

    const range = new Range();
    range.selectNode(replaceableElement);
    replaceableElement.remove();
    const childNodes = container.firstChild?.childNodes;
    const innerFragment = new DocumentFragment();
    if (childNodes) {
        innerFragment.append(...childNodes);
    }

    range.insertNode(innerFragment);
}
