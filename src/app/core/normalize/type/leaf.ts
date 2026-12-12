import {Display, isSchemaContain} from "@/core/normalize/type/schema";

export class Leaf {
    constructor(parent: Node[] = []) {
        this.parents = parent;
    }

    private parents: Node[];

    public addParent(parent: Node) {
        this.parents.push(parent);
    }

    public unshiftParent(parent: Node) {
        this.parents.unshift(parent)
    }

    public getParents() {
        return this.parents;
    }

    public setParents(parents: Node[]) {
        this.parents = parents;
    }

    /** The node the leaf stands for, which is the last of its parents. */
    public getNode() {
        return this.parents.at(-1);
    }

    /** Replaces the node the leaf stands for, keeping the tags that stood above it. */
    public replaceNode(node: Node) {
        this.parents[this.parents.length - 1] = node;
    }

    public getFirstLine() {
        return this.parents
            .filter(parent => isSchemaContain(parent, [Display.List, Display.FirstLevel]))
            .at(-1);
    }

    public hasContent() {
        const line = this.getFirstLine();
        if (!(line instanceof HTMLElement)) {
            return false;
        }

        return !!line.textContent || line.querySelectorAll("br").length > 1;
    }

    /** Whether the leaf node itself holds content, before it is placed back into the DOM. */
    public hasNodeContent() {
        const node = this.getNode();
        if (node instanceof Text) {
            return !!node.data;
        }

        return isSchemaContain(node, [Display.SelfClose, Display.Cell]);
    }

    /** Whether the leaf itself is a self-close tag, such as a br or an image. */
    public isSelfClose() {
        return isSchemaContain(this.getNode(), [Display.SelfClose]);
    }

    /** Whether the leaf stands in `line`, a line nested below it included among its parents. */
    public isOnLine(line: Node | undefined) {
        return !!line && this.getParents().includes(line);
    }

    /** The offset at the leaf's own end: its text length, or 0 for a self-close tag. */
    public getEndOffset() {
        const node = this.getNode();
        if (node instanceof Text) {
            return node.data.length;
        }

        return 0;
    }
}

export class LeafGroup {
    constructor(leaves: Leaf[] = []) {
        this.leaves = leaves;
    }

    public leaves: Leaf[];

    /** The leaf just before `leaf` in document order. */
    public getPrevious(leaf: Leaf) {
        const index = this.leaves.indexOf(leaf);
        if (index <= 0) {
            return undefined;
        }

        return this.leaves[index - 1];
    }

    /** The leaf just after `leaf` in document order. */
    public getNext(leaf: Leaf) {
        const index = this.leaves.indexOf(leaf);
        if (index < 0) {
            return undefined;
        }

        return this.leaves[index + 1];
    }

    public remove(leaf: Leaf) {
        const index = this.leaves.indexOf(leaf);
        if (index >= 0) {
            this.leaves.splice(index, 1);
        }
    }

    /** The leaves standing on `line`, those of a line nested inside it included. */
    public getLineLeaves(line: Node | undefined) {
        if (!line) {
            return [];
        }

        return this.leaves.filter(leaf => leaf.isOnLine(line));
    }

    /** Whether `line` holds self-close tags and nothing else, an empty line made of brs. */
    public isOnlySelfClose(line: Node | undefined) {
        const lineLeaves = this.getLineLeaves(line);
        if (lineLeaves.length === 0) {
            return false;
        }

        return lineLeaves.every(leaf => leaf.isSelfClose());
    }

    /** Whether any leaf on `line` is more than a br or an image. */
    public hasContent(line: Node | undefined) {
        return this.getLineLeaves(line).some(leaf => !leaf.isSelfClose());
    }

    /** The group without the leaves standing on `line` and the lines nested under it. */
    public withoutLeavesUnder(line: Node | undefined) {
        if (!line) {
            return this;
        }

        return new LeafGroup(this.leaves.filter(leaf => !leaf.isOnLine(line)));
    }

    /** The group without a text leaf an edit emptied, when its line still keeps standing through other content. */
    public withoutEmptyText() {
        return new LeafGroup(this.leaves.filter(leaf => {
            const node = leaf.getNode();
            return !(node instanceof Text && !node.data && leaf.hasContent());
        }));
    }
}
