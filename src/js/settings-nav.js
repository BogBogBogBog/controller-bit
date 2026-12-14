/*
 * Settings two-pane navigation (v2.6.0).
 *
 * Six topics, one visible at a time, so a user can always see which part of
 * Settings they are in. The old single scrolling column made the sections hard
 * to tell apart - that was the reported problem, so this module is the fix and
 * nothing more: no routing, no persistence, no animation framework.
 *
 * `data-active-topic` on the dialog is the state; `.settings-nav button` are the
 * controls; `.settings-section[data-topic]` are the panes.
 */

export const TOPICS = ["connection", "layout", "controls", "bindings", "appearance", "multi"];

export const DEFAULT_TOPIC = "connection";

/** Normalise anything unrecognised to the default topic. */
export function normaliseTopic(id) {
    return TOPICS.includes(id) ? id : DEFAULT_TOPIC;
}

/**
 * Wire the nav. Idempotent, and a no-op on markup that has no nav, so the tests
 * that boot an older page shape do not explode.
 */
export function initSettingsNav(document) {
    const dialog = document.querySelector(".settings-dialog");
    if (!dialog) { return null; }

    const buttons = Array.from(dialog.querySelectorAll(".settings-nav button[data-topic]"));
    const panes = Array.from(dialog.querySelectorAll(".settings-section[data-topic]"));
    if (!buttons.length || !panes.length) { return null; }

    function show(topicId) {
        const topic = normaliseTopic(topicId);
        dialog.setAttribute("data-active-topic", topic);
        /* notify: panes that render lazily (the Bindings target line) need a
         * chance to refresh when they become visible. */
        document.dispatchEvent(new CustomEvent("controller-bit:topic", { detail: topic }));
        for (const btn of buttons) {
            const on = btn.dataset.topic === topic;
            btn.classList.toggle("on", on);
            /* role=tab needs aria-selected, not just a class */
            btn.setAttribute("aria-selected", on ? "true" : "false");
            btn.setAttribute("tabindex", on ? "0" : "-1");
        }
        for (const pane of panes) {
            pane.hidden = pane.dataset.topic !== topic;
        }
        return topic;
    }

    for (const btn of buttons) {
        btn.addEventListener("click", () => show(btn.dataset.topic));
        /* arrow keys move between tabs, per the tablist pattern */
        btn.addEventListener("keydown", (e) => {
            const i = buttons.indexOf(btn);
            let next = null;
            if (e.key === "ArrowDown" || e.key === "ArrowRight") { next = buttons[(i + 1) % buttons.length]; }
            if (e.key === "ArrowUp" || e.key === "ArrowLeft") { next = buttons[(i - 1 + buttons.length) % buttons.length]; }
            if (!next) { return; }
            e.preventDefault();
            show(next.dataset.topic);
            next.focus();
        });
    }

    show(dialog.getAttribute("data-active-topic") || DEFAULT_TOPIC);
    return { show, topics: buttons.map((b) => b.dataset.topic) };
}
