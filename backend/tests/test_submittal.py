"""Backend tests for Technical Submittal Generator"""
import os
import io
import json
import pytest
import requests
from pypdf import PdfReader, PdfWriter
from PIL import Image as PILImage

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL") or open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split("\n")[0].strip()


def _make_pdf(num_pages=2):
    w = PdfWriter()
    for _ in range(num_pages):
        w.add_blank_page(width=595, height=842)
    out = io.BytesIO()
    w.write(out)
    return out.getvalue()


def _make_png():
    img = PILImage.new("RGB", (200, 80), color=(10, 80, 160))
    out = io.BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


def test_health():
    r = requests.get(f"{BASE_URL}/api/health", timeout=15)
    assert r.status_code == 200
    j = r.json()
    assert j.get("status") == "healthy"


def test_root():
    r = requests.get(f"{BASE_URL}/api/", timeout=15)
    assert r.status_code == 200


def test_generate_minimal_payload_only():
    payload = {
        "project_name": "TEST_Proj", "ref_number": "TEST-001",
        "submittal_title": "Smoke", "revision": "01",
        "sections": {},
    }
    files = {"payload": (None, json.dumps(payload))}
    r = requests.post(f"{BASE_URL}/api/generate-submittal", files=files, timeout=60)
    assert r.status_code == 200
    assert r.headers.get("content-type", "").startswith("application/pdf")
    cd = r.headers.get("content-disposition", "")
    assert "attachment" in cd and ".pdf" in cd
    reader = PdfReader(io.BytesIO(r.content))
    # 8 covers + bodies for s1,s2,s4 (with default content) = 11 minimum
    assert len(reader.pages) >= 11


def test_generate_invalid_json_payload():
    files = {"payload": (None, "{not-json")}
    r = requests.post(f"{BASE_URL}/api/generate-submittal", files=files, timeout=30)
    assert r.status_code == 400


def test_generate_with_uploads_and_page_count():
    payload = {
        "project_name": "TEST_Full", "ref_number": "TEST-FULL-001",
        "submittal_title": "Full Test", "revision": "A", "date": "2026-01-15",
        "sections": {
            "s1_introduction": {"text": "Intro body text."},
            "s2_comment_tracker": {"text": "Notes", "rows": [
                {"number": 1, "comment": "C1", "response": "R1", "status": "Open"}
            ]},
            "s3_specification_review": {"text": "Spec review."},
            "s4_deviations": {"text": "None."},
            "s5_ifc_layout": {"text": "IFC notes."},
            "s6_datasheet": {"text": "DS notes."},
            "s7_drawing": {"text": "Drawing notes."},
            "s8_certifications": {"text": "Cert notes."},
        },
    }
    consultant_pdf = _make_pdf(4)
    wwg_pdf = _make_pdf(3)
    compliance_pdf = _make_pdf(2)
    ifc_pdf = _make_pdf(1)
    datasheets_pdf = _make_pdf(2)
    drawings_pdf = _make_pdf(2)
    certifications_pdf = _make_pdf(1)
    logo = _make_png()

    files = {
        "payload": (None, json.dumps(payload)),
        "logo_left": ("ll.png", logo, "image/png"),
        "logo_right": ("lr.png", logo, "image/png"),
        "consultant_cover": ("c.pdf", consultant_pdf, "application/pdf"),
        "wwg_cover": ("w.pdf", wwg_pdf, "application/pdf"),
        "compliance_pdf": ("comp.pdf", compliance_pdf, "application/pdf"),
        "ifc_pdf": ("ifc.pdf", ifc_pdf, "application/pdf"),
        "datasheets_pdf": ("ds.pdf", datasheets_pdf, "application/pdf"),
        "drawings_pdf": ("dr.pdf", drawings_pdf, "application/pdf"),
        "certifications_pdf": ("cert.pdf", certifications_pdf, "application/pdf"),
    }
    r = requests.post(f"{BASE_URL}/api/generate-submittal", files=files, timeout=120)
    assert r.status_code == 200, r.text[:500]
    assert r.headers.get("content-type", "").startswith("application/pdf")
    assert "TEST-FULL-001" in r.headers.get("content-disposition", "")
    reader = PdfReader(io.BytesIO(r.content))
    # 4+3 covers + 8*(cover+body)=16 + uploaded inserts(2+1+2+2+1)=8 => 31
    expected_min = 4 + 3 + 16 + 8
    assert len(reader.pages) >= expected_min, f"got {len(reader.pages)}, expected >= {expected_min}"
