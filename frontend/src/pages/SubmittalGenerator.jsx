import React, { useMemo, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import {
  Download,
  FileText,
  Loader2,
  Eye,
  Plus,
  Trash2,
  ArrowRight,
  ArrowLeft,
} from "lucide-react";
import FileDropzone from "@/components/FileDropzone";
import CommentTrackerTable from "@/components/CommentTrackerTable";
import PreviewPane from "@/components/PreviewPane";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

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
    wwg_cover_bg: null,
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
  revision_history: [],
};

const Label = ({ children }) => (
  <div className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500 mb-1.5">
    {children}
  </div>
);

const Input = ({ value, onChange, placeholder, testId, type = "text" }) => (
  <input
    type={type}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    placeholder={placeholder}
    data-testid={testId}
    className="w-full border border-slate-300 bg-white rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
  />
);

const TextArea = ({ value, onChange, placeholder, testId, rows = 4 }) => (
  <textarea
    rows={rows}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    placeholder={placeholder}
    data-testid={testId}
    className="w-full border border-slate-300 bg-white rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600 resize-y leading-relaxed"
  />
);

const Card = ({ id, tag, title, hint, children, testId, prevId, prevLabel, nextId, nextLabel }) => {
  const scrollTo = (anchor) => {
    if (!anchor) return;
    const el = document.getElementById(anchor);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <section id={id} className="border border-slate-200 bg-white rounded-md scroll-mt-20" data-testid={testId}>
      <header className="px-5 py-4 border-b border-slate-200">
        <div className="text-[11px] font-semibold uppercase tracking-[0.15em] text-sky-700">
          {tag}
        </div>
        <h2 className="text-lg font-display font-bold text-slate-950 mt-0.5">
          {title}
        </h2>
        {hint ? <p className="text-xs text-slate-500 mt-1">{hint}</p> : null}
      </header>
      <div className="p-5 space-y-4">{children}</div>
      {prevId || nextId ? (
        <footer className="px-5 py-3 border-t border-slate-100 flex justify-between items-center">
          {prevId ? (
            <button
              type="button"
              onClick={() => scrollTo(prevId)}
              data-testid={`${testId || id}-prev`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-slate-500 hover:text-slate-900 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> {prevLabel || "Previous"}
            </button>
          ) : (
            <span />
          )}
          {nextId ? (
            <button
              type="button"
              onClick={() => scrollTo(nextId)}
              data-testid={`${testId || id}-next`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-slate-700 hover:text-slate-900 transition-colors"
            >
              {nextLabel || "Next"} <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <span />
          )}
        </footer>
      ) : null}
    </section>
  );
};

export default function SubmittalGenerator() {
  const [state, setState] = useState(initialState);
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

  // Revision history helpers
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

  const isSetupReady = useMemo(
    () =>
      !!state.meta.project_name &&
      !!state.meta.ref_number &&
      !!state.meta.submittal_title,
    [state.meta]
  );

  const handleGenerate = async () => {
    if (!isSetupReady) {
      toast.error("Fill Project Name, Reference Number and Title first.");
      document.getElementById("setup-card")?.scrollIntoView({ behavior: "smooth" });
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
        })
      );
      Object.entries(state.files).forEach(([k, f]) => {
        if (f) fd.append(k, f, f.name);
      });

      const res = await axios.post(`${API}/generate-submittal`, fd, {
        responseType: "blob",
        timeout: 120000,
      });

      if (!res.data || res.data.size === 0) {
        throw new Error("Empty response from server");
      }
      const blob =
        res.data instanceof Blob
          ? res.data
          : new Blob([res.data], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);

      const base =
        state.meta.ref_number ||
        state.meta.submittal_title ||
        "Technical-Submittal";
      const filename = `${base.replace(/[^a-zA-Z0-9-_]+/g, "-")}.pdf`;

      // Programmatic download attempt
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Open in a new tab as a fallback so the user *always* sees the result
      window.open(url, "_blank", "noopener");
      // Revoke later so both download and tab can read the blob
      setTimeout(() => URL.revokeObjectURL(url), 60_000);

      toast.success(`Saved as ${filename} — also opened in new tab`, {
        id: toastId,
      });
    } catch (e) {
      console.error("generate failed", e);
      const msg =
        e?.response?.status
          ? `Server returned ${e.response.status}. ${e.response.statusText || ""}`
          : e?.message || "Network error";
      toast.error(`Generate failed: ${msg}`, { id: toastId });
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="max-w-[1100px] mx-auto px-5 lg:px-8 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-md bg-slate-900 text-white flex items-center justify-center shrink-0">
              <FileText className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-sky-700">
                Engineering · Submittals
              </div>
              <div className="text-sm sm:text-base font-display font-bold text-slate-950 leading-tight truncate">
                Automated Technical Submittal Generator
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              data-testid="open-preview-pane"
              className="inline-flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-md hover:bg-slate-100 text-slate-700 font-semibold text-xs uppercase tracking-[0.1em]"
            >
              <Eye className="h-4 w-4" />
              <span className="hidden sm:inline">Preview</span>
            </button>
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating}
              data-testid="generate-pdf-submit-button-top"
              className="inline-flex items-center gap-2 bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-md font-semibold text-xs uppercase tracking-[0.1em] transition-colors disabled:opacity-60"
            >
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>{generating ? "Generating…" : "Generate PDF"}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1100px] mx-auto px-5 lg:px-8 py-8 space-y-6">
        {/* SETUP */}
        <Card
          id="card-setup"
          testId="setup-card"
          tag="01 Project"
          title="Project & Branding"
          hint="Required. Used in the running header on every page."
          nextId="card-consultant"
        >
          <div id="setup-card" />
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <Label>Project Name *</Label>
              <Input
                value={state.meta.project_name}
                onChange={(v) => setMeta("project_name", v)}
                placeholder="e.g. Kirkkonummi Campus"
                testId="meta-project-name"
              />
            </div>
            <div>
              <Label>Submittal Reference *</Label>
              <Input
                value={state.meta.ref_number}
                onChange={(v) => setMeta("ref_number", v)}
                placeholder="e.g. H17-MEC-WWG-TS-012"
                testId="meta-ref-number"
              />
            </div>
            <div>
              <Label>Submittal Title *</Label>
              <Input
                value={state.meta.submittal_title}
                onChange={(v) => setMeta("submittal_title", v)}
                placeholder="e.g. UV Unit PPR Technical Submittal"
                testId="meta-title"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Revision</Label>
                <Input
                  value={state.meta.revision}
                  onChange={(v) => setMeta("revision", v)}
                  placeholder="01"
                  testId="meta-revision"
                />
              </div>
              <div>
                <Label>Date</Label>
                <Input
                  type="date"
                  value={state.meta.date}
                  onChange={(v) => setMeta("date", v)}
                  testId="meta-date"
                />
              </div>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4 pt-2">
            <FileDropzone
              label="Header Logo — Top Left"
              helperText="PNG / JPG"
              accept="image/*"
              variant="image"
              file={state.files.logo_left}
              onChange={(f) => setFile("logo_left", f)}
              testId="upload-logo-left"
            />
            <FileDropzone
              label="Header Logo — Top Right"
              helperText="PNG / JPG"
              accept="image/*"
              variant="image"
              file={state.files.logo_right}
              onChange={(f) => setFile("logo_right", f)}
              testId="upload-logo-right"
            />
          </div>
        </Card>

        {/* CONSULTANT COVER */}
        <Card
          id="card-consultant"
          tag="02 Cover"
          title="Consultant Cover Sheet"
          hint="Optional. Inserted as-is at the start of the document."
          prevId="card-setup"
          nextId="card-wwg"
        >
          <FileDropzone
            label="Consultant Cover Sheet PDF"
            file={state.files.consultant_cover}
            onChange={(f) => setFile("consultant_cover", f)}
            testId="upload-consultant-cover"
          />
        </Card>

        {/* WWG COVER + FRONT MATTER */}
        <Card
          id="card-wwg"
          tag="03 Front Matter"
          title="WWG Cover · Revisions · TOC"
          hint="Upload a background image for the WWG cover. The next pages are an editable Revision History and an auto-numbered Table of Contents."
          prevId="card-consultant"
          nextId="card-s1"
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
            <Label>Revision History</Label>
            <div
              className="border border-slate-300 rounded-md overflow-x-auto"
              data-testid="revision-history-table"
            >
              <table className="w-full text-xs min-w-[760px]">
                <thead className="bg-slate-900 text-white">
                  <tr>
                    <th className="text-left px-2 py-2 font-semibold w-14">Rev</th>
                    <th className="text-left px-2 py-2 font-semibold w-32">Date</th>
                    <th className="text-left px-2 py-2 font-semibold">Description</th>
                    <th className="text-left px-2 py-2 font-semibold w-28">Author</th>
                    <th className="text-left px-2 py-2 font-semibold w-28">Reviewed by</th>
                    <th className="text-left px-2 py-2 font-semibold w-28">Approved by</th>
                    <th className="w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {rh.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-5 text-slate-500 bg-slate-50">
                        No revisions yet.
                      </td>
                    </tr>
                  ) : (
                    rh.map((r, i) => (
                      <tr key={i} className={i % 2 === 0 ? "bg-white" : "bg-slate-50"}>
                        <td className="px-2 py-1.5 align-top">
                          <input
                            value={r.rev || ""}
                            onChange={(e) => updRev(i, "rev", e.target.value)}
                            data-testid={`rev-${i}-rev`}
                            className="w-full border border-slate-300 rounded px-1.5 py-1 focus:outline-none focus:ring-1 focus:ring-sky-600"
                          />
                        </td>
                        <td className="px-2 py-1.5 align-top">
                          <input
                            type="date"
                            value={r.date || ""}
                            onChange={(e) => updRev(i, "date", e.target.value)}
                            data-testid={`rev-${i}-date`}
                            className="w-full border border-slate-300 rounded px-1.5 py-1 focus:outline-none focus:ring-1 focus:ring-sky-600"
                          />
                        </td>
                        <td className="px-2 py-1.5 align-top">
                          <textarea
                            rows={2}
                            value={r.description || ""}
                            onChange={(e) => updRev(i, "description", e.target.value)}
                            data-testid={`rev-${i}-description`}
                            className="w-full border border-slate-300 rounded px-1.5 py-1 resize-y focus:outline-none focus:ring-1 focus:ring-sky-600"
                          />
                        </td>
                        <td className="px-2 py-1.5 align-top">
                          <input
                            value={r.author || ""}
                            onChange={(e) => updRev(i, "author", e.target.value)}
                            data-testid={`rev-${i}-author`}
                            className="w-full border border-slate-300 rounded px-1.5 py-1 focus:outline-none focus:ring-1 focus:ring-sky-600"
                          />
                        </td>
                        <td className="px-2 py-1.5 align-top">
                          <input
                            value={r.reviewed_by || ""}
                            onChange={(e) => updRev(i, "reviewed_by", e.target.value)}
                            data-testid={`rev-${i}-reviewed-by`}
                            className="w-full border border-slate-300 rounded px-1.5 py-1 focus:outline-none focus:ring-1 focus:ring-sky-600"
                          />
                        </td>
                        <td className="px-2 py-1.5 align-top">
                          <input
                            value={r.approved_by || ""}
                            onChange={(e) => updRev(i, "approved_by", e.target.value)}
                            data-testid={`rev-${i}-approved-by`}
                            className="w-full border border-slate-300 rounded px-1.5 py-1 focus:outline-none focus:ring-1 focus:ring-sky-600"
                          />
                        </td>
                        <td className="px-2 py-1.5 align-top text-center">
                          <button
                            type="button"
                            onClick={() => delRev(i)}
                            data-testid={`rev-${i}-remove`}
                            className="text-slate-500 hover:text-red-600"
                            aria-label="Remove revision"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-700 hover:text-slate-900"
                >
                  <Plus className="h-3.5 w-3.5" /> Add revision
                </button>
              </div>
            </div>
          </div>

          <div className="text-xs text-slate-500 border-l-2 border-sky-600 pl-3 py-1">
            The Table of Contents is auto-generated with the exact page number where
            each section starts.
          </div>
        </Card>

        {/* SECTION 1 */}
        <Card id="card-s1" tag="Section 01" title="Introduction" hint="Optional brief text." prevId="card-wwg" nextId="card-s2">
          <TextArea
            value={state.sections.s1_introduction.text}
            onChange={(v) => setSection("s1_introduction", { text: v })}
            placeholder="This Technical Submittal provides…"
            testId="s1-text"
            rows={5}
          />
        </Card>

        {/* SECTION 2 */}
        <Card
          id="card-s2"
          tag="Section 02"
          title="Comment Tracker"
          hint="Optional structured table for review comments."
          prevId="card-s1"
          nextId="card-s3"
        >
          <TextArea
            value={state.sections.s2_comment_tracker.text}
            onChange={(v) => setSection("s2_comment_tracker", { text: v })}
            placeholder="Optional summary or context…"
            testId="s2-text"
            rows={3}
          />
          <CommentTrackerTable
            rows={state.sections.s2_comment_tracker.rows}
            onChange={(rows) => setSection("s2_comment_tracker", { rows })}
          />
        </Card>

        {/* SECTION 3 */}
        <Card
          id="card-s3"
          tag="Section 03"
          title="Specification Review"
          hint="Notes + the standard PDF reviewed for compliance."
          prevId="card-s2"
          nextId="card-s4"
        >
          <TextArea
            value={state.sections.s3_specification_review.text}
            onChange={(v) => setSection("s3_specification_review", { text: v })}
            placeholder="Summarize the specification review approach…"
            testId="s3-text"
          />
          <FileDropzone
            label="Compliance Review PDF"
            file={state.files.compliance_pdf}
            onChange={(f) => setFile("compliance_pdf", f)}
            testId="upload-compliance-pdf"
          />
        </Card>

        {/* SECTION 4 */}
        <Card
          id="card-s4"
          tag="Section 04"
          title="Deviations Summary"
          hint="Optional brief text describing deviations from the specification."
          prevId="card-s3"
          nextId="card-s5"
        >
          <TextArea
            value={state.sections.s4_deviations.text}
            onChange={(v) => setSection("s4_deviations", { text: v })}
            placeholder="No deviations from the specification…"
            testId="s4-text"
            rows={5}
          />
        </Card>

        {/* SECTION 5 */}
        <Card
          id="card-s5"
          tag="Section 05"
          title="IFC Layout"
          hint="Notes + optional layout PDF."
          prevId="card-s4"
          nextId="card-s6"
        >
          <TextArea
            value={state.sections.s5_ifc_layout.text}
            onChange={(v) => setSection("s5_ifc_layout", { text: v })}
            placeholder="Refer to attached IFC layout drawings…"
            testId="s5-text"
          />
          <FileDropzone
            label="IFC Layout PDF (Optional)"
            file={state.files.ifc_pdf}
            onChange={(f) => setFile("ifc_pdf", f)}
            testId="upload-ifc-pdf"
          />
        </Card>

        {/* SECTION 6 */}
        <Card
          id="card-s6"
          tag="Section 06"
          title="Data Sheet"
          hint="Notes + datasheets PDF."
          prevId="card-s5"
          nextId="card-s7"
        >
          <TextArea
            value={state.sections.s6_datasheet.text}
            onChange={(v) => setSection("s6_datasheet", { text: v })}
            placeholder="Notes about the included datasheets…"
            testId="s6-text"
          />
          <FileDropzone
            label="Datasheets PDF"
            file={state.files.datasheets_pdf}
            onChange={(f) => setFile("datasheets_pdf", f)}
            testId="upload-datasheets-pdf"
          />
        </Card>

        {/* SECTION 7 */}
        <Card
          id="card-s7"
          tag="Section 07"
          title="Drawing"
          hint="Notes + drawings PDF."
          prevId="card-s6"
          nextId="card-s8"
        >
          <TextArea
            value={state.sections.s7_drawing.text}
            onChange={(v) => setSection("s7_drawing", { text: v })}
            placeholder="Notes about the included drawings…"
            testId="s7-text"
          />
          <FileDropzone
            label="Drawings PDF"
            file={state.files.drawings_pdf}
            onChange={(f) => setFile("drawings_pdf", f)}
            testId="upload-drawings-pdf"
          />
        </Card>

        {/* SECTION 8 */}
        <Card
          id="card-s8"
          tag="Section 08"
          title="Certifications"
          hint="Notes + certifications PDF."
          prevId="card-s7"
          nextId="card-generate"
          nextLabel="Review & Generate"
        >
          <TextArea
            value={state.sections.s8_certifications.text}
            onChange={(v) => setSection("s8_certifications", { text: v })}
            placeholder="Notes about the included certifications…"
            testId="s8-text"
          />
          <FileDropzone
            label="Certifications PDF"
            file={state.files.certifications_pdf}
            onChange={(f) => setFile("certifications_pdf", f)}
            testId="upload-certifications-pdf"
          />
        </Card>

        {/* Bottom CTA */}
        <div id="card-generate" className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 border-t border-slate-200 pt-6 pb-12 scroll-mt-20">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-500">
              Output
            </div>
            <div className="text-sm text-slate-700">
              A single A4 PDF — uploaded logos overlay every running-page header.
            </div>
          </div>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            data-testid="generate-pdf-submit-button"
            className="inline-flex items-center justify-center gap-2 rounded-md bg-slate-900 hover:bg-slate-800 transition-colors text-white px-6 py-3 font-semibold text-sm uppercase tracking-[0.1em] disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {generating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            {generating ? "Generating…" : "Generate Submittal PDF"}
          </button>
        </div>
      </main>

      <PreviewPane
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        state={state}
      />
    </div>
  );
}
