export type UploadIllustrationState = "idle" | "dragging" | "selected" | "uploading";

/**
 * Decorative floating-PDF illustration for the payroll dropzone.
 *
 * Pure inline SVG; every motion is CSS (styles/master-import/features.css,
 * `.upload-art`). Transforms are split across nested groups so they never
 * overwrite each other:
 *   .ua-parallax-*  scroll-driven parallax (progressive enhancement)
 *   .ua-lift        hover / focus / drag elevation (transition)
 *   .ua-float       one introductory float cycle (keyframes)
 * `state` only mirrors existing upload state; it never drives behavior.
 */
export function UploadIllustration({ state }: { state: UploadIllustrationState }) {
  return (
    <svg
      className="upload-art"
      data-state={state}
      viewBox="0 16 160 136"
      width="120"
      height="102"
      aria-hidden="true"
      focusable="false"
    >
      <g className="ua-parallax-bg">
        <circle className="ua-bg" cx="80" cy="76" r="58" />
        <circle className="ua-accent" cx="130" cy="30" r="5.5" />
        <circle className="ua-accent ua-accent--small" cx="27" cy="56" r="3.5" />
        <circle className="ua-accent ua-accent--small" cx="138" cy="96" r="2.5" />
      </g>
      <ellipse className="ua-shadow" cx="82" cy="144" rx="34" ry="5" />
      <g className="ua-parallax-doc">
        <g className="ua-lift">
          <g className="ua-float">
            {/* Two layered sheets behind the document */}
            <rect className="ua-sheet ua-sheet--back" x="44" y="34" width="58" height="78" rx="7" transform="rotate(-11 73 73)" />
            <rect className="ua-sheet ua-sheet--mid" x="47" y="31" width="58" height="78" rx="7" transform="rotate(-5 76 70)" />
            {/* Main document with folded corner */}
            <path className="ua-doc" d="M58 26H94L112 44V104a6 6 0 0 1-6 6H58a6 6 0 0 1-6-6V32a6 6 0 0 1 6-6Z" />
            <path className="ua-fold" d="M94 26V39a5 5 0 0 0 5 5H112Z" />
            <rect className="ua-line" x="61" y="52" width="32" height="4" rx="2" />
            <rect className="ua-line" x="61" y="62" width="42" height="4" rx="2" />
            <rect className="ua-line" x="61" y="72" width="36" height="4" rx="2" />
            <rect className="ua-label" x="61" y="86" width="27" height="13" rx="4" />
            <text className="ua-label-text" x="74.5" y="95.5" textAnchor="middle">PDF</text>
            {/* Upload badge: arrow (idle/drag/upload) cross-fades to a check (valid file) */}
            <g className="ua-badge">
              <circle className="ua-pulse" cx="110" cy="108" r="17" />
              <circle className="ua-badge-circle" cx="110" cy="108" r="17" />
              <path className="ua-arrow" d="M110 116V100M103 107l7-7 7 7" />
              <path className="ua-check" d="M102.5 108.5l5 5 10-10" />
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}
