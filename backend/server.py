from fastapi import FastAPI, APIRouter, UploadFile, File, Form, HTTPException
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
import os
import io
import json
import logging
from pathlib import Path
from typing import Optional, List
from datetime import datetime, timezone

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_LEFT, TA_CENTER
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle,
    PageBreak, Image as RLImage, KeepTogether
)
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from pypdf import PdfReader, PdfWriter
from pypdf.annotations import Link
from pypdf.generic import Fit
from PIL import Image as PILImage


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

app = FastAPI(title="Technical Submittal Generator")
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


# -----------------------------
# Helpers
# -----------------------------

PAGE_W, PAGE_H = A4
HEADER_HEIGHT = 28 * mm
FOOTER_HEIGHT = 12 * mm
CONTENT_LEFT = 18 * mm
CONTENT_RIGHT = 18 * mm
CONTENT_TOP_MARGIN = HEADER_HEIGHT + 6 * mm
CONTENT_BOTTOM_MARGIN = FOOTER_HEIGHT + 6 * mm

ACCENT = colors.HexColor("#00B7EF")      # brand cyan accent
PRIMARY = colors.HexColor("#104B87")     # brand deep blue
PRIMARY_TINT = colors.HexColor("#E7F4FB") # very light cyan tint for table row alt
SLATE_900 = colors.HexColor("#0F172A")
SLATE_700 = colors.HexColor("#334155")
SLATE_500 = colors.HexColor("#64748B")
SLATE_200 = colors.HexColor("#E2E8F0")
SLATE_50 = colors.HexColor("#F8FAFC")


def _watercolour_image_bytes(raw: bytes) -> Optional[bytes]:
    """Convert an uploaded photo to a soft watercolour-style RGB PNG (desaturate +
    smooth + white wash). Used for the WWG cover background."""
    try:
        from PIL import ImageEnhance, ImageFilter
        img = PILImage.open(io.BytesIO(raw))
        if img.mode != "RGB":
            img = img.convert("RGB")
        # 1) Reduce saturation
        img = ImageEnhance.Color(img).enhance(0.55)
        # 2) Smooth — multiple passes give a painterly feel
        img = img.filter(ImageFilter.GaussianBlur(radius=2.2))
        img = img.filter(ImageFilter.SMOOTH_MORE)
        # 3) Lift brightness slightly
        img = ImageEnhance.Brightness(img).enhance(1.10)
        # 4) Blend with a white wash for a paper-like effect
        white = PILImage.new("RGB", img.size, (255, 255, 255))
        img = PILImage.blend(img, white, 0.22)
        # 5) Soft contrast bump after the wash so highlights breathe
        img = ImageEnhance.Contrast(img).enhance(1.05)
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return buf.getvalue()
    except Exception as e:
        logger.warning(f"Watercolour transform failed: {e}")
        return _safe_image_bytes(raw)


def _safe_image_bytes(raw: bytes) -> Optional[bytes]:
    """Normalize an uploaded logo image to PNG bytes."""
    try:
        img = PILImage.open(io.BytesIO(raw))
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGBA")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        return buf.getvalue()
    except Exception as e:
        logger.warning(f"Logo normalize failed: {e}")
        return None


def _draw_header_footer(c: canvas.Canvas, meta: dict, logo_left_bytes: Optional[bytes], logo_right_bytes: Optional[bytes], page_num: int, total_pages: Optional[int] = None, page_w: float = PAGE_W, page_h: float = PAGE_H):
    """Draw header (with logos + meta) and footer scaled to the given page size."""
    # Scale fixed dimensions modestly for non-A4 pages so header/footer remain proportional
    scale = min(page_w / PAGE_W, page_h / PAGE_H)
    # clamp scale so very small pages keep readable header, very large stay reasonable
    scale = max(0.7, min(scale, 1.6))
    header_h = HEADER_HEIGHT * scale
    footer_h = FOOTER_HEIGHT * scale
    margin_x = 10 * mm * scale
    logo_box_h = 18 * mm * scale
    logo_box_w = 40 * mm * scale

    # Top header band
    c.setFillColor(colors.white)
    c.rect(0, page_h - header_h, page_w, header_h, fill=1, stroke=0)
    # Accent cyan border + slate underline
    c.setStrokeColor(ACCENT)
    c.setLineWidth(1.0 * scale)
    c.line(0, page_h - header_h, page_w, page_h - header_h)
    c.setStrokeColor(SLATE_200)
    c.setLineWidth(0.4)
    c.line(0, page_h - header_h - 1.4 * scale, page_w, page_h - header_h - 1.4 * scale)

    y_logo = page_h - header_h + (header_h - logo_box_h) / 2

    # Left logo
    if logo_left_bytes:
        try:
            from reportlab.lib.utils import ImageReader
            img = ImageReader(io.BytesIO(logo_left_bytes))
            iw, ih = img.getSize()
            ratio = min(logo_box_w / iw, logo_box_h / ih)
            dw, dh = iw * ratio, ih * ratio
            c.drawImage(img, margin_x, y_logo + (logo_box_h - dh) / 2, width=dw, height=dh, mask='auto')
        except Exception as e:
            logger.warning(f"left logo draw failed: {e}")

    # Right logo
    if logo_right_bytes:
        try:
            from reportlab.lib.utils import ImageReader
            img = ImageReader(io.BytesIO(logo_right_bytes))
            iw, ih = img.getSize()
            ratio = min(logo_box_w / iw, logo_box_h / ih)
            dw, dh = iw * ratio, ih * ratio
            c.drawImage(img, page_w - margin_x - dw, y_logo + (logo_box_h - dh) / 2, width=dw, height=dh, mask='auto')
        except Exception as e:
            logger.warning(f"right logo draw failed: {e}")

    # Center title
    c.setFillColor(PRIMARY)
    c.setFont("Helvetica-Bold", 9 * scale)
    title = (meta.get("submittal_title") or "Technical Submittal").upper()
    c.drawCentredString(page_w / 2, page_h - header_h / 2 + 1 * mm * scale, title[:80])
    c.setFillColor(SLATE_500)
    c.setFont("Helvetica", 7 * scale)
    proj = " | ".join(filter(None, [
        meta.get("project_name"),
        meta.get("ref_number"),
        f"Rev {meta['revision']}" if meta.get("revision") else None,
    ]))
    c.drawCentredString(page_w / 2, page_h - header_h / 2 - 3 * mm * scale, proj[:120])

    # Footer
    c.setStrokeColor(SLATE_200)
    c.line(0, footer_h, page_w, footer_h)
    c.setFillColor(SLATE_500)
    c.setFont("Helvetica", 7 * scale)
    footer_left = meta.get("ref_number") or "Technical Submittal"
    c.drawString(margin_x, footer_h / 2 - 2, footer_left[:100])
    page_str = f"Page {page_num}" + (f" of {total_pages}" if total_pages else "")
    c.drawRightString(page_w - margin_x, footer_h / 2 - 2, page_str)
    date_str = meta.get("date") or datetime.now(timezone.utc).strftime("%d %b %Y")
    c.drawCentredString(page_w / 2, footer_h / 2 - 2, date_str)


def build_wwg_cover_page(meta: dict, bg_image_bytes: Optional[bytes]) -> bytes:
    """WWG cover: optional full-page background image (cover-fit, may crop) + centered submittal title."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    if bg_image_bytes:
        try:
            from reportlab.lib.utils import ImageReader
            img = ImageReader(io.BytesIO(bg_image_bytes))
            iw, ih = img.getSize()
            # Cover-fit: scale up so image fills both axes; crop overflow with a clip path
            scale = max(PAGE_W / iw, PAGE_H / ih)
            dw, dh = iw * scale, ih * scale
            x = (PAGE_W - dw) / 2
            y = (PAGE_H - dh) / 2
            c.saveState()
            p = c.beginPath()
            p.rect(0, 0, PAGE_W, PAGE_H)
            c.clipPath(p, stroke=0, fill=0)
            c.drawImage(img, x, y, width=dw, height=dh, mask='auto', preserveAspectRatio=False)
            c.restoreState()
        except Exception as e:
            logger.warning(f"WWG cover bg failed: {e}")
    # Centered title on a translucent band
    title = meta.get("submittal_title") or "Technical Submittal"
    c.setFillColorRGB(1, 1, 1, 0.85)
    band_h = 60 * mm
    c.rect(0, (PAGE_H - band_h) / 2, PAGE_W, band_h, fill=1, stroke=0)
    c.setFillColor(SLATE_900)
    c.setFont("Helvetica-Bold", 9)
    c.drawCentredString(PAGE_W / 2, PAGE_H / 2 + 18 * mm, "TECHNICAL SUBMITTAL")
    c.setFont("Helvetica-Bold", 26)
    # wrap title into up to 2 lines
    words = title.split()
    line1, line2 = title, ""
    if len(title) > 40:
        mid = len(words) // 2
        line1 = " ".join(words[:mid])
        line2 = " ".join(words[mid:])
    c.drawCentredString(PAGE_W / 2, PAGE_H / 2 + 4 * mm, line1)
    if line2:
        c.drawCentredString(PAGE_W / 2, PAGE_H / 2 - 8 * mm, line2)
    c.setFillColor(SLATE_500)
    c.setFont("Helvetica", 10)
    meta_line = " | ".join(filter(None, [meta.get("project_name"), meta.get("ref_number"), f"Rev {meta['revision']}" if meta.get("revision") else None]))
    c.drawCentredString(PAGE_W / 2, PAGE_H / 2 - 20 * mm, meta_line[:120])
    c.showPage()
    c.save()
    return buf.getvalue()


def build_revision_history_page(rows: List[dict]) -> bytes:
    """Single-page (or multi-page) revision history table."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4,
                            leftMargin=CONTENT_LEFT, rightMargin=CONTENT_RIGHT,
                            topMargin=CONTENT_TOP_MARGIN, bottomMargin=CONTENT_BOTTOM_MARGIN)
    styles = getSampleStyleSheet()
    h = ParagraphStyle("h", parent=styles["Heading1"], fontName="Helvetica-Bold",
                      fontSize=22, textColor=SLATE_900, leading=26, spaceAfter=8)
    tag = ParagraphStyle("tag", parent=styles["Normal"], fontName="Helvetica-Bold",
                        fontSize=9, textColor=SLATE_500, spaceAfter=2)
    body = ParagraphStyle("body", parent=styles["Normal"], fontName="Helvetica",
                         fontSize=9.5, textColor=SLATE_700, leading=13)
    story = [Paragraph("DOCUMENT CONTROL", tag), Paragraph("Revision History", h), Spacer(1, 6)]
    data = [["Rev", "Date", "Description", "Author", "Reviewed by", "Approved by"]]
    if not rows:
        data.append([Paragraph("—", body)] * 6)
    else:
        for r in rows:
            data.append([
                Paragraph(str(r.get("rev") or ""), body),
                Paragraph(str(r.get("date") or ""), body),
                Paragraph(str(r.get("description") or ""), body),
                Paragraph(str(r.get("author") or ""), body),
                Paragraph(str(r.get("reviewed_by") or ""), body),
                Paragraph(str(r.get("approved_by") or ""), body),
            ])
    tbl = Table(data, colWidths=[14 * mm, 22 * mm, 60 * mm, 26 * mm, 26 * mm, 26 * mm], repeatRows=1)
    tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), PRIMARY),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, 0), 9),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("GRID", (0, 0), (-1, -1), 0.4, SLATE_200),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, PRIMARY_TINT]),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(tbl)
    doc.build(story)
    return buf.getvalue()


def build_toc_page(toc_rows: List[tuple]) -> tuple:
    """Single-page Table of Contents. Returns (pdf_bytes, link_rects) where link_rects is
    a list of (section_no, (x1, y1, x2, y2)) for adding Link annotations later."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    margin_l = CONTENT_LEFT
    margin_r = CONTENT_RIGHT
    width = PAGE_W - margin_l - margin_r
    top = PAGE_H - CONTENT_TOP_MARGIN

    # Tag + Title
    c.setFillColor(SLATE_500)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(margin_l, top, "CONTENTS")
    c.setFillColor(SLATE_900)
    c.setFont("Helvetica-Bold", 22)
    c.drawString(margin_l, top - 9 * mm, "Table of Contents")

    # Header bar
    header_h = 9 * mm
    header_y = top - 22 * mm
    c.setFillColor(PRIMARY)
    c.rect(margin_l, header_y, width, header_h, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 10)
    c.drawString(margin_l + 4 * mm, header_y + header_h / 2 - 3, "#")
    c.drawString(margin_l + 18 * mm, header_y + header_h / 2 - 3, "Section")
    c.drawRightString(margin_l + width - 4 * mm, header_y + header_h / 2 - 3, "Page")

    # Rows
    row_h = 9 * mm
    link_rects = []
    y = header_y - row_h
    for i, (num, title, pageno) in enumerate(toc_rows):
        # alt row tint
        if i % 2 == 1:
            c.setFillColor(PRIMARY_TINT)
            c.rect(margin_l, y, width, row_h, fill=1, stroke=0)
        # bottom border
        c.setStrokeColor(SLATE_200)
        c.setLineWidth(0.3)
        c.line(margin_l, y, margin_l + width, y)
        # contents
        c.setFillColor(PRIMARY)
        c.setFont("Helvetica-Bold", 10)
        c.drawString(margin_l + 4 * mm, y + row_h / 2 - 3, f"{num:02d}")
        c.setFillColor(SLATE_700)
        c.setFont("Helvetica", 11)
        c.drawString(margin_l + 18 * mm, y + row_h / 2 - 3, title)
        c.setFillColor(PRIMARY)
        c.setFont("Helvetica-Bold", 11)
        c.drawRightString(margin_l + width - 4 * mm, y + row_h / 2 - 3, str(pageno))
        # Save link rect (full-row clickable area)
        link_rects.append((num, (margin_l, y, margin_l + width, y + row_h)))
        y -= row_h

    # subtle hint
    c.setFillColor(SLATE_500)
    c.setFont("Helvetica-Oblique", 8)
    c.drawString(margin_l, y - 4 * mm, "Click any row to jump to that section.")
    c.showPage()
    c.save()
    return buf.getvalue(), link_rects


def _pc(b: Optional[bytes]) -> int:
    if not b:
        return 0
    try:
        return len(PdfReader(io.BytesIO(b)).pages)
    except Exception:
        return 0


def build_section_cover(section_no: int, section_title: str, logo_right_bytes: Optional[bytes] = None) -> bytes:
    """Single-page section cover sheet. Whitewater (right) logo optionally placed top-right."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    # vertical accent bar on left — 2x thicker (16mm), brand cyan accent
    bar_w = 16 * mm
    c.setFillColor(ACCENT)
    c.rect(0, 0, bar_w, PAGE_H, fill=1, stroke=0)

    # Whitewater logo top-right (if provided)
    if logo_right_bytes:
        try:
            from reportlab.lib.utils import ImageReader
            img = ImageReader(io.BytesIO(logo_right_bytes))
            iw, ih = img.getSize()
            box_w, box_h = 45 * mm, 22 * mm
            ratio = min(box_w / iw, box_h / ih)
            dw, dh = iw * ratio, ih * ratio
            c.drawImage(
                img,
                PAGE_W - 18 * mm - dw,
                PAGE_H - 18 * mm - dh,
                width=dw, height=dh,
                mask='auto',
            )
        except Exception as e:
            logger.warning(f"Section cover logo failed: {e}")

    # Section number tag — primary brand blue
    c.setFillColor(PRIMARY)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(bar_w + 12 * mm, PAGE_H / 2 + 30 * mm, f"SECTION {section_no:02d}")
    # Title
    c.setFillColor(SLATE_900)
    c.setFont("Helvetica-Bold", 36)
    c.drawString(bar_w + 12 * mm, PAGE_H / 2 + 10 * mm, section_title)
    # underline — brand primary
    c.setStrokeColor(PRIMARY)
    c.setLineWidth(2)
    c.line(bar_w + 12 * mm, PAGE_H / 2 + 4 * mm, bar_w + 84 * mm, PAGE_H / 2 + 4 * mm)
    c.setFillColor(SLATE_500)
    c.setFont("Helvetica", 10)
    c.drawString(bar_w + 12 * mm, PAGE_H / 2 - 4 * mm, "Refer to subsequent pages for content.")
    c.showPage()
    c.save()
    return buf.getvalue()


def build_subsection_cover(parent_no: int, sub_idx: int, sub_title: str, logo_right_bytes: Optional[bytes] = None) -> bytes:
    """Smaller cover page used by Datasheet subsections (e.g. multiple equipment)."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    # thinner accent bar
    bar_w = 8 * mm
    c.setFillColor(ACCENT)
    c.rect(0, 0, bar_w, PAGE_H, fill=1, stroke=0)
    if logo_right_bytes:
        try:
            from reportlab.lib.utils import ImageReader
            img = ImageReader(io.BytesIO(logo_right_bytes))
            iw, ih = img.getSize()
            box_w, box_h = 38 * mm, 18 * mm
            ratio = min(box_w / iw, box_h / ih)
            dw, dh = iw * ratio, ih * ratio
            c.drawImage(
                img,
                PAGE_W - 18 * mm - dw,
                PAGE_H - 18 * mm - dh,
                width=dw, height=dh, mask='auto',
            )
        except Exception as e:
            logger.warning(f"Sub-cover logo failed: {e}")
    c.setFillColor(PRIMARY)
    c.setFont("Helvetica-Bold", 10)
    c.drawString(bar_w + 12 * mm, PAGE_H / 2 + 24 * mm, f"SECTION {parent_no:02d} · SUB {sub_idx:02d}")
    c.setFillColor(SLATE_900)
    c.setFont("Helvetica-Bold", 28)
    c.drawString(bar_w + 12 * mm, PAGE_H / 2 + 6 * mm, sub_title or "Untitled")
    c.setStrokeColor(PRIMARY)
    c.setLineWidth(1.4)
    c.line(bar_w + 12 * mm, PAGE_H / 2 + 1 * mm, bar_w + 70 * mm, PAGE_H / 2 + 1 * mm)
    c.showPage()
    c.save()
    return buf.getvalue()


def build_text_section(section_no: int, section_title: str, body_text: str,
                       comment_rows: Optional[List[dict]] = None,
                       kv_rows: Optional[List[dict]] = None,
                       image_bytes: Optional[bytes] = None) -> bytes:
    """Build a text-based section body page (no section cover here) using Platypus.
    Optionally appends a comment-tracker table, a key/value specifications table,
    and an embedded image (used by the Datasheet section)."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4,
        leftMargin=CONTENT_LEFT, rightMargin=CONTENT_RIGHT,
        topMargin=CONTENT_TOP_MARGIN, bottomMargin=CONTENT_BOTTOM_MARGIN,
    )
    styles = getSampleStyleSheet()
    h_style = ParagraphStyle(
        "h_section", parent=styles["Heading1"], fontName="Helvetica-Bold",
        fontSize=22, textColor=SLATE_900, spaceAfter=6, leading=26,
    )
    tag_style = ParagraphStyle(
        "tag", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=9,
        textColor=SLATE_500, spaceAfter=2,
    )
    body_style = ParagraphStyle(
        "body", parent=styles["Normal"], fontName="Helvetica", fontSize=10.5,
        textColor=SLATE_700, leading=15, spaceAfter=10, alignment=TA_LEFT,
    )

    story = []
    story.append(Paragraph(f"SECTION {section_no:02d}", tag_style))
    story.append(Paragraph(section_title, h_style))
    # divider
    story.append(Spacer(1, 4))
    safe_body = (body_text or "").replace("\r\n", "\n").replace("\n", "<br/>")
    if not safe_body.strip():
        safe_body = "<i>No content provided.</i>"
    story.append(Paragraph(safe_body, body_style))

    if comment_rows is not None:
        story.append(Spacer(1, 10))
        story.append(Paragraph("Comment Tracker", ParagraphStyle(
            "h2", parent=styles["Heading2"], fontName="Helvetica-Bold",
            fontSize=13, textColor=PRIMARY, spaceAfter=6,
        )))
        data = [["#", "Comment", "Response", "Status"]]
        if not comment_rows:
            data.append(["-", "No comments logged.", "-", "-"])
        else:
            for i, row in enumerate(comment_rows, start=1):
                data.append([
                    str(row.get("number") or i),
                    Paragraph(str(row.get("comment") or ""), body_style),
                    Paragraph(str(row.get("response") or ""), body_style),
                    str(row.get("status") or ""),
                ])
        col_widths = [12 * mm, 75 * mm, 65 * mm, 22 * mm]
        tbl = Table(data, colWidths=col_widths, repeatRows=1)
        tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), PRIMARY),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, 0), 9),
            ("FONTSIZE", (0, 1), (-1, -1), 9),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("GRID", (0, 0), (-1, -1), 0.4, SLATE_200),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, PRIMARY_TINT]),
            ("LEFTPADDING", (0, 0), (-1, -1), 5),
            ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ]))
        story.append(tbl)

    # Optional key/value specifications table (used by Datasheet)
    if kv_rows:
        story.append(Spacer(1, 12))
        story.append(Paragraph("Specifications", ParagraphStyle(
            "h2_specs", parent=styles["Heading2"], fontName="Helvetica-Bold",
            fontSize=13, textColor=PRIMARY, spaceAfter=6,
        )))
        kv_data = [["Property", "Value"]]
        for row in kv_rows:
            kv_data.append([
                Paragraph(str(row.get("label") or ""), body_style),
                Paragraph(str(row.get("value") or ""), body_style),
            ])
        kv_tbl = Table(kv_data, colWidths=[60 * mm, 114 * mm], repeatRows=1)
        kv_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), PRIMARY),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, 0), 9),
            ("FONTSIZE", (0, 1), (-1, -1), 9),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("GRID", (0, 0), (-1, -1), 0.4, SLATE_200),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, PRIMARY_TINT]),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ]))
        story.append(kv_tbl)

    # Optional embedded image (used by Datasheet)
    if image_bytes:
        try:
            from reportlab.platypus import Image as PlatypusImage
            img = PILImage.open(io.BytesIO(image_bytes))
            iw, ih = img.size
            max_w = 174 * mm
            max_h = 130 * mm
            ratio = min(max_w / iw, max_h / ih)
            dw, dh = iw * ratio, ih * ratio
            story.append(Spacer(1, 12))
            img_buf = io.BytesIO()
            (img.convert("RGB") if img.mode not in ("RGB", "RGBA") else img).save(img_buf, format="PNG")
            img_buf.seek(0)
            story.append(PlatypusImage(img_buf, width=dw, height=dh))
        except Exception as e:
            logger.warning(f"Section image embed failed: {e}")

    doc.build(story)
    return buf.getvalue()


def assemble_pdf(parts: List[tuple], meta: dict, logo_left: Optional[bytes], logo_right: Optional[bytes]) -> bytes:
    """Assemble a list of (bytes, overlay_flag) parts into one PDF. Apply per-page-sized header/footer
    overlay only on pages whose source part is marked overlay=True. Pages from parts with overlay=False
    (e.g. uploaded consultant cover, generated section covers, WWG cover) are passed through untouched."""
    # Flatten pages with their flag, robust against encrypted / malformed PDFs
    pages_with_flag = []
    for part_bytes, do_overlay in parts:
        if not part_bytes:
            continue
        try:
            r = PdfReader(io.BytesIO(part_bytes))
            if getattr(r, "is_encrypted", False):
                try:
                    r.decrypt("")
                except Exception as e:
                    logger.warning(f"Encrypted PDF chunk skipped: {e}")
                    continue
            for p in r.pages:
                pages_with_flag.append((p, do_overlay))
        except Exception as e:
            logger.warning(f"Skipping unreadable PDF chunk: {e}")

    total = len(pages_with_flag)
    writer = PdfWriter()
    for i, (page, do_overlay) in enumerate(pages_with_flag, start=1):
        if do_overlay:
            try:
                pw = float(page.mediabox.width)
                ph = float(page.mediabox.height)
                if pw <= 0 or ph <= 0:
                    raise ValueError("non-positive mediabox")
            except Exception:
                pw, ph = PAGE_W, PAGE_H
            try:
                overlay_buf = io.BytesIO()
                c = canvas.Canvas(overlay_buf, pagesize=(pw, ph))
                _draw_header_footer(c, meta, logo_left, logo_right, page_num=i, total_pages=total, page_w=pw, page_h=ph)
                c.showPage()
                c.save()
                overlay_reader = PdfReader(io.BytesIO(overlay_buf.getvalue()))
                page.merge_page(overlay_reader.pages[0])
            except Exception as e:
                logger.warning(f"Overlay failed on page {i}, passing through: {e}")
        try:
            writer.add_page(page)
        except Exception as e:
            logger.warning(f"Failed to add page {i}: {e}")

    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def overlay_header_footer(input_pdf_bytes: bytes, meta: dict, logo_left: Optional[bytes], logo_right: Optional[bytes]) -> bytes:
    """Overlay a header+footer on EVERY page of the input PDF, sized to each page's mediabox."""
    reader = PdfReader(io.BytesIO(input_pdf_bytes))
    total = len(reader.pages)
    writer = PdfWriter()

    # Build a per-page overlay sized to that page's actual width/height
    for i, page in enumerate(reader.pages, start=1):
        try:
            pw = float(page.mediabox.width)
            ph = float(page.mediabox.height)
        except Exception:
            pw, ph = PAGE_W, PAGE_H
        overlay_buf = io.BytesIO()
        c = canvas.Canvas(overlay_buf, pagesize=(pw, ph))
        _draw_header_footer(c, meta, logo_left, logo_right, page_num=i, total_pages=total, page_w=pw, page_h=ph)
        c.showPage()
        c.save()
        overlay_reader = PdfReader(io.BytesIO(overlay_buf.getvalue()))
        overlay_page = overlay_reader.pages[0]
        page.merge_page(overlay_page)
        writer.add_page(page)

    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def merge_pdfs(parts: List[bytes]) -> bytes:
    writer = PdfWriter()
    for part in parts:
        if not part:
            continue
        try:
            r = PdfReader(io.BytesIO(part))
            for p in r.pages:
                writer.add_page(p)
        except Exception as e:
            logger.warning(f"Skipping unreadable PDF chunk: {e}")
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


# -----------------------------
# Endpoints
# -----------------------------

@api_router.get("/")
async def root():
    return {"status": "ok", "service": "Technical Submittal Generator"}


@api_router.get("/health")
async def health():
    return {"status": "healthy", "ts": datetime.now(timezone.utc).isoformat()}


@api_router.post("/generate-submittal")
async def generate_submittal(
    payload: str = Form(...),
    logo_left: Optional[UploadFile] = File(None),
    logo_right: Optional[UploadFile] = File(None),
    consultant_cover: Optional[UploadFile] = File(None),
    wwg_cover_bg: Optional[UploadFile] = File(None),
    company_logo: Optional[UploadFile] = File(None),
    compliance_pdf: Optional[UploadFile] = File(None),
    ifc_pdf: Optional[UploadFile] = File(None),
    datasheets_pdf: Optional[UploadFile] = File(None),
    drawings_pdf: Optional[UploadFile] = File(None),
    certifications_pdf: Optional[UploadFile] = File(None),
    datasheets_image: Optional[UploadFile] = File(None),
    datasheet_subs: List[UploadFile] = File(default_factory=list),
):
    try:
        data = json.loads(payload)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON in payload field")

    meta = {
        "project_name": data.get("project_name") or "",
        "ref_number": data.get("ref_number") or "",
        "submittal_title": data.get("submittal_title") or "Technical Submittal",
        "revision": data.get("revision") or "",
        "date": data.get("date") or datetime.now(timezone.utc).strftime("%d %b %Y"),
    }

    # Read uploaded files (all optional but encouraged)
    async def _read(uf: Optional[UploadFile]) -> Optional[bytes]:
        if uf is None:
            return None
        return await uf.read()

    ll_raw = await _read(logo_left)
    lr_raw = await _read(logo_right)
    consultant_bytes = await _read(consultant_cover)
    wwg_bg_raw = await _read(wwg_cover_bg)
    company_logo_raw = await _read(company_logo)
    compliance_bytes = await _read(compliance_pdf)
    ifc_bytes = await _read(ifc_pdf)
    datasheets_bytes = await _read(datasheets_pdf)
    drawings_bytes = await _read(drawings_pdf)
    certs_bytes = await _read(certifications_pdf)
    datasheets_image_raw = await _read(datasheets_image)

    # Subsection PDFs (multiple datasheet equipments)
    sub_pdf_bytes_list: List[Optional[bytes]] = []
    for uf in (datasheet_subs or []):
        try:
            sub_pdf_bytes_list.append(await uf.read())
        except Exception as e:
            logger.warning(f"Failed reading datasheet sub: {e}")
            sub_pdf_bytes_list.append(None)

    logo_left_norm = _safe_image_bytes(ll_raw) if ll_raw else None
    logo_right_norm = _safe_image_bytes(lr_raw) if lr_raw else None
    company_logo_norm = _safe_image_bytes(company_logo_raw) if company_logo_raw else None
    # WWG background image is rendered with a soft watercolour effect
    wwg_bg_norm = _watercolour_image_bytes(wwg_bg_raw) if wwg_bg_raw else None
    datasheets_image_norm = _safe_image_bytes(datasheets_image_raw) if datasheets_image_raw else None

    sections = data.get("sections") or {}
    revision_history = data.get("revision_history") or []
    datasheet_subsections = data.get("datasheet_subsections") or []
    s1_text = (sections.get("s1_introduction") or {}).get("text", "")
    s2 = sections.get("s2_comment_tracker") or {}
    s2_text = s2.get("text", "")
    s2_rows = s2.get("rows") or []
    s3_text = (sections.get("s3_specification_review") or {}).get("text", "")
    s4_text = (sections.get("s4_deviations") or {}).get("text", "")
    s5_text = (sections.get("s5_ifc_layout") or {}).get("text", "")
    s6 = sections.get("s6_datasheet") or {}
    s6_text = s6.get("text", "")
    s6_spec_rows = s6.get("spec_rows") or []
    s7_text = (sections.get("s7_drawing") or {}).get("text", "")
    s8_text = (sections.get("s8_certifications") or {}).get("text", "")

    # Assemble pieces in order. Track page numbers for the TOC.
    # Each entry: (bytes, overlay_header_footer?)
    parts: List[tuple] = []

    if consultant_bytes:
        parts.append((consultant_bytes, False))  # consultant cover — no header/footer

    # WWG cover page — no header/footer (full-page background)
    parts.append((build_wwg_cover_page(meta, wwg_bg_norm), False))

    # Revision history page — keep header/footer
    parts.append((build_revision_history_page(revision_history), True))

    # Table of Contents placeholder — page numbers computed after sections built
    toc_index = len(parts)
    parts.append((None, True))
    toc_pages_assumed = 1

    # Pages used before sections start
    fixed_before_sections = _pc(consultant_bytes) + 1 + 1 + toc_pages_assumed
    current_page = fixed_before_sections + 1  # next page = first section cover

    section_specs = [
        (1, "Introduction", s1_text, None, False, None),
        (2, "Comment Tracker", s2_text, s2_rows, True, None),
        (3, "Specification Review", s3_text, None, False, compliance_bytes),
        (4, "Deviations Summary", s4_text, None, False, None),
        (5, "IFC Layout", s5_text, None, False, ifc_bytes),
        (6, "Data Sheet", s6_text, None, False, datasheets_bytes),
        (7, "Drawing", s7_text, None, False, drawings_bytes),
        (8, "Certifications", s8_text, None, False, certs_bytes),
    ]

    toc_rows = []
    # Logo placed on every section cover (top-right): company_logo if provided, else fall back to the right header logo
    section_cover_logo = company_logo_norm or logo_right_norm
    # Track 0-based final page index of each section cover (computed after all parts assembled)
    section_cover_indices = {}  # section_no -> 0-based page index in final document
    for num, title, text, rows, is_comments, attachment in section_specs:
        cover = build_section_cover(num, title, logo_right_bytes=section_cover_logo)
        toc_rows.append((num, title, current_page))
        section_cover_indices[num] = current_page - 1  # 0-based for pypdf
        parts.append((cover, False))  # section cover — no header/footer
        current_page += _pc(cover)
        body = None
        if is_comments:
            if (text and text.strip()) or rows:
                body = build_text_section(num, title, text, comment_rows=rows or [])
        elif num == 6:
            # Datasheet: include text, specifications table and/or embedded image
            has_specs = any(((r.get("label") or "").strip() or (r.get("value") or "").strip()) for r in s6_spec_rows)
            if (text and text.strip()) or has_specs or datasheets_image_norm:
                body = build_text_section(
                    num, f"{title} – Notes", text,
                    kv_rows=([r for r in s6_spec_rows if (r.get("label") or "").strip() or (r.get("value") or "").strip()] if has_specs else None),
                    image_bytes=datasheets_image_norm,
                )
        else:
            if text and text.strip():
                heading = f"{title} – Summary" if num == 3 else (
                    f"{title} – Design Information" if num == 5 else (
                        f"{title} – Notes" if num in (7, 8) else title
                    )
                )
                body = build_text_section(num, heading, text)
        if body:
            parts.append((body, True))  # generated body page — keep header/footer
            current_page += _pc(body)
        if attachment:
            # Uploaded attachment PDFs — DO NOT add header/footer
            parts.append((attachment, False))
            current_page += _pc(attachment)
        # After Section 6's main content, render any datasheet subsections (multiple equipments)
        if num == 6 and datasheet_subsections:
            for i, sub in enumerate(datasheet_subsections):
                sub_title = (sub.get("title") or f"Equipment {i + 1}").strip() or f"Equipment {i + 1}"
                sub_info = (sub.get("info") or "").strip()
                sub_cover = build_subsection_cover(6, i + 1, sub_title, logo_right_bytes=section_cover_logo)
                parts.append((sub_cover, False))
                current_page += _pc(sub_cover)
                if sub_info:
                    sub_body = build_text_section(6, sub_title, sub_info)
                    parts.append((sub_body, True))
                    current_page += _pc(sub_body)
                sub_pdf = sub_pdf_bytes_list[i] if i < len(sub_pdf_bytes_list) else None
                if sub_pdf:
                    parts.append((sub_pdf, False))
                    current_page += _pc(sub_pdf)

    # Build TOC (returns bytes + clickable rects) and insert
    toc_pdf, toc_link_rects = build_toc_page(toc_rows)
    actual_toc_pages = _pc(toc_pdf)
    if actual_toc_pages != toc_pages_assumed:
        delta = actual_toc_pages - toc_pages_assumed
        toc_rows = [(n, t, p + delta) for (n, t, p) in toc_rows]
        section_cover_indices = {n: (idx + delta) for n, idx in section_cover_indices.items()}
        toc_pdf, toc_link_rects = build_toc_page(toc_rows)
    parts[toc_index] = (toc_pdf, True)

    # Compute the TOC page's 0-based index in the final document
    toc_page_idx_final = _pc(consultant_bytes) + 1 + 1  # consultant + wwg + revhist = pages before TOC

    final_pdf = assemble_pdf(parts, meta, logo_left_norm, logo_right_norm)

    # Add internal Link annotations from each TOC row to the matching section cover
    try:
        reader = PdfReader(io.BytesIO(final_pdf))
        writer = PdfWriter(clone_from=reader)
        for section_no, rect in toc_link_rects:
            target = section_cover_indices.get(section_no)
            if target is None:
                continue
            link = Link(
                rect=rect,
                target_page_index=target,
                fit=Fit(fit_type="/Fit"),
            )
            writer.add_annotation(page_number=toc_page_idx_final, annotation=link)
        out = io.BytesIO()
        writer.write(out)
        final_pdf = out.getvalue()
    except Exception as e:
        logger.warning(f"TOC link annotation pass failed: {e}")

    filename_base = (meta["ref_number"] or meta["submittal_title"] or "Technical-Submittal").strip()
    filename_safe = "".join(ch if ch.isalnum() or ch in ("-", "_") else "-" for ch in filename_base)[:80] or "Technical-Submittal"
    filename = f"{filename_safe}.pdf"

    return StreamingResponse(
        io.BytesIO(final_pdf),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)
