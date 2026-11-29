/*
 * Approved "Data Pipeline" processing illustration (PDF → gear → Excel).
 * Geometry, colors and motion are taken 1:1 from the approved reference SVG
 * (viewBox 360×190); colors live in local --dp-* properties and the motion in
 * the dp-* keyframes in styles/payroll/payroll-detail.css. Decorative only.
 */
const GEAR = "M176 76H184L186 82L192 85L198 82L204 88L201 94L201 101L204 107L198 113L192 110L186 113L184 120H176L174 113L168 110L162 113L156 107L159 101V94L156 88L162 82L168 85L174 82Z";

export function DataPipelineIllustration() {
  return (
    <svg className="dp-art" viewBox="0 0 360 190" aria-hidden="true" focusable="false">
      <circle className="dp-bg" cx="180" cy="98" r="79" />
      <circle className="dp-orbit" cx="180" cy="98" r="54" />
      <path className="dp-connector" d="M81 98H139M221 98H286" />

      <rect className="dp-pdf-back" x="25" y="44" width="62" height="91" rx="6" transform="rotate(-8 56 89)" />
      <path className="dp-pdf" d="M29 38H67L85 56V135H29Q23 135 23 129V44Q23 38 29 38" />
      <path className="dp-pdf-fold" d="M67 38V56H85" />
      <path className="dp-pdf-lines" d="M35 72H73M35 83H65M35 94H73" />
      <rect className="dp-label" x="34" y="110" width="40" height="17" rx="3" />
      <text className="dp-label-text" x="54" y="122" fontSize="10">PDF</text>

      <circle className="dp-packet dp-packet--1" cx="87" cy="98" r="3.5" />
      <circle className="dp-packet dp-packet--2" cx="87" cy="98" r="3.5" />
      <circle className="dp-packet dp-packet--3" cx="87" cy="98" r="3.5" />

      <circle className="dp-ring" cx="180" cy="98" r="40" />
      <circle className="dp-core" cx="180" cy="98" r="34" />
      <g className="dp-gear">
        <path d={GEAR} />
        <circle cx="180" cy="98" r="9" />
      </g>

      <circle className="dp-out dp-packet--1" cx="225" cy="98" r="3.5" />
      <circle className="dp-out dp-packet--2" cx="225" cy="98" r="3.5" />
      <circle className="dp-out dp-packet--3" cx="225" cy="98" r="3.5" />

      <g>
        <rect className="dp-sheet-back" x="281" y="45" width="55" height="73" rx="5" transform="rotate(10 308 82)" />
        <rect className="dp-sheet-mid" x="273" y="60" width="55" height="73" rx="5" transform="rotate(-9 300 97)" />
        <rect className="dp-sheet" x="282" y="69" width="55" height="78" rx="5" />
        <rect className="dp-label" x="289" y="76" width="41" height="18" rx="3" />
        <text className="dp-label-text" x="309" y="89" fontSize="9">XLSX</text>
        <path className="dp-grid" d="M290 102H329M290 112H329M290 122H329M303 99V133M316 99V133" />
      </g>

      <text className="dp-caption" x="54" y="167">Payroll</text>
      <text className="dp-caption" x="180" y="167">Processing</text>
      <text className="dp-caption" x="308" y="167">Excel</text>
    </svg>
  );
}
