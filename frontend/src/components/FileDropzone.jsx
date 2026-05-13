import React, { useRef, useState } from "react";
import { Upload, FileText, X, Image as ImageIcon } from "lucide-react";

export default function FileDropzone({
  label,
  helperText,
  accept = "application/pdf",
  file,
  onChange,
  testId,
  variant = "pdf",
}) {
  const inputRef = useRef(null);
  const [drag, setDrag] = useState(false);

  const onDrop = (e) => {
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer.files?.[0];
    if (f) onChange(f);
  };

  const Icon = variant === "image" ? ImageIcon : FileText;

  const formatSize = (bytes) => {
    if (!bytes) return "";
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(0)} KB`;
    return `${(kb / 1024).toFixed(2)} MB`;
  };

  return (
    <div className="w-full" data-testid={testId ? `${testId}-wrapper` : undefined}>
      {label ? (
        <div className="text-xs font-semibold uppercase tracking-[0.15em] text-slate-500 mb-2">
          {label}
        </div>
      ) : null}
      {!file ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
          data-testid={testId}
          className={`w-full flex flex-col items-center justify-center gap-2 border-2 border-dashed rounded-md p-6 transition-all duration-150 ${
            drag
              ? "border-[#00B7EF] bg-[#00B7EF]/10"
              : "border-slate-300 bg-slate-50 hover:bg-white hover:border-slate-400"
          }`}
        >
          <Upload className="h-6 w-6 text-slate-500" />
          <div className="text-sm font-medium text-slate-700">
            Drop {variant === "image" ? "image" : "PDF"} here, or click to browse
          </div>
          {helperText ? (
            <div className="text-xs text-slate-500">{helperText}</div>
          ) : null}
        </button>
      ) : (
        <div
          className="w-full flex items-center justify-between gap-3 border border-slate-300 bg-white rounded-md px-4 py-3"
          data-testid={testId ? `${testId}-selected` : undefined}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-md bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium text-slate-900 truncate">
                {file.name}
              </div>
              <div className="text-xs text-slate-500">{formatSize(file.size)}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onChange(null)}
            className="text-slate-500 hover:text-red-600 transition-colors"
            data-testid={testId ? `${testId}-remove` : undefined}
            aria-label="Remove file"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onChange(f);
          e.target.value = "";
        }}
      />
    </div>
  );
}
