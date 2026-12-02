import json
import os
import re
import smtplib
import threading
import urllib.request
from datetime import datetime
from email.message import EmailMessage
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from openpyxl import Workbook, load_workbook


ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
EXCEL_FILE = DATA_DIR / "members.xlsx"


def load_env_file():
    env_file = ROOT / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())


load_env_file()
PORT = int(os.getenv("PORT", "8000"))
excel_lock = threading.Lock()

HEADERS = [
    "Registration Date",
    "Full Name",
    "Email",
    "WhatsApp Number",
    "Date of Birth",
    "Preferred Language",
    "City",
    "Address",
    "Interest",
    "Highest Qualification",
    "Consent",
]


def initialize_workbook():
    DATA_DIR.mkdir(exist_ok=True)
    if not EXCEL_FILE.exists():
        workbook = Workbook()
        sheet = workbook.active
        sheet.title = "Members"
        sheet.append(HEADERS)
        workbook.save(EXCEL_FILE)
        return

    workbook = load_workbook(EXCEL_FILE)
    sheet = workbook["Members"]
    existing_headers = [cell.value for cell in sheet[1]]
    if existing_headers != HEADERS:
        existing_rows = [
            dict(zip(existing_headers, row))
            for row in sheet.iter_rows(min_row=2, values_only=True)
        ]
        sheet.delete_rows(1, sheet.max_row)
        sheet.append(HEADERS)
        for existing_row in existing_rows:
            sheet.append([existing_row.get(header, "") for header in HEADERS])
        workbook.save(EXCEL_FILE)


def add_member(member):
    initialize_workbook()
    with excel_lock:
        workbook = load_workbook(EXCEL_FILE)
        sheet = workbook["Members"]
        sheet.append([
            member["registration_date"],
            member["full_name"],
            member["email"],
            member["phone"],
            member["date_of_birth"],
            member["preferred_language"],
            member["city"],
            member["address"],
            member["interest"],
            member["qualification"],
            "Yes",
        ])
        for column, width in enumerate([22, 24, 28, 18, 16, 20, 18, 40, 24, 12], start=1):
            sheet.column_dimensions[chr(64 + column)].width = width
        sheet.freeze_panes = "A2"
        workbook.save(EXCEL_FILE)


def send_email(member):
    host = os.getenv("SMTP_HOST")
    username = os.getenv("SMTP_USERNAME")
    password = os.getenv("SMTP_PASSWORD")
    sender = os.getenv("SMTP_FROM", username)
    if not host or not username or not password or not sender:
        return False

    message = EmailMessage()
    message["Subject"] = "Mahakassap Mahavihar membership registration"
    message["From"] = sender
    message["To"] = member["email"]
    message.set_content(
        f"Namaste {member['full_name']},\n\n"
        "Thank you for registering with Mahakassap Mahavihar. "
        "You will receive updates about Dhamma programs and community activities.\n\n"
        "Buddhayan Mahasangh / Mahakassap Mahavihar"
    )

    port = int(os.getenv("SMTP_PORT", "587"))
    with smtplib.SMTP(host, port, timeout=20) as smtp:
        smtp.starttls()
        smtp.login(username, password)
        smtp.send_message(message)
    return True


def send_whatsapp(member):
    token = os.getenv("WHATSAPP_ACCESS_TOKEN")
    phone_number_id = os.getenv("WHATSAPP_PHONE_NUMBER_ID")
    if not token or not phone_number_id:
        return False

    phone = re.sub(r"\D", "", member["phone"])
    if phone.startswith("0"):
        phone = phone[1:]
    if not phone.startswith("91") and len(phone) == 10:
        phone = "91" + phone

    payload = {
        "messaging_product": "whatsapp",
        "to": phone,
        "type": "text",
        "text": {
            "body": (
                f"Namaste {member['full_name']}. Thank you for registering with "
                "Mahakassap Mahavihar. You will receive updates about our programs."
            )
        },
    }
    request = urllib.request.Request(
        f"https://graph.facebook.com/v22.0/{phone_number_id}/messages",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        return response.status == 200


class MahaviharServer(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_head(self):
        requested_path = unquote(urlsplit(self.path).path).replace("\\", "/")
        filename = requested_path.rsplit("/", 1)[-1]
        if (
            requested_path.rstrip("/") == "/data"
            or requested_path.startswith("/data/")
            or filename == ".env"
        ):
            self.send_error(404)
            return None
        return super().send_head()

    def do_POST(self):
        if self.path != "/api/register":
            self.send_error(404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            data = json.loads(self.rfile.read(length).decode("utf-8"))
            required = ["full_name", "email", "phone", "qualification", "consent"]
            if any(not str(data.get(field, "")).strip() for field in required):
                raise ValueError("Required fields are missing")
            if data["consent"] is not True:
                raise ValueError("Consent is required")
            if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", str(data["email"]).strip()):
                raise ValueError("Invalid email address")
            if not re.search(r"\d", str(data["phone"])):
                raise ValueError("Invalid phone number")

            member = {
                "registration_date": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                "full_name": str(data["full_name"]).strip()[:100],
                "email": str(data["email"]).strip().lower()[:254],
                "phone": str(data["phone"]).strip()[:20],
                "date_of_birth": str(data.get("date_of_birth", "")).strip(),
                "preferred_language": str(data.get("preferred_language", "")).strip(),
                "city": str(data.get("city", "")).strip()[:100],
                "address": str(data.get("address", "")).strip()[:500],
                "interest": str(data.get("interest", "")).strip(),
                "qualification": str(data.get("qualification", "")).strip()[:100],
            }
            add_member(member)

            notifications = {"email": False, "whatsapp": False}
            try:
                notifications["email"] = send_email(member)
            except Exception as error:
                print(f"Email notification failed: {error}")
            try:
                notifications["whatsapp"] = send_whatsapp(member)
            except Exception as error:
                print(f"WhatsApp notification failed: {error}")

            self.send_json(201, {"ok": True, "notifications": notifications})
        except ValueError as error:
            self.send_json(400, {"ok": False, "error": str(error)})
        except Exception as error:
            print(f"Registration failed: {error}")
            self.send_json(500, {"ok": False, "error": "Registration could not be saved"})

    def send_json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()


if __name__ == "__main__":
    initialize_workbook()
    server = ThreadingHTTPServer(("0.0.0.0", PORT), MahaviharServer)
    print(f"Mahakassap Mahavihar website running at http://localhost:{PORT}")
    print(f"Member records: {EXCEL_FILE}")
    server.serve_forever()
