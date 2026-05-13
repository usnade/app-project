import React, { useMemo, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Download,
  FileText,
  Loader2,
  CheckCircle2,
  CircleDot,
  Eye,
  Plus,
  Trash2,
} from "lucide-react";
import Stepper from "@/components/Stepper";
import FileDropzone from "@/components/FileDropzone";
import CommentTrackerTable from "@/components/CommentTrackerTable";
import PreviewPane from "@/components/PreviewPane";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const STEPS = [
  { key: "setup", title: "Setup & Logos", subtitle: "Project info + header branding" },
  { key: "consultant", title: "Consultant Cover Sheet", subtitle: "Upload 4-page cover" },
  { key: "wwg", title: "WWG Cover & Front Matter", subtitle: "Cover bg · revisions · TOC" },
  { key: "s1", title: "Section 1 — Introduction", subtitle: "Brief text" },
  { key: "s2", title: "Section 2 — Comment Tracker", subtitle: "Structured table + notes" },
  { key: "s3", title: "Section 3 — Specification Review", subtitle: "Notes + compliance PDF" },
  { key: "s4", title: "Section 4 — Deviations Summary", subtitle: "Brief text" },
  { key: "s5", title: "Section 5 — IFC Layout", subtitle: "Notes + optional PDF" },
  { key: "s6", title: "Section 6 — Data Sheet", subtitle: "Notes + datasheets PDF" },
  { key: "s7", title: "Section 7 — Drawing", subtitle: "Notes + drawings PDF" },
  { key: "s8", title: "Section 8 — Certifications", subtitle: "Notes + certifications PDF" },
  { key: "generate", title: "Review & Generate", subtitle: "Compile A4 PDF" },
];

const initialState = {
  meta: {
    project_name: "",
    ref_number: "",
    submittal_title: "",
    revision: "",
    date: new Date().toISOString().slice(0, 10),
  },
  files: {
    logo_left: null,
    logo_right: null,
    company_logo: null,
    consultant_cover: null,
    wwg_cover_bg: null,
    compliance_pdf: null,
    ifc_pdf: null,
    datasheets_pdf: null,
    drawings_pdf: null,
    certifications_pdf: null,
    datasheets_image: null,
  },
  sections: {
    s1_introduction: { text: "" },
    s2_comment_tracker: { text: "", rows: [] },
    s3_specification_review: { text: "" },
    s4_deviations: { text: "" },
    s5_ifc_layout: { text: "" },
    s6_datasheet: { text: "", spec_rows: [] },
    s7_drawing: { text: "" },
    s8_certifications: { text: "" },
  },
  revision_history: [],
  datasheet_subsections: [],
};

const SectionLabel = ({ children }) => (
  <div className="text-xs font-semibold uppercase tracking-[0.15em] text-slate-500 mb-2">
    {children}
  </div>
);

const TextField = ({ label, value, onChange, placeholder, testId, type = "text" }) => (
  <div>
    <SectionLabel>{label}</SectionLabel>
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      data-testid={testId}
      className="w-full border border-slate-300 bg-white rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#00B7EF] focus:ring-offset-1"
    />
  </div>
);

const TextArea = ({ label, value, onChange, placeholder, testId, rows = 6 }) => (
  <div>
    {label ? <SectionLabel>{label}</SectionLabel> : null}
    <textarea
      rows={rows}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      data-testid={testId}
      className="w-full border border-slate-300 bg-white rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#00B7EF] focus:ring-offset-1 resize-y leading-relaxed"
    />
  </div>
);

const SectionShell = ({ tag, title, description, children }) => (
  <div className="space-y-6">
    <div>
      <div className="text-xs font-semibold uppercase tracking-[0.2em] text-[#104B87]">
        {tag}
      </div>
      <h2 className="text-3xl font-display font-bold tracking-tight text-slate-950 mt-1">
        {title}
      </h2>
      {description ? (
        <p className="text-sm text-slate-600 mt-2 max-w-2xl leading-relaxed">
          {description}
        </p>
      ) : null}
    </div>
    <div className="border border-slate-200 bg-white rounded-md p-6 space-y-6">
      {children}
    </div>
  </div>
);

export default function SubmittalGenerator() {
  const [state, setState] = useState(initialState);
  const [current, setCurrent] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const setMeta = (k, v) =>
    setState((s) => ({ ...s, meta: { ...s.meta, [k]: v } }));
  const setFile = (k, v) =>
    setState((s) => ({ ...s, files: { ...s.files, [k]: v } }));
  const setSection = (k, patch) =>
    setState((s) => ({
      ...s,
      sections: { ...s.sections, [k]: { ...s.sections[k], ...patch } },
    }));

  const completion = useMemo(() => {
    const c = {};
    c.setup =
      !!state.meta.project_name &&
      !!state.meta.ref_number &&
      !!state.meta.submittal_title;
    c.consultant = !!state.files.consultant_cover;
    c.wwg = !!state.files.wwg_cover_bg || state.revision_history.length > 0;
    c.s1 = !!state.sections.s1_introduction.text.trim();
    c.s2 =
      !!state.sections.s2_comment_tracker.text.trim() ||
      state.sections.s2_comment_tracker.rows.length > 0;
    c.s3 =
      !!state.sections.s3_specification_review.text.trim() ||
      !!state.files.compliance_pdf;
    c.s4 = !!state.sections.s4_deviations.text.trim();
    c.s5 =
      !!state.sections.s5_ifc_layout.text.trim() || !!state.files.ifc_pdf;
    c.s6 =
      !!state.sections.s6_datasheet.text.trim() ||
      !!state.files.datasheets_pdf;
    c.s7 =
      !!state.sections.s7_drawing.text.trim() || !!state.files.drawings_pdf;
    c.s8 =
      !!state.sections.s8_certifications.text.trim() ||
      !!state.files.certifications_pdf;
    c.generate = false;
    return c;
  }, [state]);

  const completedCount = Object.values(completion).filter(Boolean).length;

  const handleGenerate = async () => {
    if (!completion.setup) {
      toast.error("Please complete the project setup (name, reference, title).");
      setCurrent(0);
      return;
    }
    setGenerating(true);
    const toastId = toast.loading("Generating Technical Submittal PDF…");
    try {
      const fd = new FormData();
      fd.append(
        "payload",
        JSON.stringify({
          ...state.meta,
          sections: state.sections,
          revision_history: state.revision_history,
          datasheet_subsections: (state.datasheet_subsections || []).map((s) => ({
            title: s.title || "",
            info: s.info || "",
          })),
        })
      );
      Object.entries(state.files).forEach(([k, f]) => {
        if (f) fd.append(k, f, f.name);
      });
      // Append datasheet sub PDFs in the same order as datasheet_subsections
      (state.datasheet_subsections || []).forEach((s) => {
        if (s.file) fd.append("datasheet_subs", s.file, s.file.name);
      });

      const res = await axios.post(`${API}/generate-submittal`, fd, {
        responseType: "blob",
        timeout: 120000,
        validateStatus: () => true, // we'll handle non-2xx ourselves
      });

      if (res.status >= 400) {
        let errText = "";
        try {
          errText = await res.data.text();
        } catch (_e) {
          // ignore
        }
        throw new Error(`Server returned ${res.status}. ${errText.slice(0, 200)}`);
      }

      if (!res.data || res.data.size === 0) {
        throw new Error("Empty response from server");
      }

      // Validate the body is a real PDF (more reliable than headers in some envs)
      const headSlice = res.data.slice(0, 5);
      const headText = await headSlice.text();
      if (!headText.startsWith("%PDF-")) {
        // Read a chunk for diagnostics
        let preview = "";
        try {
          preview = await res.data.slice(0, 300).text();
        } catch (_e) {
          // ignore
        }
        throw new Error(
          `Response is not a PDF (first bytes: "${headText}"). ${preview}`
        );
      }

      // Force MIME so the browser can't misinterpret it
      const blob = new Blob([res.data], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);

      const base =
        state.meta.ref_number ||
        state.meta.submittal_title ||
        "Technical-Submittal";
      const filename = `${base.replace(/[^a-zA-Z0-9-_]+/g, "-")}.pdf`;

      // Single, reliable download via <a download>.
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.rel = "noopener";
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        try {
          a.remove();
        } catch (_e) {
          // ignore
        }
        URL.revokeObjectURL(url);
      }, 120_000);

      toast.success(`Saved as ${filename}`, {
        id: toastId,
        description: "Open the file from your Downloads folder.",
        action: {
          label: "Open",
          onClick: () => window.open(url, "_blank", "noopener"),
        },
      });
    } catch (e) {
      console.error("generate failed", e);
      const msg = e?.response?.status
        ? `Server returned ${e.response.status}. ${e.response.statusText || ""}`
        : e?.message || "Network error";
      toast.error(`Generate failed: ${msg}`, { id: toastId });
    } finally {
      setGenerating(false);
    }
  };

  const renderStep = () => {
    const k = STEPS[current].key;
    if (k === "setup") {
      return (
        <SectionShell
          tag="Step 01 — Setup"
          title="Project & Branding"
          description="Provide the project metadata and upload the two logos that will replace Winthrop and Whitewater on every page header."
        >
          <div className="grid sm:grid-cols-2 gap-6">
            <TextField
              label="Project Name *"
              value={state.meta.project_name}
              onChange={(v) => setMeta("project_name", v)}
              placeholder="e.g. Kirkkonummi Campus"
              testId="meta-project-name"
            />
            <TextField
              label="Submittal Reference Number *"
              value={state.meta.ref_number}
              onChange={(v) => setMeta("ref_number", v)}
              placeholder="e.g. H17-MEC-WWG-TS-012"
              testId="meta-ref-number"
            />
            <TextField
              label="Submittal Title *"
              value={state.meta.submittal_title}
              onChange={(v) => setMeta("submittal_title", v)}
              placeholder="e.g. UV Unit PPR Technical Submittal"
              testId="meta-title"
            />
            <TextField
              label="Revision"
              value={state.meta.revision}
              onChange={(v) => setMeta("revision", v)}
              placeholder="e.g. 01"
              testId="meta-revision"
            />
            <TextField
              label="Date"
              value={state.meta.date}
              onChange={(v) => setMeta("date", v)}
              placeholder="YYYY-MM-DD"
              testId="meta-date"
              type="date"
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-6 pt-2">
            <FileDropzone
              label="Header Logo — Top Left"
              helperText="PNG / JPG. Replaces Winthrop logo."
              accept="image/*"
              variant="image"
              file={state.files.logo_left}
              onChange={(f) => setFile("logo_left", f)}
              testId="upload-logo-left"
            />
            <FileDropzone
              label="Header Logo — Top Right"
              helperText="PNG / JPG. Replaces Whitewater logo."
              accept="image/*"
              variant="image"
              file={state.files.logo_right}
              onChange={(f) => setFile("logo_right", f)}
              testId="upload-logo-right"
            />
          </div>
          <div className="pt-2">
            <FileDropzone
              label="Company Logo — Section Covers"
              helperText="PNG / JPG. Placed top-right on every section cover page."
              accept="image/*"
              variant="image"
              file={state.files.company_logo}
              onChange={(f) => setFile("company_logo", f)}
              testId="upload-company-logo"
            />
          </div>
        </SectionShell>
      );
    }
    if (k === "consultant") {
      return (
        <SectionShell
          tag="Step 02 — Cover"
          title="Consultant Cover Sheet"
          description="Upload the 4-page Consultant Cover Sheet PDF. It will be inserted at the very beginning of the submittal, untouched."
        >
          <FileDropzone
            label="Consultant Cover Sheet (PDF, 4 pages)"
            helperText="PDF only"
            file={state.files.consultant_cover}
            onChange={(f) => setFile("consultant_cover", f)}
            testId="upload-consultant-cover"
          />
        </SectionShell>
      );
    }
    if (k === "wwg") {
      const rh = state.revision_history;
      const setRH = (next) => setState((s) => ({ ...s, revision_history: next }));
      const addRev = () =>
        setRH([
          ...rh,
          {
            rev: String(rh.length + 1).padStart(2, "0"),
            date: new Date().toISOString().slice(0, 10),
            description: "",
            author: "",
            reviewed_by: "",
            approved_by: "",
          },
        ]);
      const updRev = (i, field, value) =>
        setRH(rh.map((r, idx) => (idx === i ? { ...r, [field]: value } : r)));
      const delRev = (i) => setRH(rh.filter((_, idx) => idx !== i));
      return (
        <SectionShell
          tag="Step 03 — WWG Front Matter"
          title="WWG Cover · Revisions · TOC"
          description="Upload a background image (e.g. Whitewater logo / cover artwork) for the WWG cover page; the submittal title is centered on top. The next page is your typeable Revision History. The page after that is a Table of Contents that is auto-numbered on PDF generation."
        >
          <FileDropzone
            label="WWG Cover Background Image"
            helperText="PNG / JPG. Fills the entire page (cover-fit, may crop edges)."
            accept="image/*"
            variant="image"
            file={state.files.wwg_cover_bg}
            onChange={(f) => setFile("wwg_cover_bg", f)}
            testId="upload-wwg-cover-bg"
          />
          <div>
            <SectionLabel>Revision History</SectionLabel>
            <div className="border border-slate-300 rounded-md overflow-x-auto" data-testid="revision-history-table">
              <table className="w-full text-sm min-w-[820px]">
                <thead className="bg-slate-900 text-white">
                  <tr>
                    <th className="text-left px-3 py-2 font-semibold w-16">Rev</th>
                    <th className="text-left px-3 py-2 font-semibold w-32">Date</th>
                    <th className="text-left px-3 py-2 font-semibold">Description</th>
                    <th className="text-left px-3 py-2 font-semibold w-32">Author</th>
                    <th className="text-left px-3 py-2 font-semibold w-32">Reviewed by</th>
                    <th className="text-left px-3 py-2 font-semibold w-32">Approved by</th>
                    <th className="w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {rh.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-6 text-slate-500 bg-slate-50">
                        No revisions yet. Click "Add revision" to begin.
                      </td>
                    </tr>
                  ) : (
                    rh.map((r, i) => (
                      <tr key={i} className={i % 2 === 0 ? "bg-white" : "bg-slate-50"}>
                        <td className="px-3 py-2 align-top">
                          <input
                            value={r.rev || ""}
                            onChange={(e) => updRev(i, "rev", e.target.value)}
                            data-testid={`rev-${i}-rev`}
                            className="w-full border border-slate-300 rounded-md px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-[#00B7EF]"
                          />
                        </td>
                        <td className="px-3 py-2 align-top">
                          <input
                            type="date"
                            value={r.date || ""}
                            onChange={(e) => updRev(i, "date", e.target.value)}
                            data-testid={`rev-${i}-date`}
                            className="w-full border border-slate-300 rounded-md px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-[#00B7EF]"
                          />
                        </td>
                        <td className="px-3 py-2 align-top">
                          <textarea
                            rows={2}
                            value={r.description || ""}
                            onChange={(e) => updRev(i, "description", e.target.value)}
                            data-testid={`rev-${i}-description`}
                            className="w-full border border-slate-300 rounded-md px-2 py-1 text-xs resize-y focus:outline-none focus:ring-2 focus:ring-[#00B7EF]"
                          />
                        </td>
                        <td className="px-3 py-2 align-top">
                          <input
                            value={r.author || ""}
                            onChange={(e) => updRev(i, "author", e.target.value)}
                            data-testid={`rev-${i}-author`}
                            className="w-full border border-slate-300 rounded-md px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-[#00B7EF]"
                          />
                        </td>
                        <td className="px-3 py-2 align-top">
                          <input
                            value={r.reviewed_by || ""}
                            onChange={(e) => updRev(i, "reviewed_by", e.target.value)}
                            data-testid={`rev-${i}-reviewed-by`}
                            className="w-full border border-slate-300 rounded-md px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-[#00B7EF]"
                          />
                        </td>
                        <td className="px-3 py-2 align-top">
                          <input
                            value={r.approved_by || ""}
                            onChange={(e) => updRev(i, "approved_by", e.target.value)}
                            data-testid={`rev-${i}-approved-by`}
                            className="w-full border border-slate-300 rounded-md px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-[#00B7EF]"
                          />
                        </td>
                        <td className="px-3 py-2 align-top">
                          <button
                            type="button"
                            onClick={() => delRev(i)}
                            data-testid={`rev-${i}-remove`}
                            className="text-slate-500 hover:text-red-600"
                            aria-label="Remove revision"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              <div className="border-t border-slate-200 bg-slate-50 px-3 py-2">
                <button
                  type="button"
                  onClick={addRev}
                  data-testid="revision-history-add"
                  className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate-700 hover:text-slate-900"
                >
                  <Plus className="h-4 w-4" /> Add revision
                </button>
              </div>
            </div>
          </div>
          <div className="border border-slate-200 bg-[#00B7EF]/10 rounded-md p-4 text-sm text-slate-700">
            <div className="text-xs font-semibold uppercase tracking-[0.15em] text-[#104B87] mb-1">
              Table of Contents
            </div>
            Auto-generated on PDF export. Each section is listed with the exact starting page number in the assembled document — nothing to enter here.
          </div>
        </SectionShell>
      );
    }
    if (k === "s1") {
      return (
        <SectionShell
          tag="Section 1"
          title="Introduction"
          description="Provide a brief introduction describing the purpose and scope of this technical submittal."
        >
          <TextArea
            label="Introduction Text"
            value={state.sections.s1_introduction.text}
            onChange={(v) => setSection("s1_introduction", { text: v })}
            placeholder="This Technical Submittal provides..."
            testId="s1-text"
            rows={10}
          />
        </SectionShell>
      );
    }
    if (k === "s2") {
      return (
        <SectionShell
          tag="Section 2"
          title="Comment Tracker"
          description="Log review comments and responses. Add a brief note and rows for each comment."
        >
          <TextArea
            label="Brief Notes"
            value={state.sections.s2_comment_tracker.text}
            onChange={(v) => setSection("s2_comment_tracker", { text: v })}
            placeholder="Optional summary or context for the comment tracker..."
            testId="s2-text"
            rows={4}
          />
          <CommentTrackerTable
            rows={state.sections.s2_comment_tracker.rows}
            onChange={(rows) => setSection("s2_comment_tracker", { rows })}
          />
        </SectionShell>
      );
    }
    if (k === "s3") {
      return (
        <SectionShell
          tag="Section 3"
          title="Specification Review"
          description="Provide brief notes and upload the standard PDF used as the basis for the compliance review. The PDF will be inserted after the section cover page."
        >
          <TextArea
            label="Specification Review Notes"
            value={state.sections.s3_specification_review.text}
            onChange={(v) => setSection("s3_specification_review", { text: v })}
            placeholder="Summarize the specification review approach..."
            testId="s3-text"
          />
          <FileDropzone
            label="Compliance Review PDF"
            helperText="The standard against which compliance is reviewed."
            file={state.files.compliance_pdf}
            onChange={(f) => setFile("compliance_pdf", f)}
            testId="upload-compliance-pdf"
          />
        </SectionShell>
      );
    }
    if (k === "s4") {
      return (
        <SectionShell
          tag="Section 4"
          title="Deviations Summary"
          description="Briefly describe any deviations from the original specifications, with justifications."
        >
          <TextArea
            label="Deviations Summary"
            value={state.sections.s4_deviations.text}
            onChange={(v) => setSection("s4_deviations", { text: v })}
            placeholder="No deviations from the specification..."
            testId="s4-text"
            rows={10}
          />
        </SectionShell>
      );
    }
    if (k === "s5") {
      return (
        <SectionShell
          tag="Section 5"
          title="IFC Layout / Design Information"
          description="Provide brief notes about the IFC layout and optionally upload an associated PDF."
        >
          <TextArea
            label="IFC Layout / Design Notes"
            value={state.sections.s5_ifc_layout.text}
            onChange={(v) => setSection("s5_ifc_layout", { text: v })}
            placeholder="Refer to attached IFC layout drawings for installation locations..."
            testId="s5-text"
          />
          <FileDropzone
            label="IFC Layout PDF (Optional)"
            helperText="Insert if available."
            file={state.files.ifc_pdf}
            onChange={(f) => setFile("ifc_pdf", f)}
            testId="upload-ifc-pdf"
          />
        </SectionShell>
      );
    }
    if (k === "s6") {
      const rows = state.sections.s6_datasheet.spec_rows || [];
      const updRow = (i, field, value) => {
        const next = rows.map((r, idx) => (idx === i ? { ...r, [field]: value } : r));
        setSection("s6_datasheet", { spec_rows: next });
      };
      const addRow = () => setSection("s6_datasheet", { spec_rows: [...rows, { label: "", value: "" }] });
      const delRow = (i) => setSection("s6_datasheet", { spec_rows: rows.filter((_, idx) => idx !== i) });
      return (
        <SectionShell
          tag="Section 6"
          title="Data Sheet"
          description="Provide notes, an optional specifications table and/or an embedded photo, then upload the full datasheets PDF. The cover page is followed by the body, then the uploaded PDF."
        >
          <TextArea
            label="Data Sheet Notes"
            value={state.sections.s6_datasheet.text}
            onChange={(v) => setSection("s6_datasheet", { text: v })}
            placeholder="Notes about the included datasheets..."
            testId="s6-text"
          />

          <div>
            <SectionLabel>Specifications Table</SectionLabel>
            <div className="border border-slate-300 rounded-md overflow-hidden" data-testid="specs-table">
              <table className="w-full text-sm">
                <thead className="text-white" style={{ backgroundColor: "#104B87" }}>
                  <tr>
                    <th className="text-left px-3 py-2 font-semibold w-1/3">Property</th>
                    <th className="text-left px-3 py-2 font-semibold">Value</th>
                    <th className="w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="text-center py-5 text-slate-500 bg-slate-50">
                        No specifications. Click "Add row" to begin.
                      </td>
                    </tr>
                  ) : (
                    rows.map((r, i) => (
                      <tr key={i} className={i % 2 === 0 ? "bg-white" : "bg-slate-50"}>
                        <td className="px-3 py-2 align-top">
                          <input
                            value={r.label || ""}
                            onChange={(e) => updRow(i, "label", e.target.value)}
                            data-testid={`spec-${i}-label`}
                            placeholder="e.g. Model"
                            className="w-full border border-slate-300 rounded-md px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-[#00B7EF]"
                          />
                        </td>
                        <td className="px-3 py-2 align-top">
                          <input
                            value={r.value || ""}
                            onChange={(e) => updRow(i, "value", e.target.value)}
                            data-testid={`spec-${i}-value`}
                            placeholder="e.g. UV-200"
                            className="w-full border border-slate-300 rounded-md px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-[#00B7EF]"
                          />
                        </td>
                        <td className="px-3 py-2 align-top">
                          <button
                            type="button"
                            onClick={() => delRow(i)}
                            data-testid={`spec-${i}-remove`}
                            className="text-slate-500 hover:text-red-600"
                            aria-label="Remove row"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              <div className="border-t border-slate-200 bg-slate-50 px-3 py-2">
                <button
                  type="button"
                  onClick={addRow}
                  data-testid="specs-add-row"
                  className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate-700 hover:text-slate-900"
                >
                  <Plus className="h-4 w-4" /> Add row
                </button>
              </div>
            </div>
          </div>

          <FileDropzone
            label="Datasheet Photo (Optional)"
            helperText="PNG / JPG — embedded in the section body."
            accept="image/*"
            variant="image"
            file={state.files.datasheets_image}
            onChange={(f) => setFile("datasheets_image", f)}
            testId="upload-datasheets-image"
          />

          <FileDropzone
            label="Datasheets PDF"
            file={state.files.datasheets_pdf}
            onChange={(f) => setFile("datasheets_pdf", f)}
            testId="upload-datasheets-pdf"
          />

          <div className="border-t border-slate-200 pt-5">
            <SectionLabel>Multiple Equipment — Sub-sections</SectionLabel>
            <p className="text-xs text-slate-500 -mt-1 mb-3">
              For more than one equipment, add a sub-section per equipment. Each becomes its own sub-cover page with a title and brief info, followed by its uploaded datasheet PDF.
            </p>
            <div className="space-y-3" data-testid="datasheet-subs">
              {(state.datasheet_subsections || []).map((sub, i) => (
                <div key={i} className="border border-slate-300 rounded-md p-4 bg-white space-y-3" data-testid={`ds-sub-${i}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[#104B87]">
                      Equipment {i + 1}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setState((s) => ({
                          ...s,
                          datasheet_subsections: s.datasheet_subsections.filter((_, idx) => idx !== i),
                        }))
                      }
                      data-testid={`ds-sub-${i}-remove`}
                      className="text-slate-500 hover:text-red-600"
                      aria-label="Remove sub-section"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div>
                    <SectionLabel>Sub-section Title</SectionLabel>
                    <input
                      value={sub.title || ""}
                      onChange={(e) =>
                        setState((s) => ({
                          ...s,
                          datasheet_subsections: s.datasheet_subsections.map((x, idx) =>
                            idx === i ? { ...x, title: e.target.value } : x
                          ),
                        }))
                      }
                      data-testid={`ds-sub-${i}-title`}
                      placeholder="e.g. Pump A — Vertical 3.5 kW"
                      className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#00B7EF]"
                    />
                  </div>
                  <div>
                    <SectionLabel>Information</SectionLabel>
                    <textarea
                      rows={3}
                      value={sub.info || ""}
                      onChange={(e) =>
                        setState((s) => ({
                          ...s,
                          datasheet_subsections: s.datasheet_subsections.map((x, idx) =>
                            idx === i ? { ...x, info: e.target.value } : x
                          ),
                        }))
                      }
                      data-testid={`ds-sub-${i}-info`}
                      placeholder="Brief description of this equipment..."
                      className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-[#00B7EF]"
                    />
                  </div>
                  <FileDropzone
                    label="Equipment Datasheet PDF"
                    file={sub.file || null}
                    onChange={(f) =>
                      setState((s) => ({
                        ...s,
                        datasheet_subsections: s.datasheet_subsections.map((x, idx) =>
                          idx === i ? { ...x, file: f } : x
                        ),
                      }))
                    }
                    testId={`ds-sub-${i}-file`}
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setState((s) => ({
                    ...s,
                    datasheet_subsections: [
                      ...(s.datasheet_subsections || []),
                      { title: "", info: "", file: null },
                    ],
                  }))
                }
                data-testid="ds-sub-add"
                className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate-700 hover:text-slate-900 border border-slate-300 rounded-md px-3 py-2 bg-white hover:bg-slate-50"
              >
                <Plus className="h-4 w-4" /> Add equipment sub-section
              </button>
            </div>
          </div>
        </SectionShell>
      );
    }
    if (k === "s7") {
      return (
        <SectionShell
          tag="Section 7"
          title="Drawing"
          description="Provide notes and upload the drawings PDF. It will follow the section cover page."
        >
          <TextArea
            label="Drawing Notes"
            value={state.sections.s7_drawing.text}
            onChange={(v) => setSection("s7_drawing", { text: v })}
            placeholder="Notes about the included drawings..."
            testId="s7-text"
          />
          <FileDropzone
            label="Drawings PDF"
            file={state.files.drawings_pdf}
            onChange={(f) => setFile("drawings_pdf", f)}
            testId="upload-drawings-pdf"
          />
        </SectionShell>
      );
    }
    if (k === "s8") {
      return (
        <SectionShell
          tag="Section 8"
          title="Certifications"
          description="Provide notes and upload the certifications PDF. It will follow the section cover page."
        >
          <TextArea
            label="Certifications Notes"
            value={state.sections.s8_certifications.text}
            onChange={(v) => setSection("s8_certifications", { text: v })}
            placeholder="Notes about the included certifications..."
            testId="s8-text"
          />
          <FileDropzone
            label="Certifications PDF"
            file={state.files.certifications_pdf}
            onChange={(f) => setFile("certifications_pdf", f)}
            testId="upload-certifications-pdf"
          />
        </SectionShell>
      );
    }
    if (k === "generate") {
      const checks = [
        ["Setup & Logos", completion.setup],
        ["Consultant Cover Sheet", completion.consultant],
        ["WWG Cover · Revisions · TOC", completion.wwg],
        ["Section 1 — Introduction", completion.s1],
        ["Section 2 — Comment Tracker", completion.s2],
        ["Section 3 — Specification Review", completion.s3],
        ["Section 4 — Deviations Summary", completion.s4],
        ["Section 5 — IFC Layout", completion.s5],
        ["Section 6 — Data Sheet", completion.s6],
        ["Section 7 — Drawing", completion.s7],
        ["Section 8 — Certifications", completion.s8],
      ];
      return (
        <SectionShell
          tag="Final Step"
          title="Review & Generate"
          description="Review the completeness of each section, then click Generate to compile and download the A4 Technical Submittal PDF."
        >
          <div className="grid sm:grid-cols-2 gap-3">
            {checks.map(([label, ok]) => (
              <div
                key={label}
                className="flex items-center gap-3 border border-slate-200 rounded-md px-4 py-3 bg-slate-50"
                data-testid={`review-${label.split(" ")[0].toLowerCase()}`}
              >
                {ok ? (
                  <CheckCircle2 className="h-5 w-5 text-[#00B7EF] shrink-0" />
                ) : (
                  <CircleDot className="h-5 w-5 text-slate-400 shrink-0" />
                )}
                <div className="text-sm text-slate-800">{label}</div>
                <div className="ml-auto text-[11px] uppercase tracking-[0.12em] font-semibold">
                  {ok ? (
                    <span className="text-[#104B87]">Ready</span>
                  ) : (
                    <span className="text-slate-400">Optional</span>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-slate-200 pt-6 flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex-1">
              <div className="text-xs font-semibold uppercase tracking-[0.15em] text-slate-500">
                Output
              </div>
              <div className="text-sm text-slate-700">
                A single A4 PDF, with your logos overlaid on every page header.
              </div>
            </div>
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating}
              data-testid="generate-pdf-submit-button"
              className="inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 hover:bg-slate-800 transition-colors text-white px-6 py-3 font-semibold text-sm uppercase tracking-[0.12em] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {generating ? "Generating…" : "Generate Submittal PDF"}
            </button>
          </div>
        </SectionShell>
      );
    }
    return null;
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top bar */}
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-[1400px] mx-auto px-6 lg:px-10 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-md bg-slate-900 text-white flex items-center justify-center">
              <FileText className="h-4 w-4" />
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#104B87]">
                Engineering · Submittals
              </div>
              <div className="text-base font-display font-bold text-slate-950 leading-tight">
                Automated Technical Submittal Generator
              </div>
            </div>
          </div>
          <div className="hidden md:flex items-center gap-4 text-xs text-slate-500">
            <div>
              <span className="font-semibold text-slate-700">
                {completedCount}
              </span>{" "}
              / {STEPS.length - 1} steps ready
            </div>
            <div className="font-mono">A4 · 210 × 297 mm</div>
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              data-testid="open-preview-pane"
              className="inline-flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-md hover:bg-slate-100 text-slate-700 font-semibold text-xs uppercase tracking-[0.12em] transition-colors"
            >
              <Eye className="h-4 w-4" />
              Live Preview
            </button>
          </div>
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            data-testid="open-preview-pane-mobile"
            className="md:hidden inline-flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-md hover:bg-slate-100 text-slate-700 font-semibold text-xs uppercase tracking-[0.12em]"
          >
            <Eye className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="max-w-[1400px] mx-auto px-6 lg:px-10 py-8 grid grid-cols-12 gap-8">
        {/* Sidebar Stepper */}
        <aside className="col-span-12 lg:col-span-4 xl:col-span-3">
          <div className="border border-slate-200 bg-white rounded-md sticky top-6 max-h-[calc(100vh-4rem)] overflow-auto tsm-scroll">
            <div className="p-4 border-b border-slate-200 blueprint-grid">
              <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-500">
                Document Wizard
              </div>
              <div className="text-sm font-display font-bold text-slate-950 mt-1">
                Build your submittal
              </div>
            </div>
            <Stepper
              steps={STEPS}
              current={current}
              onJump={setCurrent}
              completion={completion}
            />
          </div>
        </aside>

        {/* Main content */}
        <main className="col-span-12 lg:col-span-8 xl:col-span-9">
          {renderStep()}

          {/* Nav controls */}
          <div className="flex items-center justify-between mt-8">
            <button
              type="button"
              onClick={() => setCurrent((c) => Math.max(0, c - 1))}
              disabled={current === 0}
              data-testid="nav-prev"
              className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 bg-white rounded-md text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ArrowLeft className="h-4 w-4" /> Back
            </button>
            {current < STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() =>
                  setCurrent((c) => Math.min(STEPS.length - 1, c + 1))
                }
                data-testid="nav-next"
                className="inline-flex items-center gap-2 px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-sm font-semibold transition-colors"
              >
                Continue <ArrowRight className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </main>
      </div>
      <PreviewPane
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        state={state}
      />
    </div>
  );
}
