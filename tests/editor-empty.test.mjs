/*
 * Layout editor: the "never leave an empty layout" guard.
 *
 * editor-remove is documented to refuse the removal that would empty the
 * layout (main.js: `if (count <= 1) { return; } // never leave an empty
 * layout`). The count it tests was
 *
 *     Object.keys(over).length + gamepad.registeredElements.length
 *
 * where `over` is the stored override map for this orientation. That map
 * also holds the {removed:true} entries the guard itself has just written,
 * plus any "add:" rows that are ALREADY counted in registeredElements — so
 * the number it compares grows as you remove controls instead of shrinking.
 *
 * Net effect: remove every control you like. Each click is allowed, the
 * canvas empties, and the guard never fires. The layout is left with nothing
 * to press, which for a remote-control app means nothing to send.
 *
 * The assertion is on what the USER ends up with: at least one control still
 * on the canvas after removing as many as the UI will let you remove.
 */
import "./helpers/dom-stub.mjs";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
register(pathToFileURL("./tests/helpers/resolve-shim.mjs"));
import { test } from "node:test";
import assert from "node:assert/strict";
import { boot, wait } from "./helpers/harness.mjs";

/**
 * Enter the editor and select a control by tapping its on-screen position.
 * The canvas is repainted first: hit-testing walks the Path2D shapes from the
 * last draw, so a stale canvas would hit the wrong control (or nothing).
 */
async function tapControl(window, id) {
    const gp = window.gamepad;
    const canvas = gp.stage.canvas;
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 400 });
    gp.stage.drawElements();
    await wait(20);

    const el = gp.registeredElements.find((e) => e.id === id);
    if (!el) { return false; }
    const ctx = { canvas: { width: canvas.width, height: canvas.height } };
    const x = el.getX(ctx);
    const y = el.getY(ctx);
    const ev = new window.MouseEvent("pointerdown", {
        clientX: x, clientY: y, bubbles: true, cancelable: true,
    });
    ev.pointerId = 1;
    canvas.dispatchEvent(ev);
    return true;
}

test("EDITOR: removing every control is refused - the layout is never emptied", async () => {
    const { window, document } = await boot({});
    const gp = window.gamepad;

    /* layout 4 has five controls: stick, 1, 2, 3, 4 */
    gp.setGamepadLayout("4");
    await wait(120);
    const start = gp.registeredElements.length;
    assert.equal(start, 5, `layout 4 should start with 5 controls, got ${start}`);

    document.getElementById("btn_edit_layout").click();
    assert.ok(gp.editMode, "edit mode did not engage");

    /* Remove every control, tapping each one first. The guard must stop us
     * before the canvas is bare. */
    const ids = ["3", "4", "1", "2", "stick"];
    for (const id of ids) {
        if (!(await tapControl(window, id))) { continue; }
        document.getElementById("editor-remove").click();
        await wait(10);
    }

    const left = gp.registeredElements.length;
    process.stdout.write(`\n[EDITOR] after removing all 5: ${left} control(s) left`
        + ` [${gp.registeredElements.map((e) => e.id).join(",")}]\n`);
    process.stdout.write(`[EDITOR] stored: ${window.localStorage.getItem("layoutCustom")}\n`);

    assert.ok(left >= 1,
        `the layout was emptied - ${start} controls removed, nothing left to press. `
        + `The "never leave an empty layout" guard counted stale overrides instead of `
        + `the controls actually on the canvas.`);

    document.getElementById("editor-done").click();
});

test("EDITOR: a control can still be removed when others remain", async () => {
    const { window, document } = await boot({});
    const gp = window.gamepad;

    gp.setGamepadLayout("4");
    await wait(120);
    const start = gp.registeredElements.length;

    document.getElementById("btn_edit_layout").click();

    /* one removal on a full layout must still work - the guard must not
     * over-fire and make the editor read-only */
    assert.ok(await tapControl(window, "3"), "could not select control 3");
    document.getElementById("editor-remove").click();
    await wait(10);

    assert.equal(gp.registeredElements.length, start - 1,
        "removing one control from a full layout was wrongly refused");
    assert.ok(!gp.registeredElements.some((e) => e.id === "3"), "control 3 is still on the canvas");

    document.getElementById("editor-done").click();
});

setTimeout(() => process.exit(0), 45000);
