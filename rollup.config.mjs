// Bundles the tsc output (dist/esm) for the non-ESM consumers.
export default [
  {
    // Capacitor: IIFE for script-tag usage and CJS for require().
    input: 'dist/esm/index.js',
    output: [
      {
        file: 'dist/plugin.js',
        format: 'iife',
        name: 'capacitorWS1Sdk',
        globals: { '@capacitor/core': 'capacitorExports' },
        sourcemap: true,
        inlineDynamicImports: true,
      },
      {
        file: 'dist/plugin.cjs.js',
        format: 'cjs',
        sourcemap: true,
        inlineDynamicImports: true,
      },
      {
        // Node's ESM loader (SSR, scripts): dist/esm has extensionless imports for bundlers.
        file: 'dist/plugin.mjs',
        format: 'es',
        sourcemap: true,
        inlineDynamicImports: true,
      },
    ],
    external: ['@capacitor/core'],
  },
  {
    // `@lucidaquarian/ws1-sdk-hybrid/cordova` for require() and for Node's ESM loader.
    input: 'dist/esm/cordova/index.js',
    output: [
      { file: 'dist/cordova/index.cjs', format: 'cjs', sourcemap: true },
      { file: 'dist/cordova/index.mjs', format: 'es', sourcemap: true },
    ],
  },
  {
    // Cordova: loaded through plugin.xml <js-module>, which wraps the file in
    // cordova.define(), so it must be CommonJS and must not import Capacitor.
    input: 'dist/esm/cordova/entry.js',
    output: {
      file: 'dist/cordova/ws1sdk.js',
      format: 'cjs',
      exports: 'default',
    },
    external: () => false,
  },
  {
    // Cordova: window.plugins.airwatch compatibility layer (second <js-module>).
    // It obtains the WS1Sdk instance with cordova's require(), not by bundling it.
    input: 'dist/esm/cordova/compat-entry.js',
    output: {
      file: 'dist/cordova/airwatch-compat.js',
      format: 'cjs',
      exports: 'default',
    },
    external: () => false,
  },
];
