/**
 * TypeScript's CommonJS emit downlevels `await import(...)` into
 * `Promise.resolve().then(() => require(...))` (verify with
 * `tsc --module commonjs`). That defeats the point of a dynamic import for
 * a pure-ESM package: `require()` of an ESM module only works on Node
 * 22.12+, not the `engines.node >= 20` this repo declares.
 *
 * `new Function("specifier", "return import(specifier);")` builds the
 * import call outside TypeScript's static analysis, so tsc has nothing to
 * downlevel — the emitted call is a genuine native dynamic `import()`
 * regardless of `module` target. This is what Rules.md §1.2 means by
 * "런타임 값은 async provider 안에서 동적으로" (`await import()`).
 */
const nativeDynamicImport = new Function(
  "specifier",
  "return import(specifier);",
) as (specifier: string) => Promise<unknown>;

export async function importEsm<T>(specifier: string): Promise<T> {
  return (await nativeDynamicImport(specifier)) as T;
}
