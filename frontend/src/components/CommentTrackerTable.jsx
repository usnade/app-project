import React from "react";
import { Plus, Trash2 } from "lucide-react";

const STATUS = ["Open", "In Progress", "Closed", "N/A"];

export default function CommentTrackerTable({ rows, onChange }) {
  const updateRow = (idx, field, value) => {
    const next = rows.map((r, i) => (i === idx ? { ...r, [field]: value } : r));
    onChange(next);
  };

  const addRow = () => {
    onChange([
      ...rows,
      { number: rows.length + 1, comment: "", response: "", status: "Open" },
    ]);
  };

  const removeRow = (idx) => {
    onChange(rows.filter((_, i) => i !== idx));
  };

  return (
    <div className="border border-slate-300 rounded-md overflow-hidden" data-testid="comment-tracker-table">
      <table className="w-full text-sm">
        <thead className="text-white" style={{ backgroundColor: "#104B87" }}>
          <tr>
            <th className="text-left px-3 py-2 font-semibold w-12">#</th>
            <th className="text-left px-3 py-2 font-semibold">Comment</th>
            <th className="text-left px-3 py-2 font-semibold">Response</th>
            <th className="text-left px-3 py-2 font-semibold w-36">Status</th>
            <th className="w-12"></th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={5} className="text-center py-6 text-slate-500 bg-slate-50">
                No comments logged. Click "Add row" to begin.
              </td>
            </tr>
          ) : (
            rows.map((row, idx) => (
              <tr
                key={idx}
                className={idx % 2 === 0 ? "bg-white" : "bg-slate-50"}
              >
                <td className="px-3 py-2 align-top">
                  <input
                    type="text"
                    value={row.number}
                    onChange={(e) => updateRow(idx, "number", e.target.value)}
                    data-testid={`ct-row-${idx}-number`}
                    className="w-10 border border-slate-300 rounded-md px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-[#00B7EF]"
                  />
                </td>
                <td className="px-3 py-2 align-top">
                  <textarea
                    value={row.comment}
                    onChange={(e) => updateRow(idx, "comment", e.target.value)}
                    data-testid={`ct-row-${idx}-comment`}
                    rows={2}
                    className="w-full border border-slate-300 rounded-md px-2 py-1 text-xs resize-y focus:outline-none focus:ring-2 focus:ring-[#00B7EF]"
                  />
                </td>
                <td className="px-3 py-2 align-top">
                  <textarea
                    value={row.response}
                    onChange={(e) => updateRow(idx, "response", e.target.value)}
                    data-testid={`ct-row-${idx}-response`}
                    rows={2}
                    className="w-full border border-slate-300 rounded-md px-2 py-1 text-xs resize-y focus:outline-none focus:ring-2 focus:ring-[#00B7EF]"
                  />
                </td>
                <td className="px-3 py-2 align-top">
                  <select
                    value={row.status}
                    onChange={(e) => updateRow(idx, "status", e.target.value)}
                    data-testid={`ct-row-${idx}-status`}
                    className="w-full border border-slate-300 rounded-md px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-[#00B7EF] bg-white"
                  >
                    {STATUS.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-2 align-top">
                  <button
                    type="button"
                    onClick={() => removeRow(idx)}
                    data-testid={`ct-row-${idx}-remove`}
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
          data-testid="comment-tracker-add-row"
          className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate-700 hover:text-slate-900"
        >
          <Plus className="h-4 w-4" /> Add row
        </button>
      </div>
    </div>
  );
}
