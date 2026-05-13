import React, { useEffect, useState, useMemo } from "react";
import { X, FileText, Image as ImageIcon, FileQuestion } from "lucide-react";

// pdfjs-dist legacy build for broad compatibility
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";

// Use CDN-hosted worker that exactly matches our installed version
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

const useObjectUrl = (file) => {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!file) {
      setUrl(null);
      return;
    }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
};

function PdfThumb({ file }) {
  const [src, setSrc] = useState(null);
  const [pageCount, setPageCount] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let canceled = false;
    if (!file) {
      setSrc(null);
      return;
    }
    (async () => {
      try {
        const buf = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
        if (canceled) return;
        setPageCount(pdf.numPages);
        const page = await pdf.getPage(1);
        const viewport = page.getViewport({ scale: 0.6 });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext("2d");
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        if (canceled) return;
        setSrc(canvas.toDataURL("image/png"));
      } catch (e) {
        console.warn("pdf thumb error", e);
        setError(true);
      }
    })();
    return () => {
      canceled = true;
    };
  }, [file]);

  if (error) {
    return (
      <div className="flex items-center justify-center bg-slate-100 border border-slate-200 rounded-sm aspect-[1/1.41] text-slate-500">
        <FileQuestion className="h-6 w-6" />
      </div>
    );
  }
  if (!src) {
    return (
      <div className="flex items-center justify-center bg-slate-100 border border-slate-200 rounded-sm aspect-[1/1.41] animate-pulse">
        <FileText className="h-6 w-6 text-slate-400" />
      </div>
    );
  }
  return (
    <div className="relative">
      <img
        src={src}
        alt="thumbnail"
        className="w-full border border-slate-300 rounded-sm bg-white shadow-sm"
      />
      {pageCount ? (
        <span className="absolute bottom-1 right-1 bg-slate-900/85 text-white text-[10px] font-mono px-1.5 py-0.5 rounded">
          {pageCount}p
        </span>
      ) : null}
    </div>
  );
}

function ImageThumb({ file }) {
  const url = useObjectUrl(file);
  if (!url) return null;
  return (
    <div className="border border-slate-300 rounded-sm bg-slate-50 p-2 flex items-center justify-center aspect-[1/1.41]">
      <img src={url} alt="logo" className="max-w-full max-h-full object-contain" />
    </div>
  );
}

function PlaceholderThumb({ label }) {
  return (
    <div className="flex flex-col items-center justify-center bg-white border border-dashed border-slate-300 rounded-sm aspect-[1/1.41] text-slate-400 text-[10px] uppercase tracking-[0.12em] font-semibold p-3 text-center">
      {label}
    </div>
  );
}

export default function PreviewPane({ open, onClose, state }) {
  const items = useMemo(() => {
    const list = [];
    list.push({
      key: "logos",
      title: "Header Logos",
      hint: "Overlaid on every page",
      content: (
        <div className="grid grid-cols-2 gap-2">
          {state.files.logo_left ? (
            <ImageThumb file={state.files.logo_left} />
          ) : (
            <PlaceholderThumb label="Top-Left" />
          )}
          {state.files.logo_right ? (
            <ImageThumb file={state.files.logo_right} />
          ) : (
            <PlaceholderThumb label="Top-Right" />
          )}
        </div>
      ),
    });
    list.push({
      key: "consultant",
      title: "Consultant Cover Sheet",
      hint: "First in the assembly",
      content: state.files.consultant_cover ? (
        <PdfThumb file={state.files.consultant_cover} />
      ) : (
        <PlaceholderThumb label="Not uploaded" />
      ),
    });
    list.push({
      key: "wwg",
      title: "WWG Cover · Revisions · TOC",
      hint: state.files.wwg_cover_bg
        ? "Background image + auto TOC"
        : "Default cover + auto TOC",
      content: state.files.wwg_cover_bg ? (
        <ImageThumb file={state.files.wwg_cover_bg} />
      ) : (
        <PlaceholderThumb label="Cover bg not set" />
      ),
    });

    const sectionEntries = [
      { num: 1, key: "s1_introduction", title: "Introduction", file: null },
      { num: 2, key: "s2_comment_tracker", title: "Comment Tracker", file: null, isComments: true },
      { num: 3, key: "s3_specification_review", title: "Specification Review", file: state.files.compliance_pdf },
      { num: 4, key: "s4_deviations", title: "Deviations Summary", file: null },
      { num: 5, key: "s5_ifc_layout", title: "IFC Layout", file: state.files.ifc_pdf },
      { num: 6, key: "s6_datasheet", title: "Data Sheet", file: state.files.datasheets_pdf },
      { num: 7, key: "s7_drawing", title: "Drawing", file: state.files.drawings_pdf },
      { num: 8, key: "s8_certifications", title: "Certifications", file: state.files.certifications_pdf },
    ];

    sectionEntries.forEach((s) => {
      const sec = state.sections[s.key];
      const hasText = !!sec?.text?.trim();
      const rowCount = s.isComments ? sec?.rows?.length || 0 : 0;
      list.push({
        key: s.key,
        title: `Section ${s.num} — ${s.title}`,
        hint: [
          hasText ? "Text added" : null,
          rowCount > 0 ? `${rowCount} comment${rowCount > 1 ? "s" : ""}` : null,
          s.file ? "Attachment" : null,
        ]
          .filter(Boolean)
          .join(" · ") || "Empty (cover only)",
        content: (
          <div className="space-y-2">
            <PlaceholderThumb label={`Section ${s.num} cover`} />
            {hasText ? (
              <div className="border border-slate-200 bg-slate-50 rounded-sm p-2 text-[11px] text-slate-700 leading-snug max-h-24 overflow-hidden">
                {sec.text.slice(0, 240)}
                {sec.text.length > 240 ? "…" : ""}
              </div>
            ) : null}
            {s.file ? <PdfThumb file={s.file} /> : null}
          </div>
        ),
      });
    });

    return list;
  }, [state]);

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 bg-slate-900/40 z-40"
        onClick={onClose}
        data-testid="preview-pane-backdrop"
      />
      <aside
        className="fixed right-0 top-0 bottom-0 w-full sm:w-[420px] bg-white border-l border-slate-200 z-50 flex flex-col shadow-xl"
        data-testid="preview-pane"
      >
        <header className="flex items-center justify-between px-5 py-4 border-b border-slate-200 blueprint-grid">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#104B87]">
              Live Preview
            </div>
            <div className="text-base font-display font-bold text-slate-950 leading-tight">
              Document Outline
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="preview-pane-close"
            className="h-8 w-8 flex items-center justify-center rounded-md border border-slate-300 hover:bg-slate-100 transition-colors"
            aria-label="Close preview"
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto tsm-scroll p-5 space-y-5">
          {items.map((it, idx) => (
            <div key={it.key} className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900">
                  <span className="text-slate-400 font-mono mr-2">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  {it.title}
                </div>
              </div>
              <div className="text-[10px] uppercase tracking-[0.12em] text-slate-500">
                {it.hint}
              </div>
              {it.content}
            </div>
          ))}
        </div>
      </aside>
    </>
  );
}
