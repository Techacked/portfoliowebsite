# ksf.dev API

Use Python 3.12 and install requirements.txt in a virtual environment. Copy .env.example to .env inside backend. Keep it private. Configure MONGODB_URI from Atlas and MONGODB_DATABASE for a dedicated database. Allow the API host in Atlas and grant the application user read and write access to this database. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET in the backend only. Ensure the Cloudinary account allows authenticated raw PDF delivery.

Set APP_ORIGIN to the exact frontend origin. Set ADMIN_EMAIL and generate ADMIN_PASSWORD_HASH locally with the following command.

    python -c "from argon2 import PasswordHasher; from getpass import getpass; print(PasswordHasher().hash(getpass()))"

Launch from backend with python -m uvicorn main:app --host 127.0.0.1 --port 8000. Vite proxies /api. Serve both through one HTTPS origin in production. Preserve Origin, disable API caching, limit upload sizes at the reverse proxy and throttle login and contact requests.

## Publish a resume

Sign in at /admin and open Resume. Alternatively run the following from backend in the configured environment.

    python main.py "C:\Users\Kasif\Downloads\Kasif-updated resume.pdf"

Each upload creates a version and verifies the stored file before activation. The CLI publishes immediately. Preview opens the private PDF inline. Unpublish hides all public downloads. The checkbox controls just the floating shortcut. Public pages refresh resume settings every five seconds while visible. Replacing a version keeps older PDFs available in admin. Removal deletes the asset and version metadata while preserving the lifetime count. Retry removal if storage fails. PDF limits are 10 MiB, unencrypted, with at least one page.

MongoDB holds one portfolio document for resume metadata, active version, settings and atomic counters. It also holds the editable site document, messages, media records and expiring admin sessions. The server counts successful PDF retrievals prepared for public download. This includes repeat requests and cannot establish whether a visitor saved the file.

## Tests

Install requirements-test.txt and build the frontend first. Set TEST_MONGODB_URI to a disposable MongoDB instance. Optionally set TEST_PDF to a local file. Run python -m pytest -q with frontend dependencies and Edge installed. The tests use temporary databases and a test-only storage adapter. They need free ports 5181, 58008, 58009 and 58010. Live Cloudinary delivery needs a separate verification with your account.
If Cloudinary denies upload permission, the API stores each validated resume in a separate MongoDB resume_files document. Admin preview, deletion and public downloads use the storage provider recorded for that version.

## Gmail contact notifications

The API worker uses smtp.gmail.com on 587 (STARTTLS) and tries 465 (implicit
TLS) only on connection failure, before authentication or submission.

If the web host blocks SMTP, run `python gmail_worker.py` from this directory
as a supervised process on an always-on host with SMTP access. Install
requirements.txt, allow that host in Atlas and provide MONGODB_URI,
MONGODB_DATABASE, GMAIL_USER, GMAIL_APP_PASSWORD and CONTACT_RECEIVER_EMAIL.
Use the same database and recipient as the API. Set GMAIL_WORKER_MODE=external
on the API and restart it once the worker is running. Keep the API's Gmail
settings for startup validation. The worker polls every five seconds.
Use Retry in the admin inbox for previously failed messages. To return to
embedded delivery, stop the separate worker and set GMAIL_WORKER_MODE=embedded.

Set GMAIL_USER to the authenticated Gmail address and GMAIL_APP_PASSWORD to a Google App Password in backend/.env. Enable 2-Step Verification and create the app password at https://myaccount.google.com/apppasswords. CONTACT_RECEIVER_EMAIL sets the destination and defaults to GMAIL_USER if blank. Restart the backend after saving changes. Never set these as Vite variables or commit the environment file.

The worker requires verified TLS before login. MongoDB saves each message before sending. Accepted means SMTP accepted the message for delivery. It does not confirm inbox placement. Temporary errors retry after 30 seconds, 2 minutes and 10 minutes. A worker crash after SMTP acceptance can result in a duplicate. For configuration or authentication failures, correct settings, restart, then use Retry notification in the inbox. Deleted messages are excluded from pending work.

The form limits submissions to five per IP and three per email per ten-minute window. Configure the reverse proxy to pass the original IP only through trusted proxies. Use the dependency list in requirements-test.txt for tests. Set TEST_MONGODB_URI to a disposable MongoDB instance. Run python -m pytest test_contact.py from backend. Browser tests need Edge and ports 5181 and 58008. Test SMTP runs locally with a temporary certificate and isolated credentials.
