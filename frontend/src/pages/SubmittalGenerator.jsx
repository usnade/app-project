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
  { key: "wwg", title: "WWG Cover Sheet", subtitle: "Upload 3-page cover" },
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
    consultant_cover: null,
    wwg_cover: null,
    compliance_pdf: null,
    ifc_pdf: null,
    datasheets_pdf: null,
    drawings_pdf: null,
    certifications_pdf: null,
  },
  sections: {
    s1_introduction: { text: "" },
    s2_comment_tracker: { text: "", rows: [] },
    s3_specification_review: { text: "" },
    s4_deviations: { text: "" },
    s5_ifc_layout: { text: "" },
    s6_datasheet: { text: "" },
    s7_drawing: { text: "" },
    s8_certifications: { text: "" },
  },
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
      className="w-full border border-slate-300 bg-white rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600 focus:ring-offset-1"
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
      className="w-full border border-slate-300 bg-white rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600 focus:ring-offset-1 resize-y leading-relaxed"
    />
  </div>
);

const SectionShell = ({ tag, title, description, children }) => (
  <div className="space-y-6">
    <div>
      <div className="text-xs font-semibold uppercase tracking-[0.2em] text-sky-700">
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
    c.wwg = !!state.files.wwg_cover;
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
    try {
      const fd = new FormData();
      fd.append(
        "payload",
        JSON.stringify({
          ...state.meta,
          sections: state.sections,
        })
      );
      Object.entries(state.files).forEach(([k, f]) => {
        if (f) fd.append(k, f, f.name);
      });

      const res = await axios.post(`${API}/generate-submittal`, fd, {
        responseType: "blob",
      });
      const blob = new Blob([res.data], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const base =
        state.meta.ref_number ||
        state.meta.submittal_title ||
        "Technical-Submittal";
      a.download = `${base.replace(/[^a-zA-Z0-9-_]+/g, "-")}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Technical Submittal generated successfully.");
    } catch (e) {
      console.error(e);
      toast.error("Failed to generate the submittal. Please try again.");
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
        </SectionShell>
      );
    }
    if (k === "consultant") {
      return (
        <SectionShell
          tag="Step 02 — Cover"
          title="Consultant Cover Sheet"
          description="Upload the 4-page Consultant Cover Sheet PDF. It will be inserted at the very beginning of the submittal."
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
      return (
        <SectionShell
          tag="Step 03 — Cover"
          title="WWG Cover Sheet"
          description="Upload the 3-page WWG Cover Sheet PDF. It will be inserted right after the Consultant Cover Sheet."
        >
          <FileDropzone
            label="WWG Cover Sheet (PDF, 3 pages)"
            helperText="PDF only"
            file={state.files.wwg_cover}
            onChange={(f) => setFile("wwg_cover", f)}
            testId="upload-wwg-cover"
          />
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
            onChange={(v) =>
              setSection("s3_specification_review", { text: v })
            }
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
      return (
        <SectionShell
          tag="Section 6"
          title="Data Sheet"
          description="Provide notes and upload the datasheets PDF. It will follow the section cover page."
        >
          <TextArea
            label="Data Sheet Notes"
            value={state.sections.s6_datasheet.text}
            onChange={(v) => setSection("s6_datasheet", { text: v })}
            placeholder="Notes about the included datasheets..."
            testId="s6-text"
          />
          <FileDropzone
            label="Datasheets PDF"
            file={state.files.datasheets_pdf}
            onChange={(f) => setFile("datasheets_pdf", f)}
            testId="upload-datasheets-pdf"
          />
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
        ["WWG Cover Sheet", completion.wwg],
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
                  <CheckCircle2 className="h-5 w-5 text-sky-600 shrink-0" />
                ) : (
                  <CircleDot className="h-5 w-5 text-slate-400 shrink-0" />
                )}
                <div className="text-sm text-slate-800">{label}</div>
                <div className="ml-auto text-[11px] uppercase tracking-[0.12em] font-semibold">
                  {ok ? (
                    <span className="text-sky-700">Ready</span>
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
              <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-sky-700">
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
