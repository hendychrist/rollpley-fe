# Self-hosted dotLottie WASM renderer

`dotlottie-player.wasm` is a byte-identical copy of
`@lottiefiles/dotlottie-web@0.83.2/dist/dotlottie-player.wasm`, which comes in
through `@lottiefiles/dotlottie-react@0.22.3`. It is served from the app's own
origin, so the runtime never contacts jsDelivr or unpkg. A custom WASM URL
disables the runtime's CDN backup URL.

- sha256: 70c460be2e3723737823562727526eda36d4f115b947d0c24a11715951d752f8
- License: MIT (see `LICENSE`, copied from the package)
- Used by: `constants/animations.ts` (`DOTLOTTIE_WASM_URL`), shared by every Lottie component

## When the runtime version changes

The WASM binary must match the JavaScript runtime exactly. Whenever
`@lottiefiles/dotlottie-web` changes version (for example after upgrading
`@lottiefiles/dotlottie-react`):

1. Check the installed version:
   `grep '"version"' node_modules/.pnpm/@lottiefiles+dotlottie-web@*/node_modules/@lottiefiles/dotlottie-web/package.json`
2. Copy its `dist/dotlottie-player.wasm` and `LICENSE` to
   `public/vendor/dotlottie-web/<new-version>/`.
3. Update `DOTLOTTIE_WASM_URL` in `constants/animations.ts`.
4. Remove the old version folder.
