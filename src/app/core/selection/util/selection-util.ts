import {Display, isSchemaContain, isSchemaContainNodeName} from "@/core/normalize/type/schema";
import {getElement, getNextNode, getRootElement} from "@/core/shared/element-util";
import {CursorPosition, getCursorPosition} from "@/core/shared/type/cursor-position";
import {anchorCursorOnLeaf} from "@/core/normalize/util/normalize-util";

export enum SelectionType {
    Root = "Root",
    Block = "Block",
    ParentElement = "ParentElement",
    FirstLevel = "FirstLevel",
    Link = "Link",
    /** A block, item or cell: each holds a run of inline content of its own. */
    InlineContainer = "InlineContainer",
    ListWrapper = "ListWrapper"
}

/**
 * Every leaf (text node or self-closing element) the cursor spans, in document order.
 *
 * @remarks
 * An endpoint the browser left on an element rather than a leaf (the editor itself after a
 * select-all, an item selected whole) names a leaf by its offset, so the cursor is read from
 * that leaf: walking from the element would stop at it before reaching what it holds, or
 * climb out of the editor when the element is the editor.
 */
export function getSelectedLeaves(findTill: HTMLElement, cursorPosition: CursorPosition = getCursorPosition()) {
    cursorPosition = anchorCursorOnLeaf(cursorPosition);
    if (cursorPosition.startContainer === cursorPosition.endContainer) {
        return [cursorPosition.startContainer];
    }

    const textNodes: Node[] = [];
    let current: Node | undefined = cursorPosition.startContainer;

    while (current) {
        if (!current.firstChild) {
            //textNodes.push(current);
        }
        if (current.nodeType === Node.TEXT_NODE || isSchemaContain(current, [Display.SelfClose])) {
            textNodes.push(current);
        }
        if (current === cursorPosition.endContainer) {
            break;
        }
        current = firstChildOrNextNode(findTill, current);
    }

    return textNodes;
}

function firstChildOrNextNode(findTill: HTMLElement, node: Node): Node | undefined {
    if (node.firstChild) {
        return node.firstChild;
    }

    return getNextNode(findTill, node);
}

/**
 * The tag names of every ancestor between `node` and `findTill`.
 *
 * @remarks
 * An empty block anchors the cursor on the block itself; climbing from its parent would
 * skip the block's own tag, so a leaf is included as its own starting point instead of
 * climbing from inside it.
 */
export function getParentTags(findTill: HTMLElement, node: Node) {
    const parents = [];
    let parent = isCursorInside(findTill, node) ? node as HTMLElement : node.parentElement;

    while (parent && parent !== findTill) {
        parents.push(parent.nodeName)
        parent = parent.parentElement;
    }

    return parents;
}

function isCursorInside(findTill: HTMLElement, node: Node) {
    return node.nodeType === Node.ELEMENT_NODE &&
        node !== findTill &&
        !isSchemaContain(node, [Display.SelfClose]);
}

export function filterListWrapperTag(parents: string[]) {
    const filtered = [];

    let isFirstWrapper = false;
    for (const parent of parents) {
        if (isSchemaContainNodeName(parent, [Display.ListWrapper])) {
            if (!isFirstWrapper) {
                filtered.push(parent);
                isFirstWrapper = true;
            }

            continue;
        }

        filtered.push(parent);
    }

    return filtered;
}

export function getSelected(findTill: HTMLElement, cursorPosition: CursorPosition, type: SelectionType) {
    const selected: HTMLElement[] = [];
    const leafNodes = getSelectedLeaves(findTill, cursorPosition);

    for (const leafNode of leafNodes) {
        let block;
        switch (type) {
            case SelectionType.ParentElement:
                block = leafNode.parentElement as HTMLElement;
                break;
            case SelectionType.Root:
                if (!findTill) {
                    return [];
                }
                block = getRootElement(findTill, leafNode as HTMLElement);
                break;
            case SelectionType.Block:
                if (!findTill) {
                    return [];
                }
                block = getElement(findTill, leafNode as HTMLElement, [Display.FirstLevel, Display.List]);
                break;
            case SelectionType.InlineContainer:
                if (!findTill) {
                    return [];
                }
                block = getElement(findTill, leafNode as HTMLElement, [Display.FirstLevel, Display.List, Display.Cell]);
                break;
            case SelectionType.FirstLevel:
                if (!findTill) {
                    return [];
                }
                block = getElement(findTill, leafNode as HTMLElement, [Display.FirstLevel]);
                break;
            case SelectionType.Link:
                if (!findTill) {
                    return [];
                }
                block = getElement(findTill, leafNode as HTMLElement, [Display.Link]);
                break;
            case SelectionType.ListWrapper:
                if (!findTill) {
                    return [];
                }
                block = getElement(findTill, leafNode as HTMLElement, [Display.FirstLevel, Display.ListWrapper]);
                break;
        }
        if (block && !selected.includes(block)) {
            selected.push(block);
        }
    }

    return selected;
}
