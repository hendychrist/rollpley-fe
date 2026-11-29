// Self-hosted dotLottie WASM renderer, shared by every Lottie consumer so the
// runtime is configured with one URL and the binary is fetched once.
// Must match the installed @lottiefiles/dotlottie-web version; see
// public/vendor/dotlottie-web/<version>/README.md before upgrading.
export const DOTLOTTIE_WASM_URL = "/vendor/dotlottie-web/0.83.2/dotlottie-player.wasm";
