/*
 * Test-only ESM resolve hook: rewrites the extensionless './notification'
 * import in uBit.js to './notification.js' (esbuild resolves it at build
 * time; raw Node needs this shim in tests).
 * PLAN DEFECT PATCH for §8.1 — authorised deviation, see tests header.
 */
export async function resolve(specifier, context, next) {
    if (specifier === "./notification" || specifier.endsWith("/notification")) {
        return next(specifier + ".js", context);
    }
    return next(specifier, context);
}
