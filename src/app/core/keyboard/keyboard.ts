import {isSpecialKey} from "@/core/keyboard/util/keyboard-util";
import {Command} from "@/core/command/type/command";
import {Normalizer} from "@/core/normalize/normalize";

export function handleKeyboardEvent(contentEditable: HTMLElement, command: Command) {
    const event = command.event;
    if (!(event instanceof KeyboardEvent)) {
        throw Error("Event should be KeyboardEvent");
    }

    if (isSpecialKey(event)) {
        return;
    }

    const normalizer = new Normalizer(contentEditable);

    event.preventDefault();

    const pressedKey = event.key;
    const isShiftKey = event.shiftKey;

    if (pressedKey === "Backspace") {
        return normalizer.backspaceEnsureEditorContent();
    }

    if (pressedKey === "Delete") {
        return normalizer.deleteEnsureEditorContent();
    }

}
