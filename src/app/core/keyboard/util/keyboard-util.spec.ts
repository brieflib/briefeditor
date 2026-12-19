import {
    createWrapper,
    expectCursor,
    expectHtml,
    getFirstChild,
    getLastChild,
    keydown,
    selectRange,
    testBackspace,
    testDelete, testLetter
} from "@/core/shared/test-util";
import {mergeBlocksNew} from "@/core/keyboard/util/keyboard-util";
import {getCursorPosition} from "@/core/shared/type/cursor-position";
import {getCursorAnchor, resolveCursorAnchor} from "@/core/cursor/util/cursor-util";
import {AvailableClasses} from "@/core/shared/available-classes";

jest.mock("../../shared/range-util", () => ({
        getRange: jest.fn()
    })
);

beforeAll(() => {
    const availableClasses = AvailableClasses.getInstance();
    availableClasses.setClasses(["start", "end"]);
});

describe("Merge previous element", () => {
    test("Merge with empty element", () => {
        const wrapper = createWrapper(`
            <p>zero<em></em></p>
            <p><em class="start">first</em></p>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "".length, first, "".length);

        const cursorPosition = testBackspace(wrapper);

        expectHtml(wrapper.innerHTML, `<p>zero<em class="start">first</em></p>`);
        expectCursor(cursorPosition, getFirstChild(wrapper, ".start"), "".length);
    });

    test("When cursor is at the start should merge two elements", () => {
        const wrapper = createWrapper(`
            <p>zero</p>
            <h1 class="start">first <em>second</em></h1>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "".length, first, "".length);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
            <p>zerofirst <em>second</em></p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 4);
    });

    test("When cursor is at the start should remove previous empty element", () => {
        const wrapper = createWrapper(`
            <p>zero</p>
            <p><br></p>
            <h1 class="start">first <em>second</em></h1>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "".length, first, "".length);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
            <p>zero</p>
            <h1 class="start">first <em>second</em></h1>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "h1"), 0);
    });

    test("When cursor is at the start of empty element should remove a line break of previous empty element", () => {
        const wrapper = createWrapper(`
          <p><br/><br/></p>
          <h1 class="start"><br/></h1>
          <p>zero</p>
        `);

        const br = getFirstChild(wrapper, ".start");
        selectRange(br, 0, br, 0);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
          <p><br/></p>
          <h1 class="start"><br/></h1>
          <p>zero</p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "h1"), 0);
    });

    test("When cursor is at the start should remove previous br element", () => {
        const wrapper = createWrapper(`
            <p><br/><br/><br/></p>
            <h1 class="start">first <em>second</em></h1>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "".length, first, "".length);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
            <p><br/><br/></p>
            <h1 class="start">first <em>second</em></h1>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "h1"), 0);
    });

    test("When cursor is at the start should merge li with li", () => {
        const wrapper = createWrapper(`
            <ul>
                <li>zero</li>
                <li class="start">first <em>second</em></li>
            </ul>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "".length, first, "".length);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
            <ul>
                <li>zerofirst <em>second</em></li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li"), 4);
    });

    test("When cursor is at the start should merge p and li", () => {
        const wrapper = createWrapper(`
            <p>zero</p>
            <ul>
                <li class="start">first <em>second</em></li>
            </ul>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "".length, first, "".length);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
            <p>zerofirst <em>second</em></p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 4);
    });

    test("When cursor is at the start of nested list should merge li with li", () => {
        const wrapper = createWrapper(`
            <ul>
                <li>first<em>second</em>
                    <ul>
                        <li class="start">third</li>
                    </ul>
                </li>
            </ul>
        `);

        const third = getFirstChild(wrapper, ".start");
        selectRange(third, "".length, third, "".length);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
            <ul>
                <li>first<em>second</em>third</li>
            </ul>
        `);

        expectCursor(cursorPosition, getLastChild(wrapper, "li"), 0);
    });

    test("When cursor is at the start of nested list should merge li with li and keep last list", () => {
        const wrapper = createWrapper(`
            <ul>
                <li>first<em>second</em>
                    <ul>
                        <li class="start">third</li>
                    </ul>
                    <ol>
                        <li><br></li>
                    </ol> 
                </li>
            </ul>
        `);

        const third = getFirstChild(wrapper, ".start");
        selectRange(third, "".length, third, "".length);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
            <ul>
                <li>first<em>second</em>third
                    <ol>
                        <li><br></li>
                    </ol>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, third, 0);
    });

    test("When cursor is at the start of the list containing nested list, merge li with li", () => {
        const wrapper = createWrapper(`
            <ul>
                <li>first <em>second</em></li>
                <li class="start">third
                    <ul>
                        <li>fourth</li>
                    </ul>
                </li>
            </ul>
        `);

        const third = getFirstChild(wrapper, ".start");
        selectRange(third, "".length, third, "".length);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
            <ul>
                <li>first <em>second</em>third
                    <ul>
                        <li>fourth</li>
                    </ul>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, third, "".length);
    });

    test("Cursor is at the start and next element is a list. Should merge two elements", () => {
        const wrapper = createWrapper(`
            <p>zero</p>
            <h1 class="start">first</h1>
            <ul>
                <li>second</li>
            </ul>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "".length, first, "".length);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
            <p>zerofirst</p>
            <ul>
                <li>second</li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 4);
    });

    test("Should merge previous first empty list", () => {
        const wrapper = createWrapper(`
            <ul>
                <li><br>
                    <ul>
                        <li class="start">first</li>
                    </ul>
                </li>
            </ul>
            <p>second</p>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "".length, first, "".length);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
            <ul>
                <li class="start">first</li>
            </ul>
            <p>second</p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li"), 0);
    });

    test("Should merge previous first empty list with different type", () => {
        const wrapper = createWrapper(`
            <ul>
                <li><br>
                    <ol>
                        <li class="start">first</li>
                    </ol>
                </li>
            </ul>
            <p>second</p>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "".length, first, "".length);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
            <ol>
                <li class="start">first</li>
            </ol>
            <p>second</p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ol li"), 0);
    });

    test("Should merge previous first empty list with different type and keep other nested list", () => {
        const wrapper = createWrapper(`
            <ul>
                <li><br>
                    <ol>
                        <li class="start">first</li>
                    </ol>
                    <ul>
                        <li>second</li>
                    </ul>
                </li>
            </ul>
            <p>third</p>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "".length, first, "".length);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
            <ol>
                <li class="start">first
                    <ul>
                        <li>second</li>
                    </ul>
                </li>
            </ol>
            <p>third</p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ol li"), 0);
    });

    test("Should merge previous first empty list with different type and keep other nested lists", () => {
        const wrapper = createWrapper(`
            <ol>
                <li><br>
                    <ul>
                        <li class="start">first</li>
                        <li>second</li>
                    </ul>
                </li>
            </ol>
            <p>third</p>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "".length, first, "".length);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
            <ul>
                <li class="start">first
                    <ul>
                        <li>second</li>
                    </ul>
                </li>
            </ul>
            <p>third</p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li"), 0);
    });

    test("Should merge previous first empty list with different type and keep other nested lists and heading", () => {
        const wrapper = createWrapper(`
            <h1>first</h1>
            <ol>
                <li><br>
                    <ol>
                        <li class="start">second</li>
                        <li>third</li>
                    </ol>
                </li>
            </ol>
            <p>fourth</p>
        `);

        const second = getFirstChild(wrapper, ".start");
        selectRange(second, "".length, second, "".length);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
            <h1>first</h1>
            <ol>
                <li class="start">second
                    <ol>
                        <li>third</li>
                    </ol>
                </li>
            </ol>
            <p>fourth</p>
        `);

        expectCursor(cursorPosition, wrapper.querySelector("li")?.firstChild, 0);
    });

    test("Should merge previous first empty list (with br) with different type and keep other nested lists and heading", () => {
        const wrapper = createWrapper(`
            <h1>first</h1>
            <ol>
                <li class="start"><br>
                    <ol>
                        <li class="end">second</li>
                        <li>third</li>
                    </ol>
                </li>
            </ol>
            <p>fourth</p>
        `);

        const emptyText = document.createTextNode("");
        const start = wrapper.querySelector(".start") as Node;
        start.insertBefore(emptyText, start.firstChild);

        const second = getFirstChild(wrapper, ".end");
        selectRange(second, "".length, second, "".length);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
            <h1>first</h1>
            <ol>
                <li class="end">second
                    <ol>
                        <li>third</li>
                    </ol>
                </li>
            </ol>
            <p>fourth</p>
        `);

        expectCursor(cursorPosition, wrapper.querySelector("li")?.firstChild, 0);
    });

    test("Selection from H1 spanning outer and first nested LI should merge on Backspace", () => {
        const wrapper = createWrapper(`
            <h1 class="start">zero</h1>
            <ul>
                <li class="end">first
                    <ul>
                        <li>second</li>
                        <li>third</li>
                    </ul>
                </li>
            </ul>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const first = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, first, "fi".length);
        const cursorPosition = testBackspace(wrapper);

        expectHtml(wrapper.innerHTML, `
            <h1 class="start">zerst</h1>
            <ul>
                <li>second
                    <ul>
                        <li>third</li>
                    </ul>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "h1"), "ze".length);
    });

    test("Selection from outer LI spanning nested list into following H1 should merge on Backspace", () => {
        const wrapper = createWrapper(`
            <ul>
                <li>first
                    <ul>
                        <li>second</li>
                        <li class="start">third</li>
                    </ul>
                </li>
            </ul>
            <h1 class="end">zero</h1>
        `);

        const third = getFirstChild(wrapper, ".start");
        const zero = getFirstChild(wrapper, ".end");
        selectRange(third, "th".length, zero, "ze".length);
        const cursorPosition = testBackspace(wrapper);

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li>first
                    <ul>
                        <li>second</li>
                        <li class="start">thro</li>
                    </ul>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, ".start"), "th".length);
    });

    test("When cursor is at the start of H1 after nested list should merge H1 into last nested LI", () => {
        const wrapper = createWrapper(`
            <ul>
                <li>first
                    <ul>
                        <li>second</li>
                        <li>third</li>
                    </ul>
                </li>
            </ul>
            <h1 class="start">zero</h1>
        `);

        const zero = getFirstChild(wrapper, ".start");
        selectRange(zero, "".length, zero, "".length);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
            <ul>
                <li>first
                    <ul>
                        <li>second</li>
                        <li>thirdzero</li>
                    </ul>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul ul li:last-child"), "third".length);
    });

    test("When cursor is at the start of outer LI after H1 should merge and re-level the nested list", () => {
        const wrapper = createWrapper(`
            <h1>zero</h1>
            <ul>
                <li class="start">first
                    <ul>
                        <li>second</li>
                        <li>third</li>
                    </ul>
                </li>
            </ul>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "".length, first, "".length);

        const cursorPosition = testBackspace(wrapper);
        expectHtml(wrapper.innerHTML, `
            <h1>zerofirst</h1>
            <ul>
                <li>second
                    <ul>
                        <li>third</li>
                    </ul>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "h1"), "zero".length);
    });
});

describe("Merge next element", () => {
    test("Should merge the next paragraph after deleting the last br of a multi-br line", () => {
        const wrapper = createWrapper(`<p class="start"><br><br></p><p class="end">first</p>`);
        const br = getLastChild(wrapper, ".start");
        selectRange(br, 0, br, 0);

        const cursorPosition = testDelete(wrapper);

        expectHtml(wrapper.innerHTML, `<p class="start"><br>first</p>`);
        expectCursor(cursorPosition, getLastChild(wrapper, ".start"), 0);
    });

    test("When cursor is at the end should merge two elements", () => {
        const wrapper = createWrapper(`
            <p class="start">zero</p>
            <h1>first <em>second</em></h1>
        `);
        const zero = getFirstChild(wrapper, ".start");
        selectRange(zero, "zero".length, zero, "zero".length);

        const cursorPosition = testDelete(wrapper);

        expectHtml(wrapper.innerHTML, `
            <p class="start">zerofirst <em>second</em></p>
        `);
        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 4);
    });

    test("Should merge next first empty list", () => {
        const wrapper = createWrapper(`
            <ul>
                <li class="start"><br>
                    <ul>
                        <li>first</li>
                    </ul>
                </li>
            </ul>
            <p>second</p>
        `);
        const br = getFirstChild(wrapper, ".start");
        selectRange(br, 0, br, 0);

        const cursorPosition = testDelete(wrapper);

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li>first</li>
            </ul>
            <p>second</p>
        `);
        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li"), 0);
    });

    test("Should merge next first empty list with two other nested lists", () => {
        const wrapper = createWrapper(`
            <ul>
                <li class="start"><br>
                    <ul>
                        <li>first</li>
                        <li>second</li>
                    </ul>
                </li>
            </ul>
            <p>third</p>
        `);

        const br = getFirstChild(wrapper, ".start");
        selectRange(br, 0, br, 0);

        const cursorPosition = testDelete(wrapper);

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li>first
                    <ul>
                        <li>second</li>
                    </ul>
                </li>
            </ul>
            <p>third</p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li"), 0);
    });

    test("Should merge next first empty list with two other nested lists with different types", () => {
        const wrapper = createWrapper(`
            <ul>
                <li class="start"><br>
                    <ul>
                        <li>first</li>
                    </ul>
                    <ol>
                        <li>second</li>
                    </ol>
                </li>
            </ul>
            <p>second</p>
        `);

        const br = getFirstChild(wrapper, ".start");
        selectRange(br, 0, br, 0);

        const cursorPosition = testDelete(wrapper);

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li>first
                    <ol>
                        <li>second</li>
                    </ol>
                </li>
            </ul>
            <p>second</p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li"), 0);
    });

    test("Should merge next first empty list with different type", () => {
        const wrapper = createWrapper(`
            <ul>
                <li class="start"><br>
                    <ol>
                        <li>first</li>
                    </ol>
                </li>
                <li>second</li>
            </ul>
            <p>third</p>
        `);

        const br = getFirstChild(wrapper, ".start");
        selectRange(br, 0, br, 0);

        const cursorPosition = testDelete(wrapper);
        expectHtml(wrapper.innerHTML, `
            <ol>
                <li>first</li>
            </ol>
            <ul>
                <li>second</li>
            </ul>            
            <p>third</p>
        `);
        expectCursor(cursorPosition, getFirstChild(wrapper, "ol li"), 0);
    });

    test("When cursor is at the end should merge empty H1", () => {
        const wrapper = createWrapper(`
            <p class="start">zero</p>
            <h1><br></h1>
        `);

        const zero = getFirstChild(wrapper, ".start");
        selectRange(zero, "zero".length, zero, "zero".length);

        const cursorPosition = testDelete(wrapper);

        expectHtml(wrapper.innerHTML, `
            <p class="start">zero</p>
        `);
        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 4);
    });

    test("When cursor is at the empty element should remove it", () => {
        const wrapper = createWrapper(`
            <h1 class="start"><br></h1>
            <p>zero</p>
        `);

        const br = getFirstChild(wrapper, ".start");
        selectRange(br, 0, br, 0);

        const cursorPosition = testDelete(wrapper);

        expectHtml(wrapper.innerHTML, `
            <p>zero</p>
        `);
        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 0);
    });

    test("When cursor is at the end and next element is list should merge two elements", () => {
        const wrapper = createWrapper(`
            <p>zero</p>
            <h1 class="start">first</h1>
            <ul>
                <li>second</li>
            </ul>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "first".length, first, "first".length);

        const cursorPosition = testDelete(wrapper);

        expectHtml(wrapper.innerHTML, `
            <p>zero</p>
            <h1 class="start">firstsecond</h1>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "h1"), 5);
    });

    test("When cursor is at the empty H1 before empty paragraph should remove paragraph", () => {
        const wrapper = createWrapper(`                                                                                                                                                                               
              <h1 class="start"><br></h1>                                                                                                                                                                               
              <p><br></p>                                                                                                                                                                                               
          `);

        const br = getFirstChild(wrapper, ".start");
        selectRange(br, "".length, br, "".length);

        const cursorPosition = testDelete(wrapper);

        expectHtml(wrapper.innerHTML, `                                                                                                                                                                               
             <h1 class="start"><br></h1>                                                                                                                                                                              
         `);
        expectCursor(cursorPosition, getFirstChild(wrapper, "h1"), 0);
    });

    test("When cursor is at the start of empty element should remove next empty element", () => {
        const wrapper = createWrapper(`
            <p class="start"><br/></p>
            <p><br/></p>
        `);

        const br = getFirstChild(wrapper, ".start");
        selectRange(br, "".length, br, "".length);

        const cursorPosition = testDelete(wrapper);

        expectHtml(wrapper.innerHTML, `
            <p class="start"><br/></p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 0, getLastChild(wrapper, "p"), 0);
    });

    test("When cursor is at the start of empty element should remove start element", () => {
        const wrapper = createWrapper(`
            <p class="start"><br/></p>
            <p class="end">first</p>
        `);

        const br = getFirstChild(wrapper, ".start");
        selectRange(br, "".length, br, "".length);

        const cursorPosition = testDelete(wrapper);

        expectHtml(wrapper.innerHTML, `
            <p class="end">first</p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 0, getLastChild(wrapper, "p"), 0);
    });

    test("Should remove one of the multiple brs", () => {
        const wrapper = createWrapper(`
          <p class="start"><br/><br/><br/></p>
          <p>zero</p>
        `);

        const br = wrapper.querySelectorAll("p br")[1] as HTMLElement;
        selectRange(br, "".length, br, "".length);

        const cursorPosition = testDelete(wrapper);

        expectHtml(wrapper.innerHTML, `
          <p class="start"><br/><br/></p>
          <p>zero</p>
        `);

        expectCursor(cursorPosition, getLastChild(wrapper, "p"), 0);
    });

    test("Selection from H1 spanning outer and first nested LI should merge on Delete", () => {
        const wrapper = createWrapper(`
            <h1 class="start">zero</h1>
            <ul>
                <li class="end">first
                    <ul>
                        <li>second</li>
                        <li>third</li>
                    </ul>
                </li>
            </ul>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const first = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, first, "fi".length);
        const cursorPosition = testDelete(wrapper);

        expectHtml(wrapper.innerHTML, `
            <h1 class="start">zerst</h1>
            <ul>
                <li>second
                    <ul>
                        <li>third</li>
                    </ul>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "h1"), "ze".length);
    });

    test("Selection from outer LI spanning nested list into following H1 should merge on Delete", () => {
        const wrapper = createWrapper(`
            <ul>
                <li>first
                    <ul>
                        <li>second</li>
                        <li class="start">third</li>
                    </ul>
                </li>
            </ul>
            <h1 class="end">zero</h1>
        `);

        const third = getFirstChild(wrapper, ".start");
        const zero = getFirstChild(wrapper, ".end");
        selectRange(third, "th".length, zero, "ze".length);
        const cursorPosition = testDelete(wrapper);

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li>first
                    <ul>
                        <li>second</li>
                        <li class="start">thro</li>
                    </ul>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, ".start"), "th".length);
    });

    test("When cursor is at the end of nested LI before H1 should merge H1 into the nested LI", () => {
        const wrapper = createWrapper(`
            <ul>
                <li>first
                    <ul>
                        <li>second</li>
                        <li class="start">third</li>
                    </ul>
                </li>
            </ul>
            <h1 class="end">zero</h1>
        `);

        const third = getFirstChild(wrapper, ".start");
        selectRange(third, "third".length, third, "third".length);

        const cursorPosition = testDelete(wrapper);
        expectHtml(wrapper.innerHTML, `
            <ul>
                <li>first
                    <ul>
                        <li>second</li>
                        <li class="start">thirdzero</li>
                    </ul>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, ".start"), "third".length);
    });

    test("When cursor is at the end of H1 before outer LI should merge and re-level the nested list", () => {
        const wrapper = createWrapper(`
            <h1 class="start">zero</h1>
            <ul>
                <li class="end">first
                    <ul>
                        <li>second</li>
                        <li>third</li>
                    </ul>
                </li>
            </ul>
        `);

        const zero = getFirstChild(wrapper, ".start");
        selectRange(zero, "zero".length, zero, "zero".length);

        const cursorPosition = testDelete(wrapper);
        expectHtml(wrapper.innerHTML, `
            <h1 class="start">zerofirst</h1>
            <ul>
                <li>second
                    <ul>
                        <li>third</li>
                    </ul>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "h1"), "zero".length);
    });
});

describe("Merge first levels", () => {
    test("Should merge p and h1", () => {
        const wrapper = createWrapper(`
            <p class="start">zero</p>
            <h1 class="end">first <em>second</em></h1>
        `);
        const zero = getFirstChild(wrapper, ".start");
        const first = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, first, "fi".length);

        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <p class="start">ze rst <em>second</em></p>
        `);
        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), "ze ".length);
    });
});

describe("Merge P and List selections", () => {
    test("Merging two lists with P between them", () => {
        const wrapper = createWrapper(`
            <ul>
                <li>first
                    <ol>
                        <li class="start">second</li>
                    </ol>
                </li>
            </ul>
            <p>third</p>
            <ul>
                <li>fourth
                    <ol>
                        <li class="end">fifth</li>
                    </ol>
                    <ul>
                        <li>six</li>
                    </ul>
                    <ol>
                        <li>seventh</li>
                    </ol>
                </li>
            </ul>
        `);
        const second = getFirstChild(wrapper, ".start");
        const fifth = getFirstChild(wrapper, ".end");
        selectRange(second, "se".length, fifth, "fi".length);

        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
             <ul>
                 <li>first
                     <ol>
                         <li class="start">se fth</li>
                     </ol>
                     <ul>
                         <li>six</li>
                     </ul>
                     <ol>
                         <li>seventh</li>
                     </ol>
                 </li>
             </ul>
        `);
        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li ol li"), 3);
    });

    test("Merging two lists", () => {
        const wrapper = createWrapper(`
            <ul>
                <li>first
                    <ol>
                        <li class="start">second</li>
                    </ol>
                </li>
                <li>fourth
                    <ol>
                        <li class="end">fifth</li>
                    </ol>
                    <ul>
                        <li>six</li>
                    </ul>
                    <ol>
                        <li>seventh</li>
                    </ol>
                </li>
            </ul>
        `);

        const second = getFirstChild(wrapper, ".start");
        const fifth = getFirstChild(wrapper, ".end");
        selectRange(second, "se".length, fifth, "fi".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
             <ul>
                 <li>first
                     <ol>
                         <li class="start">se fth</li>
                     </ol>
                     <ul>
                         <li>six</li>
                     </ul>
                     <ol>
                         <li>seventh</li>
                     </ol>
                 </li>
             </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li ol li"), 3);
    });

    test("Merging lists when end list is at deeper nesting level that start", () => {
        const wrapper = createWrapper(`
            <ul>
                <li>first
                    <ol>
                        <li class="start">second</li>
                    </ol>
                </li>
            </ul>
            <p>third</p>
            <ul>
                <li>fourth
                    <ol>
                        <li class="end">fifth
                            <ul>
                                <li>six</li>
                            </ul>
                        </li>
                        <li>seventh</li>
                    </ol>
                </li>
            </ul>
        `);

        const second = getFirstChild(wrapper, ".start");
        const fifth = getFirstChild(wrapper, ".end");
        selectRange(second, "se".length, fifth, "fi".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li>first
                    <ol>
                        <li class="start">se fth
                            <ul>
                                <li>six</li>
                            </ul>
                        </li>
                        <li>seventh</li>
                    </ol>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li ol li"), 3);
    });

    test("Selection from P into first LI should merge into P", () => {
        const wrapper = createWrapper(`
            <p class="start">zero</p>
            <ul>
                <li class="end">first</li>
            </ul>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const first = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, first, "fi".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <p class="start">ze rst</p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 3);
    });

    test("Selection from P into multiple LIs should merge into P", () => {
        const wrapper = createWrapper(`
            <p class="start">zero</p>
            <ul>
                <li>first</li>
                <li class="end">second</li>
            </ul>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const second = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, second, "se".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <p class="start">ze cond</p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 3);
    });

    test("Selection from LI into following P should merge into LI", () => {
        const wrapper = createWrapper(`
            <ul>
                <li class="start">zero</li>
            </ul>
            <p class="end">first</p>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const first = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, first, "fi".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li class="start">ze rst</li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li"), 3);
    });

    test("Selection of entire list and following P should result in UL", () => {
        const wrapper = createWrapper(`
            <ul>
                <li class="start">zero</li>
            </ul>
            <p class="end">first</p>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const first = getFirstChild(wrapper, ".end");
        selectRange(zero, "".length, first, "fi".length);
        const cursorPosition = testLetter(wrapper, "k");

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li class="start">krst</li>
            </ul>
        `);

        expectCursor(cursorPosition, wrapper.querySelector("li")?.firstChild, 1);
    });
});

describe("Merge nested list selections", () => {
    test("Should merge nested lists of different type", () => {
        const wrapper = createWrapper(`
            <ul>
                <li class="start">zero
                    <ol>
                        <li class="end">first
                            <ul>
                                <li>second</li>
                            </ul>
                            <ol>
                                <li>third</li>
                            </ol>
                        </li>
                    </ol>
                </li>
            </ul>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const first = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, first, "fi".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li class="start">ze rst
                    <ul>
                        <li>second</li>
                    </ul>
                    <ol>
                        <li>third</li>
                    </ol>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li"), 3);
    });

    test("Selection from start LI into nested LI should merge and flatten", () => {
        const wrapper = createWrapper(`
            <ul>
                <li class="start">zero
                    <ul>
                        <li class="end">first</li>
                    </ul>
                </li>
            </ul>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const first = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, first, "fir".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li class="start">ze st</li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "li"), "ze ".length);
    });

    test("Selection from start LI into nested LI with multiple LI should merge and flatten", () => {
        const wrapper = createWrapper(`
            <ul>
                <li class="start">zero
                    <ul>
                        <li class="end">first</li>
                        <li>second</li>
                    </ul>
                </li>
            </ul>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const first = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, first, "fir".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li class="start">ze st
                    <ul>
                        <li>second</li>
                    </ul>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li"), 3);
    });

    test("Selection from start LI into nested LI with deeper LI should not merge", () => {
        const wrapper = createWrapper(`
            <ul>
                <li class="start">zero
                    <ul>
                        <li class="end">first
                            <ul>
                                <li>second</li>
                            </ul>
                        </li>
                    </ul>
                </li>
            </ul>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const first = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, first, "fi".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li class="start">ze rst
                    <ul>
                        <li>second</li>
                    </ul>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li"), 3);
    });

    test("Selection from nested LI to outer LI should merge preserving structure", () => {
        const wrapper = createWrapper(`
            <ul>
                <li>zero
                    <ul>
                        <li class="start">first</li>
                    </ul>
                </li>
                <li class="end">second</li>
            </ul>
        `);

        const first = getFirstChild(wrapper, ".start");
        const second = getFirstChild(wrapper, ".end");
        selectRange(first, "fi".length, second, "se".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li>zero
                    <ul>
                        <li class="start">fi cond</li>
                    </ul>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li ul li"), 3);
    });

    test("Selection spanning 3 nesting levels should merge preserving structure", () => {
        const wrapper = createWrapper(`
            <ul>
                <li>zero
                    <ul>
                        <li>first
                            <ul>
                                <li class="start">second</li>
                            </ul>
                        </li>
                    </ul>
                </li>
                <li class="end">third</li>
            </ul>
        `);

        const second = getFirstChild(wrapper, ".start");
        const third = getFirstChild(wrapper, ".end");
        selectRange(second, "se".length, third, "th".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li>zero
                    <ul>
                        <li>first
                            <ul>
                                <li class="start">se ird</li>
                            </ul>
                        </li>
                    </ul>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li ul li ul li"), 3);
    });
});

describe("Merge P and nested list selections", () => {
    test("Selection from P into nested LI should merge into P", () => {
        const wrapper = createWrapper(`
            <p class="start">zero</p>
            <ul>
                <li>first
                    <ul>
                        <li class="end">second</li>
                    </ul>
                </li>
            </ul>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const second = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, second, "se".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <p class="start">ze cond</p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 3);
    });

    test("Selection from P into nested LI containing nested LI should not merge into P", () => {
        const wrapper = createWrapper(`
            <p class="start">zero</p>
            <ul>
                <li class="end">first
                    <ul>
                        <li>second</li>
                    </ul>
                </li>
            </ul>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const first = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, first, "fi".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <p class="start">ze rst</p>
            <ul>
                <li>second</li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 3);
    });

    test("Selection from P into nested LI containing nested LI of other type should not merge into P", () => {
        const wrapper = createWrapper(`
            <p class="start">zero</p>
            <ul>
                <li>first
                    <ol>
                        <li>second
                            <ul>
                                <li class="end">third</li>
                            </ul>
                        </li>
                    </ol>
                    <ol>
                        <li>fourth</li>
                    </ol>
                </li>
            </ul>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const third = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, third, "th".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <p class="start">ze ird</p>
            <ol>
                <li>fourth</li>
            </ol>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 3);
    });

    test("Selection from nested LI into following P should merge into LI", () => {
        const wrapper = createWrapper(`
            <ul>
                <li>zero
                    <ul>
                        <li class="start">first</li>
                    </ul>
                </li>
            </ul>
            <p class="end">second</p>
        `);

        const first = getFirstChild(wrapper, ".start");
        const second = getFirstChild(wrapper, ".end");
        selectRange(first, "fi".length, second, "se".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li>zero
                    <ul>
                        <li class="start">fi cond</li>
                    </ul>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li ul li"), 3);
    });

    test("Selection from P spanning outer and nested LI should merge into P", () => {
        const wrapper = createWrapper(`
            <p class="start">zero</p>
            <ul>
                <li>first
                    <ul>
                        <li>second</li>
                        <li class="end">third</li>
                    </ul>
                </li>
            </ul>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const third = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, third, "th".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <p class="start">ze ird</p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 3);
    });

    test("Selection from P spanning outer and first nested LI should merge", () => {
        const wrapper = createWrapper(`
            <p class="start">zero</p>
            <ul>
                <li>first
                    <ul>
                        <li class="end">second</li>
                        <li>third</li>
                    </ul>
                </li>
            </ul>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const second = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, second, "se".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <p class="start">ze cond</p>
            <ul>
                <li>third</li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 3);
    });

    test("Selection from H1 spanning outer and first nested LI should merge", () => {
        const wrapper = createWrapper(`
            <h1 class="start">zero</h1>
            <ul>
                <li class="end">first
                    <ul>
                        <li>second</li>
                        <li>third</li>
                    </ul>
                </li>
            </ul>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const first = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, first, "fi".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <h1 class="start">ze rst</h1>
            <ul>
                <li>second
                    <ul>
                        <li>third</li>
                    </ul>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "h1"), 3);
    });

    test("Selection from H1 spanning outer and second nested LI should merge", () => {
        const wrapper = createWrapper(`
            <h1 class="start">zero</h1>
            <ul>
                <li>first
                    <ul>
                        <li class="end">second</li>
                        <li>third</li>
                    </ul>
                </li>
            </ul>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const second = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, second, "se".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <h1 class="start">ze cond</h1>
            <ul>
                <li>third</li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "h1"), 3);
    });

    test("Selection from deeply nested LI into P should merge into LI", () => {
        const wrapper = createWrapper(`
            <ul>
                <li>zero
                    <ul>
                        <li>first
                            <ul>
                                <li class="start">second</li>
                            </ul>
                        </li>
                    </ul>
                </li>
            </ul>
            <p class="end">third</p>
        `);

        const second = getFirstChild(wrapper, ".start");
        const third = getFirstChild(wrapper, ".end");
        selectRange(second, "se".length, third, "th".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li>zero
                    <ul>
                        <li>first
                            <ul>
                                <li class="start">se ird</li>
                            </ul>
                        </li>
                    </ul>
                </li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li ul li ul li"), 3);
    });

    test("Selection from P through entire nested list structure should merge into P", () => {
        const wrapper = createWrapper(`
            <p class="start">zero</p>
            <ul>
                <li>first
                    <ul>
                        <li>second</li>
                    </ul>
                </li>
                <li class="end">third</li>
            </ul>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const third = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, third, "th".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <p class="start">ze ird</p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 3);
    });
});

describe("Merge complete list selections", () => {
    test("Selection of entire UL and following P should result in UL", () => {
        const wrapper = createWrapper(`
            <ul>
                <li class="start">zero</li>
                <li>first</li>
            </ul>
            <p class="end">second</p>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const second = getFirstChild(wrapper, ".end");
        selectRange(zero, "".length, second, "se".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li class="start"> cond</li>
            </ul>
        `);

        expectCursor(cursorPosition, wrapper.querySelector("li")?.firstChild, 1);
    });

    test("Selection from P through entire UL to following P should merge into first P", () => {
        const wrapper = createWrapper(`
            <p class="start">zero</p>
            <ul>
                <li>first</li>
            </ul>
            <p class="end">second</p>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const second = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, second, "se".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <p class="start">ze cond</p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 3);
    });
});

describe("Merge mixed UL/OL selections", () => {
    test("Selection from UL item into OL item should merge into UL", () => {
        const wrapper = createWrapper(`
            <ul>
                <li class="start">zero</li>
            </ul>
            <ol>
                <li class="end">first</li>
            </ol>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const first = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, first, "fi".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li class="start">ze rst</li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li"), 3);
    });

    test("Selection spanning UL, P, and OL should merge into UL", () => {
        const wrapper = createWrapper(`
            <ul>
                <li class="start">zero</li>
            </ul>
            <p>first</p>
            <ol>
                <li class="end">second</li>
            </ol>
        `);

        const zero = getFirstChild(wrapper, ".start");
        const second = getFirstChild(wrapper, ".end");
        selectRange(zero, "ze".length, second, "se".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <ul>
                <li class="start">ze cond</li>
            </ul>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "ul li"), 3);
    });
});

describe("Cursor position after key press", () => {
    test("Cursor after merging two blocks", () => {
        const wrapper = createWrapper(`
            <p class="start">first</p>
            <p class="end">second</p>
        `);

        const first = getFirstChild(wrapper, ".start");
        const second = getFirstChild(wrapper, ".end");
        selectRange(first, "fi".length, second, "se".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <p class="start">fi cond</p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 3, getLastChild(wrapper, "p"), 3);
    });

    test("Cursor after merging block with nested element", () => {
        const wrapper = createWrapper(`
            <p class="start">first</p>
            <p><strong class="end">second</strong></p>
        `);

        const first = getFirstChild(wrapper, ".start");
        const second = getFirstChild(wrapper, ".end");
        selectRange(first, "fi".length, second, "se".length);
        const cursorPosition = testLetter(wrapper, " ");

        expectHtml(wrapper.innerHTML, `
            <p class="start">fi <strong class="end">cond</strong></p>
        `);

        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 3, getFirstChild(wrapper, "p"), 3);
    });

    test("When cursor is at the start of empty element should remove previous empty element", () => {
        const wrapper = createWrapper(`
            <p><br/></p>
            <p class="start"><br/></p>
        `);

        const br = getFirstChild(wrapper, ".start");
        selectRange(br, "".length, br, "".length);
        const cursorAnchor = getCursorAnchor(wrapper, getCursorPosition(), keydown("Backspace"));

        mergeBlocksNew(wrapper, keydown("Backspace"));
        expectHtml(wrapper.innerHTML, `
            <p class="start"><br/></p>
        `);

        const cursorPosition = resolveCursorAnchor(wrapper, cursorAnchor);
        expectCursor(cursorPosition, getFirstChild(wrapper, "p"), 0, getLastChild(wrapper, "p"), 0);
    });
});

describe("Insert break", () => {
    test("Should divide paragraph at middle of text", () => {
        const wrapper = createWrapper(`
            <p class="start">first</p>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "fir".length, first, "fir".length);
        const cursorAnchor = getCursorAnchor(wrapper, getCursorPosition(), keydown("Enter"));

        mergeBlocksNew(wrapper, keydown("Enter"));
        expectHtml(wrapper.innerHTML, `
            <p class="start">fir</p><p>st</p>
        `);

        const cursorPosition = resolveCursorAnchor(wrapper, cursorAnchor);
        expectCursor(cursorPosition, getFirstChild(wrapper, "p + p"), "".length);
    });

    test("Should insert p before start of p", () => {
        const wrapper = createWrapper(`
            <p class="start">first</p>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "".length, first, "".length);
        const cursorAnchor = getCursorAnchor(wrapper, getCursorPosition(), keydown("Enter"));

        mergeBlocksNew(wrapper, keydown("Enter"));
        expectHtml(wrapper.innerHTML, `
            <p class="start"><br></p><p>first</p>
        `);

        const cursorPosition = resolveCursorAnchor(wrapper, cursorAnchor);
        expectCursor(cursorPosition, getFirstChild(wrapper, "p + p"), "".length);
    });

    test("Should insert p after end of p", () => {
        const wrapper = createWrapper(`
            <p class="start">first</p>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "first".length, first, "first".length);
        const cursorAnchor = getCursorAnchor(wrapper, getCursorPosition(), keydown("Enter"));

        mergeBlocksNew(wrapper, keydown("Enter"));
        expectHtml(wrapper.innerHTML, `
            <p class="start">first</p><p><br></p>
        `);

        const cursorPosition = resolveCursorAnchor(wrapper, cursorAnchor);
        expectCursor(cursorPosition, wrapper.querySelector("p + p br"), 0);
    });

    test("Should divide p between inline formatting", () => {
        const wrapper = createWrapper(`
            <p class="start">fir<em>st</em></p>
        `);

        const st = getFirstChild(wrapper, ".start em");
        selectRange(st, "s".length, st, "s".length);
        const cursorAnchor = getCursorAnchor(wrapper, getCursorPosition(), keydown("Enter"));

        mergeBlocksNew(wrapper, keydown("Enter"));
        expectHtml(wrapper.innerHTML, `
            <p class="start">fir<em>s</em></p><p><em>t</em></p>
        `);

        const cursorPosition = resolveCursorAnchor(wrapper, cursorAnchor);
        expectCursor(cursorPosition, getFirstChild(wrapper, "p + p em"), "".length);
    });

    test("Should not leave the emptied formatting behind when the line divides at its start", () => {
        const wrapper = createWrapper(`
            <p class="start">zero<strong>bold</strong></p>
        `);

        const bold = getFirstChild(wrapper, ".start strong");
        selectRange(bold, "".length, bold, "".length);
        const cursorAnchor = getCursorAnchor(wrapper, getCursorPosition(), keydown("Enter"));

        mergeBlocksNew(wrapper, keydown("Enter"));
        expectHtml(wrapper.innerHTML, `
            <p class="start">zero</p><p><strong>bold</strong></p>
        `);

        const cursorPosition = resolveCursorAnchor(wrapper, cursorAnchor);
        expectCursor(cursorPosition, getFirstChild(wrapper, "p + p strong"), "".length);
    });

    test("Should not leave an empty text node behind when the line divides at the start of one", () => {
        const wrapper = createWrapper(`
            <p class="start"><em>ze</em>ro</p>
        `);

        const ro = getLastChild(wrapper, ".start");
        selectRange(ro, "".length, ro, "".length);
        const cursorAnchor = getCursorAnchor(wrapper, getCursorPosition(), keydown("Enter"));

        mergeBlocksNew(wrapper, keydown("Enter"));
        expectHtml(wrapper.innerHTML, `
            <p class="start"><em>ze</em></p><p>ro</p>
        `);

        // The node the line was divided at is left holding nothing, and a node standing for no content is
        // not written back into either side. It shows in no markup, so it is counted instead.
        expect((wrapper.querySelector(".start") as HTMLElement).childNodes.length).toBe(1);

        const cursorPosition = resolveCursorAnchor(wrapper, cursorAnchor);
        expectCursor(cursorPosition, getFirstChild(wrapper, "p + p"), "".length);
    });

    test("Should keep the break whole on the side of the line it was written on", () => {
        const wrapper = createWrapper(`
            <p class="start">fir<br>st</p>
        `);

        const st = getLastChild(wrapper, ".start");
        selectRange(st, "".length, st, "".length);
        const cursorAnchor = getCursorAnchor(wrapper, getCursorPosition(), keydown("Enter"));

        mergeBlocksNew(wrapper, keydown("Enter"));
        expectHtml(wrapper.innerHTML, `
            <p class="start">fir<br></p><p>st</p>
        `);

        const cursorPosition = resolveCursorAnchor(wrapper, cursorAnchor);
        expectCursor(cursorPosition, getFirstChild(wrapper, "p + p"), "".length);
    });

    test("Should divide list item", () => {
        const wrapper = createWrapper(`
            <ul>
                <li class="start">first</li>
            </ul>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "fir".length, first, "fir".length);
        const cursorAnchor = getCursorAnchor(wrapper, getCursorPosition(), keydown("Enter"));

        mergeBlocksNew(wrapper, keydown("Enter"));
        expectHtml(wrapper.innerHTML, `
            <ul>
                <li class="start">fir</li>
                <li>st</li>
            </ul>
        `);

        const cursorPosition = resolveCursorAnchor(wrapper, cursorAnchor);
        expectCursor(cursorPosition, getFirstChild(wrapper, "li + li"), "".length);
    });

    test("Should insert empty list item", () => {
        const wrapper = createWrapper(`
            <ul>
                <li class="start">first</li>
            </ul>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "first".length, first, "first".length);
        const cursorAnchor = getCursorAnchor(wrapper, getCursorPosition(), keydown("Enter"));

        mergeBlocksNew(wrapper, keydown("Enter"));
        expectHtml(wrapper.innerHTML, `
            <ul>
                <li class="start">first</li>
                <li><br></li>
            </ul>
        `);

        const cursorPosition = resolveCursorAnchor(wrapper, cursorAnchor);
        expectCursor(cursorPosition, wrapper.querySelector("li + li br"), 0);
    });

    test("Should insert empty list item before the nested list", () => {
        const wrapper = createWrapper(`
            <ol>
                <li class="start">first
                    <ul>
                        <li>second</li>
                    </ul>
                </li>
            </ol>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "first".length, first, "first".length);
        const cursorAnchor = getCursorAnchor(wrapper, getCursorPosition(), keydown("Enter"));

        mergeBlocksNew(wrapper, keydown("Enter"));
        expectHtml(wrapper.innerHTML, `
            <ol>
                <li class="start">first</li>
                <li><br>
                    <ul>
                        <li>second</li>
                    </ul>
                </li>
            </ol>
        `);

        const cursorPosition = resolveCursorAnchor(wrapper, cursorAnchor);
        expectCursor(cursorPosition, wrapper.querySelector("li + li br"), 0);
    });

    test("Should divide list item and move the nested list to the divided part", () => {
        const wrapper = createWrapper(`
            <ol>
                <li class="start">first
                    <ul>
                        <li>second</li>
                    </ul>
                </li>
            </ol>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "fir".length, first, "fir".length);
        const cursorAnchor = getCursorAnchor(wrapper, getCursorPosition(), keydown("Enter"));

        mergeBlocksNew(wrapper, keydown("Enter"));
        expectHtml(wrapper.innerHTML, `
            <ol>
                <li class="start">fir</li>
                <li>st
                    <ul>
                        <li>second</li>
                    </ul>
                </li>
            </ol>
        `);

        const cursorPosition = resolveCursorAnchor(wrapper, cursorAnchor);
        expectCursor(cursorPosition, getFirstChild(wrapper, "li + li"), "".length);
    });

    test("Should keep the nested list when empty list item is inserted before", () => {
        const wrapper = createWrapper(`
            <ol>
                <li class="start">first
                    <ul>
                        <li>second</li>
                    </ul>
                </li>
            </ol>
        `);

        const first = getFirstChild(wrapper, ".start");
        selectRange(first, "".length, first, "".length);
        const cursorAnchor = getCursorAnchor(wrapper, getCursorPosition(), keydown("Enter"));

        mergeBlocksNew(wrapper, keydown("Enter"));
        expectHtml(wrapper.innerHTML, `
            <ol>
                <li class="start"><br></li>
                <li>first
                    <ul>
                        <li>second</li>
                    </ul>
                </li>
            </ol>
        `);

        const cursorPosition = resolveCursorAnchor(wrapper, cursorAnchor);
        expectCursor(cursorPosition, getFirstChild(wrapper, "li + li"), "".length);
    });

    test("Should insert the empty item on the level of the deeply nested one it follows", () => {
        const wrapper = createWrapper(`
            <ul>
                <li>zero
                    <ol>
                        <li>first
                            <ul>
                                <li class="start">second</li>
                            </ul>
                        </li>
                    </ol>
                </li>
            </ul>
        `);

        const second = getFirstChild(wrapper, ".start");
        selectRange(second, "second".length, second, "second".length);
        const cursorAnchor = getCursorAnchor(wrapper, getCursorPosition(), keydown("Enter"));

        mergeBlocksNew(wrapper, keydown("Enter"));
        expectHtml(wrapper.innerHTML, `
            <ul>
                <li>zero
                    <ol>
                        <li>first
                            <ul>
                                <li class="start">second</li>
                                <li><br></li>
                            </ul>
                        </li>
                    </ol>
                </li>
            </ul>
        `);

        const cursorPosition = resolveCursorAnchor(wrapper, cursorAnchor);
        expectCursor(cursorPosition, wrapper.querySelector("ul ul li + li br"), 0);
    });

});
