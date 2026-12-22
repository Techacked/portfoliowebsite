FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 ENVIRONMENT=production
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home portfolio
COPY main.py contact.py gmail_worker.py storage.py validation.py ./
USER portfolio
CMD ["sh", "-c", "exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000} --no-access-log"]
