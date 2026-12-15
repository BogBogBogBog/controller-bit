/*
 * Onboarding (W7) + theme (W1) + portrait hint plumbing.
 * Pure state helpers exported for tests; DOM wiring in init().
 */

const ONBOARD_KEY = "onboardingDone";
const THEME_KEY = "themeMode";

export const ONBOARD_STEPS = [
    {
        title: "Meet controller-bit",
        body: "A wireless remote for your micro:bit. Drive it with the on-screen controls, a real controller, or your keyboard.",
    },
    {
        title: "Bluetooth, one permission",
        body: "Needs Web Bluetooth. Chrome and Edge have it; on iPhone open this page in the free Bluefy browser.",
    },
    {
        title: "Connect and drive",
        body: "Pick your micro:bit, then every press goes straight to it. Buttons show a readable name with the MakeCode letter beneath — remap any of it in Settings.",
    },
];

export function onboardingSeen() {
    try { return localStorage.getItem(ONBOARD_KEY) === "true"; }
    catch (e) { return true; } // no storage: never nag
}

export function markOnboardingDone() {
    try { localStorage.setItem(ONBOARD_KEY, "true"); } catch (e) { /* ignore */ }
}

/** Resolve the effective theme from the stored mode (auto|light|dark). */
export function effectiveTheme(mode, systemPrefersDark) {
    const m = (mode === "light" || mode === "dark") ? mode : "auto";
    if (m === "auto") { return systemPrefersDark ? "dark" : "light"; }
    return m;
}

export function getThemeMode() {
    try {
        const v = localStorage.getItem(THEME_KEY);
        return (v === "light" || v === "dark") ? v : "auto";
    } catch (e) { return "auto"; }
}

export function setThemeMode(mode) {
    try { localStorage.setItem(THEME_KEY, mode); } catch (e) { /* ignore */ }
}

const PALETTE_KEY = "themePalette";
export const PALETTES = ["mono", "strict", "graphite"];

/**
 * The colour palette, independent of the light/dark mode.
 * Anything unrecognised, including corrupt storage, normalises to "mono" —
 * mono is the v2.6.0 default (same policy as getThemeMode above).
 */
export function getPalette() {
    try {
        const v = localStorage.getItem(PALETTE_KEY);
        return PALETTES.includes(v) ? v : "mono";
    } catch (e) { return "mono"; }
}

export function setPalette(palette) {
    try { localStorage.setItem(PALETTE_KEY, palette); } catch (e) { /* ignore */ }
}

/**
 * Wire onboarding + theme + helper card to the DOM. Idempotent.
 * deps: {document, showConnect()}
 */
export function initShell(deps) {
    const { document } = deps;

    /* ---- theme ---- */
    const media = matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
        document.documentElement.setAttribute("data-theme", effectiveTheme(getThemeMode(), media.matches));
        document.documentElement.setAttribute("data-palette", getPalette());
        /* the canvas caches its colour palette for performance (measured:
         * getComputedStyle per element per frame was a jank source) */
        document.dispatchEvent(new CustomEvent("controller-bit:theme"));
    };
    applyTheme();
    try {
        media.addEventListener("change", applyTheme);
    } catch (e) {
        try { media.addListener(applyTheme); } catch (e2) { /* very old */ }
    }
    /* getThemeMode normalises corrupt values to auto (FIX.md #13) */
    const activeMode = getThemeMode();
    for (const chip of document.querySelectorAll(".theme-chip")) {
        chip.classList.toggle("on", chip.dataset.mode === activeMode);
        chip.addEventListener("click", () => {
            setThemeMode(chip.dataset.mode);
            applyTheme();
            for (const c of document.querySelectorAll(".theme-chip")) {
                c.classList.toggle("on", c.dataset.mode === chip.dataset.mode);
            }
        });
    }

    /* palette chips: a separate axis from the mode chips above */
    const activePalette = getPalette();
    for (const chip of document.querySelectorAll(".palette-chip")) {
        chip.classList.toggle("on", chip.dataset.palette === activePalette);
        chip.addEventListener("click", () => {
            setPalette(chip.dataset.palette);
            applyTheme();
            for (const c of document.querySelectorAll(".palette-chip")) {
                c.classList.toggle("on", c.dataset.palette === chip.dataset.palette);
            }
        });
    }

    /* ---- onboarding ---- */
    const overlay = document.getElementById("onboarding");
    if (!overlay) { return; }
    let step = 0;
    const render = () => {
        const s = ONBOARD_STEPS[step];
        overlay.querySelector("h2").textContent = s.title;
        overlay.querySelector("p").textContent = s.body;
        const dots = overlay.querySelectorAll(".onboard-dots span");
        dots.forEach((d, i) => d.classList.toggle("on", i <= step));
        overlay.querySelector("#onboard-next").textContent = step === ONBOARD_STEPS.length - 1 ? "Get started" : "Next";
        // the face lives in step 1 only
        overlay.querySelector(".face-slot").style.display = step === 0 ? "flex" : "none";
    };
    if (!onboardingSeen()) {
        overlay.classList.add("shown");
        render();
    }
    overlay.querySelector("#onboard-next").addEventListener("click", () => {
        if (step < ONBOARD_STEPS.length - 1) { step++; render(); }
        else { overlay.classList.remove("shown"); markOnboardingDone(); }
    });
    overlay.querySelector("#onboard-skip").addEventListener("click", () => {
        overlay.classList.remove("shown");
        markOnboardingDone();
    });
}
