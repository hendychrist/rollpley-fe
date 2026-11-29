import { Panel } from "@/components/base/panel";

/**
 * Shown only while a payroll run is actually processing (the caller decides
 * visibility from backend state). No progress percentage: the backend does not
 * report one. All motion is CSS in styles/payroll/payroll-detail.css (`.pc-*`)
 * and stops when this component unmounts.
 *
 * Accessibility: the card is a polite status region whose text never changes
 * while mounted, so it is announced once — not on every animation cycle or poll.
 */
export function ProcessingCard() {
  return (
    <Panel className="processing-card" role="status">
      <svg className="pc-art" viewBox="0 14 160 136" width="120" height="102" aria-hidden="true" focusable="false">
        <defs>
          {/* Scan stays inside the page outline; single instance on the page, so static ids are safe. */}
          <clipPath id="pc-doc-clip">
            <path d="M58 26H94L112 44V104a6 6 0 0 1-6 6H58a6 6 0 0 1-6-6V32a6 6 0 0 1 6-6Z" />
          </clipPath>
          <linearGradient id="pc-scan-band" x1="0" y1="0" x2="0" y2="1">
            <stop className="pc-band-start" offset="0" />
            <stop className="pc-band-end" offset="1" />
          </linearGradient>
        </defs>
        <circle className="pc-bg" cx="80" cy="78" r="56" />
        <circle className="pc-accent" cx="130" cy="34" r="5" />
        <circle className="pc-accent pc-accent--small" cx="28" cy="58" r="3.5" />
        <rect className="pc-sheet" x="46" y="31" width="58" height="78" rx="7" transform="rotate(-6 75 70)" />
        <path className="pc-doc" d="M58 26H94L112 44V104a6 6 0 0 1-6 6H58a6 6 0 0 1-6-6V32a6 6 0 0 1 6-6Z" />
        <rect className="pc-line" x="61" y="52" width="32" height="4" rx="2" />
        <rect className="pc-line" x="61" y="62" width="42" height="4" rx="2" />
        <rect className="pc-line" x="61" y="72" width="36" height="4" rx="2" />
        <rect className="pc-label" x="61" y="86" width="27" height="13" rx="4" />
        <text className="pc-label-text" x="74.5" y="95.5" textAnchor="middle">PDF</text>
        <g clipPath="url(#pc-doc-clip)">
          {/* Band trails the line; the whole group travels down and back. The document stays static. */}
          <g className="pc-scan">
            <rect x="50" y="24" width="64" height="14" fill="url(#pc-scan-band)" />
            <rect className="pc-scan-line" x="50" y="37" width="64" height="2" rx="1" />
          </g>
        </g>
        <path className="pc-fold" d="M94 26V39a5 5 0 0 0 5 5H112Z" />
      </svg>
      <h2>Memproses payroll</h2>
      <p>Sistem sedang membaca dokumen payroll dan mencocokkan data karyawan.</p>
      <span className="pc-dots" aria-hidden="true"><i /><i /><i /></span>
      <small className="pc-note">Halaman diperbarui secara otomatis.</small>
    </Panel>
  );
}
