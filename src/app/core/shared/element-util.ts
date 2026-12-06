import {Display, getOfType, isSchemaContain} from "@/core/normalize/type/schema";
import {
    commonAncestorContainer,
    CursorPosition,
    getCursorPosition,
    getCursorPositionFrom
} from "@/core/shared/type/cursor-position";
import {isCursorAtEndOfBlock, isCursorAtStartOfBlock} from "@/core/cursor/cursor";
import {getDirectChildren, getFirstListWrapper} from "@/core/list/util/list-util";
import {newLine} from "@/core/keyboard/util/keyboard-util";
import {readSplitPoint} from "@/core/list/list";

/** Restores the editor's empty paragraph when an edit removed every block. */
export function ensureEditorContent(contentEditable: HTMLElement,
                                    cursorPosition: CursorPosition | undefined): CursorPosition | undefined {
    if (contentEditable.firstElementChild) {
        return cursorPosition;
    }

    const paragraph = document.createElement("p");
    const br = document.createElement("br");
    paragraph.appendChild(br);
    contentEditable.appendChild(paragraph);

    return getCursorPositionFrom(br, 0, br, 0);
}

/**
 * Removes the br before the cursor's block, and that block itself once the br leaves it empty.
 *
 * @returns Whether the previous block was removed, so its caller knows Backspace ended there rather than merging.
 */
export function removePrecedingElement(
    contentEditable: HTMLElement,
    cursorPosition: CursorPosition
) {
    const previous = getLastNode(getPreviousNode(contentEditable, cursorPosition.startContainer));
    if (!previous) {
        return false;
    }

    let isBlockRemoved = false;
    const previousBlock = getRootElement(contentEditable, previous);
    if (previous instanceof HTMLElement && isSchemaContain(previous, [Display.SelfClose])) {
        previous.remove();
    }

    if (!previousBlock.hasChildNodes()) {
        previousBlock.remove();
        isBlockRemoved = true;
    }

    return isBlockRemoved;
}

/**
 * Removes the self-close node after the cursor's block, and that block itself once the node leaves it empty.
 *
 * @returns The cursor after the removal, or `undefined` when nothing after the cursor was removed.
 */
export function removeFollowingElement(
    contentEditable: HTMLElement,
    cursorPosition: CursorPosition
): CursorPosition | undefined {
    if (cursorPosition.endContainer instanceof HTMLElement &&
        isSchemaContain(cursorPosition.endContainer, [Display.SelfClose])) {
        const block = getRootElement(contentEditable, cursorPosition.endContainer);
        const previousBlock = block.previousElementSibling;

        // A lone br only holds its block open: the block goes, and the caret lands on the line break before it.
        if (hasLoneSelfClose(block) &&
            previousBlock instanceof HTMLElement && isOnlySelfClose(previousBlock)) {
            block.remove();
            const lineBreak = getFirstText(previousBlock);
            return getCursorPositionFrom(lineBreak, 0, lineBreak, 0);
        }

        let next = cursorPosition.endContainer.nextSibling
            ? cursorPosition.endContainer.nextSibling
            : getNextNode(contentEditable, cursorPosition.endContainer);
        if (!next) {
            return undefined;
        }

        cursorPosition.endContainer.remove();
        next = getFirstText(next);
        return getCursorPositionFrom(next, 0, next, 0);
    }

    const nextNode = getNextNode(contentEditable, cursorPosition.endContainer);
    if (!nextNode) {
        return undefined;
    }

    const next = getFirstText(nextNode);
    const nextBlock = getRootElement(contentEditable, next);
    let isRemoved = false;

    if (next instanceof HTMLElement && isSchemaContain(next, [Display.SelfClose])) {
        next.remove();
        isRemoved = true;
    }

    if (!nextBlock.hasChildNodes()) {
        nextBlock.remove();
        isRemoved = true;
    }

    if (!isRemoved) {
        return undefined;
    }

    return cursorPosition;
}

/** Whether `parent` holds `child` as its only content, whitespace-only text aside. */
export function containsOnly(parent: Node, child: Node): boolean {
    const content = Array.from(parent.childNodes)
        .filter(node => !(node instanceof Text && !node.data.trim()));

    return content.length === 1 && content[0] === child;
}

/** Removes the current block when it holds only self-close content, returning the cursor on the block before it. */
export function removeCurrentEmptyBlock(contentEditable: HTMLElement,
                                        cursorPosition: CursorPosition): CursorPosition | undefined {
    const currentRoot = getRootElement(contentEditable, cursorPosition.endContainer);
    if (!isOnlySelfClose(currentRoot)) {
        return;
    }

    const previousRoot = currentRoot.previousElementSibling as HTMLElement | null;
    if (!previousRoot || isOnlySelfClose(previousRoot)) {
        return;
    }

    const lastText = getLastText(previousRoot);
    const offset = lastText instanceof Text ? lastText.data.length : 0;
    currentRoot.remove();

    return getCursorPositionFrom(lastText, offset, lastText, offset);
}

/** Removes the image block immediately before the cursor's block, if any. */
export function removePreviousImageBlock(contentEditable: HTMLElement, cursorPosition: CursorPosition) {
    const currentRoot = getRootElement(contentEditable, cursorPosition.endContainer);
    const previousRoot = currentRoot.previousElementSibling as HTMLElement | null;
    if (!previousRoot || !isImageBlock(previousRoot)) {
        return false;
    }

    previousRoot.remove();
    return true;
}

export function getChildFragment(child: Element) {
    const fragment = new DocumentFragment();
    for (const node of Array.from(child.childNodes)) {
        if (!isSchemaContain(node, [Display.ListWrapper])) {
            fragment.appendChild(node);
        }
    }

    return fragment;
}

/** The child of `findTill` holding `child`. A point on `findTill` itself stands in no child, so `findTill` is returned instead of climbing past it. */
export function getBlockElement(findTill: HTMLElement, child: HTMLElement | Node) {
    if (child === findTill) {
        return findTill;
    }

    while (child.parentElement && child.parentElement !== findTill) {
        child = child.parentElement;
    }

    return child as HTMLElement;
}

/** The child of `findTill` holding `child`. A point on `findTill` itself stands in no child, so `findTill` is returned instead of climbing past it. */
export function getRootElement(findTill: HTMLElement, child: HTMLElement | Node) {
    if (child === findTill) {
        return findTill;
    }

    while (child.parentElement && child.parentElement !== findTill) {
        child = child.parentElement;
    }

    return child as HTMLElement;
}

/** The closest element of `display` holding `child`, below `findTill`. `findTill` itself is returned for a point on it, instead of climbing past it. */
export function getElement(findTill: HTMLElement, child: HTMLElement | Text | Node, display: Display[]) {
    if (child === findTill) {
        return findTill;
    }

    while (child.parentElement && child.parentElement !== findTill && !isSchemaContain(child, display)) {
        child = child.parentElement;
    }

    if (child.parentElement === findTill && !isSchemaContain(child, display)) {
        return null;
    }

    return child as HTMLElement;
}

export function getPreviousLine(findTill: HTMLElement, child: Node | null | undefined) {
    if (!child) {
        return;
    }

    const previousNode = getPreviousNodeNew(findTill, child);
    if (previousNode instanceof Text || previousNode instanceof HTMLElement) {
        return getElement(findTill, previousNode, [Display.List, Display.FirstLevel]);
    }

    return;
}

export function getNextLine(findTill: HTMLElement, child: Node | null | undefined) {
    if (!child) {
        return;
    }

    const nextNode = getNextNode(findTill, child);
    if (nextNode instanceof Text || nextNode instanceof HTMLElement) {
        return getElement(findTill, nextNode, [Display.List, Display.FirstLevel]);
    }

    return;
}

export function getElementByTagName(findTill: HTMLElement, tagName: string, cursorPosition = getCursorPosition()) {
    let child = commonAncestorContainer(cursorPosition);
    while (child.parentElement && child.parentElement !== findTill && child.nodeName !== tagName) {
        child = child.parentElement;
    }

    if (child.parentElement === findTill && child.nodeName !== tagName) {
        return null;
    }

    return child;
}

export function getNextNode(findTill: HTMLElement, node: Node) {
    while (node.parentElement && node !== findTill && !node.nextSibling) {
        node = node.parentElement;
    }

    return node.nextSibling;
}

export function getNextNodeNew(findTill: Node, node: Node) {
    while (node.parentElement && node !== findTill && !node.nextSibling) {
        node = node.parentElement;
    }

    return node.nextSibling;
}

export function getPreviousNotBlankLeaf(findTill: HTMLElement, node: Node | null) {
    while (node) {
        node = getLastNode(getPreviousNodeNew(findTill, node));

        if (node instanceof Text && node.data) {
            return node;
        }

        if (isSchemaContain(node, [Display.SelfClose])) {
            return node;
        }
    }

    return node;
}

export function getNextNotBlankLeaf(findTill: HTMLElement, node: Node | null) {
    while (node) {
        node = getFirstTextNew(getNextNodeNew(findTill, node));

        if (node instanceof Text && node.data) {
            return node;
        }

        if (isSchemaContain(node, [Display.SelfClose])) {
            return node;
        }
    }

    return node;
}

export function getNextNotEmptyNode(findTill: HTMLElement, node: Node | null) {
    while (node && !node.textContent) {
        node = getNextNode(findTill, node);
    }

    return node;
}

export function getPreviousTextNode(findTill: HTMLElement, node: Node | null) {
    while (node && !(node instanceof Text)) {
        node = getPreviousNodeNew(findTill, node);
    }

    return node;
}

export function getPreviousNode(findTill: HTMLElement, current: Node) {
    while (current.parentElement && current !== findTill && !current.previousSibling) {
        current = current.parentElement;
    }

    return current.previousSibling;
}

export function getPreviousNodeNew(findTill: HTMLElement, current: Node) {
    while (current.parentElement && current.parentElement !== findTill && !current.previousSibling) {
        current = current.parentElement;
    }

    return current.previousSibling;
}

export function getFirstText(node: Node) {
    while (node && node.firstChild && node.nodeType !== Node.TEXT_NODE) {
        node = node.firstChild;
    }

    return node as HTMLElement;
}

/** How many self-close tags stand from `current` back to the text before them, `current` included. */
export function countSelfCloseBefore(findTill: HTMLElement, current: Node | null) {
    let count = 0;
    if (!current) {
        return 0;
    }

    const line = getElement(findTill, current as HTMLElement, [Display.List, Display.FirstLevel]);
    while (current && !current.textContent) {
        const currentLine = getElement(findTill, current as HTMLElement, [Display.List, Display.FirstLevel]);
        if (currentLine !== line) {
            return count;
        }

        if (isSchemaContain(current, [Display.SelfClose])) {
            count++;
        }

        current = getLastNode(getPreviousNodeNew(findTill, current));
    }

    return count;
}

export function countNodesBefore(findTill: HTMLElement, current: Node | null) {
    let count = 0;
    if (!current) {
        return 0;
    }
    const block = getBlockElement(findTill, current);
    // Empty texts stand between the tags without breaking the run.
    while (current) {
        const currentBlock = getBlockElement(findTill, current);
        if (currentBlock !== block) {
            return count - 1;
        }

        count++;
        current = getLastNode(getPreviousNodeNew(findTill, current));
    }

    return count === 0 ? 0 : count - 1;
}

export function getLastText(node: Node) {
    let currentNode: Node = node;

    while (currentNode.nodeType !== Node.TEXT_NODE) {
        const childNodes = currentNode.childNodes;
        const lastChild = childNodes[childNodes.length - 1];

        if (!lastChild) {
            return currentNode as HTMLElement;
        }

        currentNode = lastChild;
    }

    return currentNode as HTMLElement;
}

export function getLastTextNew(node: Node) {
    let currentNode = node;

    while (currentNode && !(currentNode instanceof Text)) {
        const childNodes = currentNode.childNodes;
        const lastChild = childNodes[childNodes.length - 1];

        if (!lastChild) {
            return currentNode;
        }

        currentNode = lastChild;
    }

    return currentNode;
}

export function getFirstTextNew(node: Node | null) {
    while (node && node.firstChild && !(node instanceof Text)) {
        node = node.firstChild;
    }

    return node;
}

export function getFirstChild(node: Node | undefined | null) {
    while (node && node.firstChild) {
        node = node.firstChild;
    }

    return node ?? null;
}

// ToDo: getLastChild
export function getLastNode(node: Node | null) {
    let currentNode: Node | ChildNode | null = node;

    while (currentNode && currentNode.lastChild) {
        currentNode = currentNode.lastChild;
    }

    return currentNode;
}

export function getLastNonEmptyText(node: Node) {
    if (node instanceof Text && node.data) {
        return node;
    }

    const children = Array.from(node.childNodes);
    for (let i = children.length - 1; i >= 0; i--) {
        const child = children[i];
        if (child && !child.textContent) {
            return getLastNonEmptyText(child);
        }
    }

    return getLastTextNew(node);
}

export function hasSelfCloseDescendant(node: Node): boolean {
    if (isSchemaContain(node, [Display.SelfClose])) {
        return true;
    }
    for (const child of Array.from(node.childNodes)) {
        if (hasSelfCloseDescendant(child)) {
            return true;
        }
    }
    return false;
}

/** Whether `line` holds exactly one self-close tag and no text, such as the lone br of an empty line. */
export function hasLoneSelfClose(line: Node) {
    let selfCloseCount = 0;
    const walker = document.createTreeWalker(line);

    let current: Node | null = walker.currentNode;
    while (current) {
        if (isSchemaContain(current, [Display.SelfClose])) {
            selfCloseCount++;
        } else if (current instanceof Text && current.data) {
            return false;
        }

        current = walker.nextNode();
    }

    return selfCloseCount === 1;
}

export function cleanElementWhitespace(element: HTMLElement) {
    Array.from(element.childNodes).forEach(node => {
        if (node.nodeType === Node.TEXT_NODE) {
            const textContent = node.textContent;
            if (textContent) {
                node.textContent = textContent.replace(/ +/g, " ");
            }
        }

        if (isSchemaContain(element, [Display.List]) &&
            node.nodeType === Node.TEXT_NODE &&
            isSchemaContain(node.nextSibling, [Display.ListWrapper])) {
            const textContent = node.textContent
            if (textContent) {
                node.textContent = textContent.trimEnd();
            }
        }

        if (isSchemaContain(element, [Display.FirstLevel, Display.List]) &&
            !node.nextSibling &&
            node.nodeType === Node.TEXT_NODE) {
            const textContent = node.textContent;
            if (textContent) {
                node.textContent = textContent.trimEnd();
            }
        }

        if (isSchemaContain(element, [Display.FirstLevel, Display.List]) &&
            !node.previousSibling &&
            node.nodeType === Node.TEXT_NODE) {
            const textContent = node.textContent;
            if (textContent) {
                node.textContent = textContent.trimStart();
            }
        }

        if (node.nodeType === Node.TEXT_NODE &&
            node.textContent?.trim() === "") {
            node.remove();
        }
    });

    element.querySelectorAll("*").forEach(child => {
        cleanElementWhitespace(child as HTMLElement);
    });
}

function pasteParagraph(contentEditable: HTMLElement, element?: Node) {
    const paragraph = document.createElement("p");
    const elementToPaste = element ?? document.createElement("br");
    paragraph.appendChild(elementToPaste);
    contentEditable.appendChild(paragraph);
    return getCursorPositionFrom(elementToPaste, 0, elementToPaste, elementToPaste.textContent?.length ?? 0);
}

export function ensureParagraph(contentEditable: HTMLElement, cursorPosition: CursorPosition): CursorPosition {
    const firstChild = contentEditable.firstChild;
    if (!firstChild) {
        return pasteParagraph(contentEditable);
    }

    if (!firstChild.textContent?.length &&
        isSchemaContain(firstChild, [Display.FirstLevel, Display.Image]) &&
        !hasSelfCloseDescendant(firstChild)) {
        contentEditable.replaceChildren();
        return pasteParagraph(contentEditable, firstChild);
    }

    if (firstChild.nodeType === Node.TEXT_NODE) {
        contentEditable.replaceChildren();
        return pasteParagraph(contentEditable, firstChild as Text);
    }

    return cursorPosition;
}

/** Selects an image - the one thing a block can hold without any text of its own. */
export const imageSelector = getOfType([Display.Image]).join(",");

/** Whether a block holds nothing but the br standing in for its line. */
export function isEmptyBlock(block: Element) {
    return !block.textContent && !block.querySelector(imageSelector);
}

/** The class marking a paragraph that holds an image and nothing else - a block the cursor never enters. */
export const imageBlockClass = "be-image";

/** The classes an image block may carry besides its mark: the size styles (see global.css). */
export const imageSizeClasses = ["be-image-small", "be-image-medium", "be-image-large"];

export function isImageBlock(node: Node | null | undefined): boolean {
    return !!node && node instanceof Element && node.classList.contains(imageBlockClass);
}

/** A paragraph of its own for `image`, marked as an image block. */
export function createImageBlock(image: Node): HTMLElement {
    const block = document.createElement("p");
    block.classList.add(imageBlockClass);
    block.appendChild(image);

    return block;
}

/**
 * Gives every image under `root` an image block of its own, standing among `root`'s blocks. A
 * line already holding nothing but the image is replaced by the block rather than nesting it;
 * anywhere else the block takes the image's place and is lifted out of whatever held it, each
 * ancestor being split around it.
 */
export function wrapImages(root: ParentNode) {
    root.querySelectorAll(imageSelector).forEach(image => {
        const parent = image.parentElement;
        if (isImageBlock(parent)) {
            return;
        }

        const replaced = parent && isSchemaContain(parent, [Display.Line]) && holdsOnly(parent, image)
            ? parent : image;
        // The block takes its place before the image moves into it.
        const block = createImageBlock(document.createTextNode(""));
        replaced.replaceWith(block);
        block.replaceChildren(image);
        liftBlock(root, block);
    });
}

/** Whether `element` holds `child` and nothing else but whitespace. */
function holdsOnly(element: Element, child: Element) {
    return Array.from(element.childNodes).every(node =>
        node === child || (node.nodeType === Node.TEXT_NODE && !node.textContent?.trim()));
}

/** Splits every ancestor below `root` around `block`, dropping a half left holding nothing. */
function liftBlock(root: ParentNode, block: Element) {
    let parent = block.parentElement;
    while (parent && parent !== root) {
        const tail = parent.cloneNode(false) as HTMLElement;
        while (block.nextSibling) {
            tail.appendChild(block.nextSibling);
        }

        parent.after(block);
        block.after(tail);

        dropHollow(tail);
        dropHollow(parent);

        parent = block.parentElement;
    }
}

const hollowContentSelector = ["BR", imageSelector, ...getOfType([Display.FirstLevel, Display.Table])].join(",");

/** Removes a split half holding nothing but whitespace or empty formatting. */
function dropHollow(element: HTMLElement) {
    if (!element.textContent?.trim() && !element.querySelector(hollowContentSelector)) {
        element.remove();
    }
}

/**
 * Inserts a node (e.g. a table or image) between blocks rather than at the cursor itself,
 * since it isn't a first-level element and can't nest in one.
 *
 * @remarks
 * The block holding the cursor is split in two around the node, unless the cursor is at an
 * edge (no split needed) or the block is empty - an empty block has nothing worth keeping
 * beside the node, so the node takes its place instead of pushing an empty line ahead of it.
 * Both edge flags are read up front, before anything moves.
 */
export function insertBetweenBlocks(contentEditable: HTMLElement, root: HTMLElement, cursorPosition: CursorPosition, node: Node) {
    const isAtStart = isCursorAtStartOfBlock(contentEditable, cursorPosition);
    const isAtEnd = isCursorAtEndOfBlock(contentEditable, cursorPosition);

    if (isSchemaContain(getFirstListWrapper(root), [Display.ListWrapper])) {
        // An empty item needs no branch of its own: the split drops the item it leaves
        // empty, so the node takes the place of an empty line inside a list too.
        insertIntoList(contentEditable, root, cursorPosition, node);
    } else if (isSchemaContain(root, [Display.FirstLevel]) && isEmptyBlock(root)) {
        root.replaceWith(node);
    } else if (isAtStart) {
        root.before(node);
    } else {
        // The split leaves the second half right after the root, so the node still goes
        // after the root to end up between the two halves.
        if (!isAtEnd) {
            newLine(contentEditable, cursorPosition);
        }
        root.after(node);
    }
}

function insertIntoList(contentEditable: HTMLElement, root: HTMLElement, cursorPosition: CursorPosition, node: Node) {
    const splitPoint = readSplitPoint(contentEditable, root, cursorPosition);

    // splitListAround(splitPoint.root, cursorPosition, node, splitPoint.splitIndex);
}

export function isPrintableKey(event: KeyboardEvent) {
    return event.key.length === 1;
}

export function charLengthBefore(data: string, offset: number) {
    if (offset >= 2 && isLowSurrogate(data.charCodeAt(offset - 1)) && isHighSurrogate(data.charCodeAt(offset - 2))) {
        return 2;
    }
    return 1;
}

export function charLengthAfter(data: string, offset: number) {
    if (offset + 1 < data.length && isHighSurrogate(data.charCodeAt(offset)) && isLowSurrogate(data.charCodeAt(offset + 1))) {
        return 2;
    }
    return 1;
}

function isHighSurrogate(code: number) {
    return code >= 0xD800 && code <= 0xDBFF;
}

function isLowSurrogate(code: number) {
    return code >= 0xDC00 && code <= 0xDFFF;
}

/** Whether `node` holds self-close tags and nothing else, the tags wrapping them aside. Empty texts don't count as content. */
export function isOnlySelfClose(node: Node) {
    let hasSelfClose = false;
    const walker = document.createTreeWalker(node);

    let current: Node | null = walker.currentNode;
    while (current) {
        const isEmptyText = current instanceof Text && !current.data;

        if (isSchemaContain(current, [Display.SelfClose])) {
            hasSelfClose = true;
        } else if (!current.firstChild && !isEmptyText) {
            // A leaf that is neither a self-close tag nor an empty text is content: a text or an empty tag.
            return false;
        }

        current = walker.nextNode();
    }

    return hasSelfClose;
}

/**
 * Adds a placeholder br for `block`'s now-empty line, before any nested list wrapper -
 * appending it after everything would put it below the nested list instead.
 */
export function addPlaceholder(block: HTMLElement) {
    const br = document.createElement("br");
    const nestedListWrapper = getDirectChildren(block, [Display.ListWrapper])[0];
    if (nestedListWrapper) {
        nestedListWrapper.before(br);
    } else {
        block.appendChild(br);
    }

    return br;
}
