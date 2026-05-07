# Automated Technical Submittal Generator — PRD

## Original Problem Statement
Build an automated technical submittal generator using the supplied Winthrop/Whitewater UV-unit submittal PDF as a reference. The app must:
- Accept the first 4 pages as the **Consultant Cover Sheet** (PDF upload)
- Accept the next 3 pages as the **WWG Cover Sheet** (PDF upload)
- Use the structure of Page 7 (Sections 1–8) as the question structure for the rest of the document
- Allow uploading 2 logos to replace the Winthrop and Whitewater logos in the page header
- Section 2 Comment Tracker = brief text + structured table
- Section 3 = brief text + compliance review PDF after the cover page
- Section 4 = brief text (deviations summary)
- Section 5 = brief text + optional IFC layout PDF
- Section 6 = brief text + datasheets PDF after cover page
- Section 7 = brief text + drawings PDF after cover page
- Section 8 (Certifications) = brief text + certifications PDF after cover page
- Final “Generate Technical Submittal PDF (A4)” button to compile a single A4 PDF

## User Choices
- No authentication (single-user, public)
- No persistence (generate-and-download only)
- Logos overlaid on **every** page header
- Comment Tracker as a **structured table** (#, Comment, Response, Status)
- Clean engineering / Swiss / high-contrast professional look

## Architecture
- **Frontend**: React (CRA), Tailwind, lucide-react, sonner. Multi-step wizard (left vertical stepper + right form pane). All uploaded files held in browser state (no upload-then-confirm round-trip).
- **Backend**: FastAPI single endpoint `POST /api/generate-submittal` accepts multipart form (`payload` JSON + 9 optional file fields). Uses `reportlab` to render section covers, intro/comment-tracker/deviations text pages; `pypdf` to merge the uploaded PDFs and overlay a generated header (with the two uploaded logos + project metadata) on every page; returns the assembled A4 PDF as a streaming download.
- **No DB / no auth.**

## What's Been Implemented (2026-02-07)
- Backend `/api/health` and `/api/generate-submittal` (full PDF assembly).
- Header overlay on every page (logos top-left + top-right, centered submittal title, project ref + revision, footer with date + page numbers).
- Section cover pages for Sections 1–8 (Swiss/typographic style, accent bar + section number tag).
- Section text pages with proper margins respecting header/footer.
- Section 2 Comment Tracker rendered as a styled table with alternating rows.
- Robust handling of missing optional files; invalid `payload` JSON → 400.
- Frontend 12-step wizard: Setup & Logos → Consultant Cover → WWG Cover → S1..S8 → Review & Generate.
- File dropzones with drag/drop, file preview chip, size, remove.
- Comment Tracker dynamic table with add/remove rows.
- Live completion state in stepper + Review checklist.
- Generate button posts FormData, downloads the returned PDF, success toast.

## Test Status (iteration 1)
- Backend pytest: 5/5 (health, root, minimal generate, invalid JSON 400, full multi-PDF generate ≥31 pages).
- Frontend Playwright: stepper, metadata, logo upload, comment-tracker, state persistence, PDF dropzone, generate-and-download all PASS.

## P1 / P2 Backlog (deferred enhancements)
- P2: Scale per-page overlay to each uploaded page's media box (landscape / non-A4 drawings currently get an A4-positioned header).
- P2: Skip auto "No content provided." body pages when both text and rows are empty.
- P2: Save submittals to a dashboard with re-download (would require DB + auth).
- P2: Live PDF preview pane / thumbnail strip during the wizard.
- P2: Multi-revision tracking (Rev A → Rev B history).
- P2: Pre-built section text templates / reusable boilerplate library.

## Next Action Items
1. Optionally implement P2 polish items above based on user feedback.
2. Capture user feedback on header layout / typography of the generated PDF.
