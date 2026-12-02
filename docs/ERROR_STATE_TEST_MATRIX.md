# Error-state test matrix

This matrix separates source-level verification from tests that require an authenticated API and an authorized synthetic dataset. `BaseErrorState` always exposes a sanitized diagnostic with the available method, endpoint, status, code, request ID, timestamp, backend message/error, and meta. Financial mutations are not automatically retried.

| Trigger or mocked response | Expected visible title and action | Preserve state | Retry | Result |
|---|---|---:|---:|---|
| HTTP 400 | “The request could not be processed”; correct inputs | Yes | No | PASS — centralized mapping and upload validation inspected |
| HTTP 401 | “Your session has expired”; sign in again | Yes where mounted | No; guarded redirect | PASS — transport and direct upload/download paths inspected; live auth BLOCKED |
| HTTP 402 | “The server rejected this request”; contact administrator; explicitly no frontend billing flow | Yes | No | PASS — fallback mapping only; backend does not currently document 402 |
| HTTP 403 | “You do not have permission”; contact administrator without logout | Yes | No | PASS — mapping/transport inspected; live role test BLOCKED |
| HTTP 404 | “The requested data was not found”; refresh latest state | Yes | Safe read only | PASS — mapping inspected; live test BLOCKED |
| HTTP 409 | “The data changed before this action completed”; refresh before another decision | Yes | Safe read only | PASS — mapping inspected; concurrent-admin E2E BLOCKED |
| HTTP 413 | “The selected file is too large”; select a smaller file | Selected file remains visible | No | PASS — client and server mapping paths inspected |
| HTTP 415 | “The file type is not supported”; select supported format | Selected file remains visible | No | PASS — client and server mapping paths inspected |
| HTTP 422 / reconciliation blocker | “A business rule blocks this action”; correct related data; exact backend blockers remain visible | Yes | No | PASS — mapping and reconciliation rendering inspected; live blocker E2E BLOCKED |
| HTTP 429 | “Too many requests were sent”; wait | Yes | Safe read only | PASS — mapping inspected; live throttling test BLOCKED |
| HTTP 500 / 502 / 503 | Server/service unavailable; keep inputs and retry later | Yes | Safe read only | PASS — mapping inspected; live fault injection BLOCKED |
| HTTP 504 / RTK timeout | Server/request timed out; check server state before mutation retry | Yes | Safe read only | PASS — 60-second transport timeout and uncertain-mutation guard inspected |
| Offline / fetch failure / connection refused | Offline or server unreachable; reconnect/check API | Yes | Safe read only | PASS — browser and transport paths inspected; browser manual test BLOCKED |
| Malformed or non-JSON response | “The server returned an unreadable response”; contact support | Yes | No for mutations | PASS — RTK, upload, and download guards inspected |
| Invalid PDF / missing period / missing unit | Correct the specific input; no request sent | File and form fields | No | PASS — validation paths inspected |
| Upload progress / interruption | Real loaded/total bytes; interrupted upload warning | File and fields | Manual resubmit | PASS — XHR progress/abort/timeout paths inspected; real upload BLOCKED |
| Processing polling failure | Request error is distinct from processing state | Batch remains loaded | Safe polling read | PASS — rendering inspected; live polling fault BLOCKED |
| Backend processing status `failed` | “Payroll processing failed”; inspect actual backend code | Batch remains loaded | Manual after review | PASS — status rendering inspected; live processing BLOCKED |
| Candidate/evidence query failure | Error state, never “no candidates/accounts/aliases” | Review inputs | Safe read only | PASS — query branches inspected; live review E2E BLOCKED |
| Finalization timeout or 5xx | Uncertain mutation warning; inspect latest batch before resubmitting | Entire batch | No blind retry | PASS — transport policy inspected; live finalization BLOCKED |
| Export unavailable | True empty state with create-export action/context | Batch | N/A | PASS — empty-state branch inspected |
| Export generation failure | Typed inline error with diagnostic | Batch | No blind retry | PASS — mutation path inspected; live export BLOCKED |
| Download returns JSON/HTML | Unreadable-response error; never save as workbook | Batch | Safe read after review | PASS — content-type guard inspected; live download BLOCKED |
| Keyboard navigation / screen reader | Native controls; alert/status live regions; collapsible details | N/A | N/A | BLOCKED — requires manual browser + assistive-technology pass |
| Mobile responsiveness | Error details and layouts remain readable at narrow widths | N/A | N/A | BLOCKED — CSS source inspected; manual device/browser pass required |

## Manual fault-injection rule

Use a local proxy, browser request override, or non-production API instance. Never add production-visible demo buttons and never run these cases against real payroll or the 414-row master import.

## Employee detail notifications

The employee-list copy applies to the exact employee-list GET pathname after accounting for the API prefix, query string, and trailing slash. Employee detail and supporting query errors use inline feedback. Account create/correction, identity update, and employment-status update each dispatch one notification after the mutation settles. Verification and alias mutations retain their inline feedback.

The protected layout mounts one fixed notification viewport. The surface morphs in over 420 ms and out over 350 ms using `cubic-bezier(0.22, 1, 0.36, 1)`. Reduced motion uses a 120 ms fade. The reading timer starts after entry. Error, success, and warning default to 8, 4.5, and 7 seconds respectively. Hover, focus, and expanded diagnostics pause the remaining time. Errors longer than 240 characters stay visible until dismissed or until a queued result starts their 15-second reading timer.

One notification is visible and up to five wait in order. A full queue evicts its oldest pending non-error first. If only errors are pending, additional errors are counted in a summary at the tail and additional non-errors are dropped. Manual and timed dismissal both complete the exit animation before the next notification appears.

| Browser scenario | Expected result |
|---|---|
| Four supported mutations resolve successfully | One operation-specific success after the API response. Existing resets and invalidation still apply. |
| 400, 403, 409, 422 with safe, absent, or unsafe backend text | One error toast with safe plain text and collapsed diagnostics. Form and scroll position stay in place. |
| Network failure or timeout | Unconfirmed outcome and a prompt to check stored data before retrying. No automatic retry. |
| Rapid clicks and subsequent independent attempts | One pending request per operation. A later attempt produces its own feedback. |
| Desktop, mobile, keyboard, reduced motion, and consecutive results | Fixed overlay, wrapping text, no document shift, one live announcement, pause/resume, and bounded queue. |
| Inline query failure, with details open | Inline diagnostics and retry where applicable. A scoped 16 px gap separates the error from the cards. |
| Blank end date and reversed range in create and correction | Blank dates serialize to `null`. Native validation uses the entered start date or the persisted start for corrections. A create with no start date uses the backend date for validation. |

### Final bank account contract

Only bank and account number are required in the form. Account numbers stay as text and are submitted as entered. The backend normalizes ASCII digits with periods, hyphens, or whitespace while retaining leading zeros. Holder is optional, and a blank holder is displayed as a dash in the account list.

Both create and correction send all six fields. Blank dates are sent as `null`. For create, the database resolves a blank start to its current date. For correction, a blank start preserves the stored date and a blank end clears the stored end date. Prefilled fields and the explicit primary checkbox retain their existing values unless changed. Responses keep a string holder and start date, a nullable end date, and a masked account number.

| Manual integration scenario | Expected result |
|---|---|
| Create with bank and a formatted account number only | 201 and one success toast. Backend resolves the start, leaves the end open, and returns an unverified account with a masked number. |
| Try periods, hyphens, whitespace, leading zeros, unsupported characters, and missing required fields | Supported input is forwarded as text. Unsupported input is rejected by the API with one error toast. Browser blocks missing required fields. |
| Create with start only, end only, or both dates | Valid data is accepted. With start blank, an end before the effective backend start is rejected by the API. An explicit reversed range is blocked by the form. |
| Correct and clear holder, start, and end | Holder becomes empty, start is preserved, end is cleared, and primary state stays as selected. The full account number must be re-entered. Verification resets on successful correction. |
| Correct with a new start date or with no entered start and an earlier end | A valid new start is saved. Clearing start keeps the persisted date as the minimum allowed end. |
| Notification and query regression | One result toast for an account mutation, input and scroll preserved on failure, unknown outcome shown for network loss, no automatic retry. Query errors remain inline. Check desktop, mobile, reduced motion, and manual dismissal. |

Phase 3 browser scenarios and screenshots are left for manual verification. Use a freshly built backend and an isolated database with synthetic records.

Executed for Phase 3: `go test -count=1 -v ./modules/bank/...` compiled the current backend source and passed against disposable local PostgreSQL, including `TestLocalAccountPersistence`. It verified minimal create, server-resolved dates, masked reads, rejected effective date ranges, primary uniqueness, verification reset, preserving a cleared start date, and clearing the holder and end date. Handler tests also covered formatted and invalid numbers, leading zeros, optional holder, and date combinations. The suite ran in-process, so it did not exercise the frontend against a standalone backend server. Browser notification behavior, the form-to-API round trip, and screenshots remain pending manual verification.

## Final release hardening

| Scenario | Implemented behavior |
|---|---|
| Mutation succeeds through `.unwrap()` | One success toast. An account form closes only after its own successful save. |
| Structured HTTP 400 or 409 rejection | Operation-specific error toast. An exact public message paired with the expected backend code is shown in plain text. Unknown messages or mismatched codes use existing safe fallback copy. |
| Unreadable 200/201, redirects, timeouts, network loss, or ambiguous server responses | Operation-specific warning. An unreadable response keeps the original HTTP status and `PARSING_ERROR` code for diagnostics. Raw response text and details are excluded. The client performs no automatic mutation retry. |
| Add, correct, or close account form while saving | The existing operation lock prevents form switches and duplicate submission. A failed save preserves the form. |
| Account creation outcome unconfirmed | Save remains disabled in the open detail view. Refresh the account list, then acknowledge that it was checked before Save is enabled. A failed refresh keeps the lock. A masked list cannot conclusively identify the original write. Reloading or leaving the page resets this local state. |
| Dismiss while entering or exiting | Early dismiss waits for entry to finish and then starts exit without a reading interval. Repeated dismisses are idempotent. When possible, focus returns to the previously focused element only if focus was still inside the removed toast. |
| Hover, focus, expanded details, or pending queue changes | These can affect reading time. Animation fallback has its own effect, so these changes do not restart it. Completion events and fallback share one completion path. |

Synthetic checks executed in memory covered allowed public messages, mismatched or unknown messages, redaction, preserved diagnostic fields, HTTP rejection versus uncertain outcomes, account submit and switching guards, refresh failure and success, review acknowledgement, and confirmed save. Notification lifecycle checks exercised early and repeated dismissal, fallback independence from hover and queue changes, reduced-motion timers, and reading-time pause and resume. No browser was started for hardening. Visual animation continuity, focus restoration in the browser, screen-reader behavior, and the authenticated form-to-API round trip remain manual verification items.
