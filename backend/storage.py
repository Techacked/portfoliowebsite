import os
from io import BytesIO

import cloudinary
import cloudinary.uploader
import cloudinary.utils
import httpx
from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool


class CloudStorage:
    def __init__(self):
        cloudinary.config(
            cloud_name=os.environ["CLOUDINARY_CLOUD_NAME"],
            api_key=os.environ["CLOUDINARY_API_KEY"],
            api_secret=os.environ["CLOUDINARY_API_SECRET"],
            secure=True,
        )

    async def put(self, data, key, kind="raw", private=True):
        result = await run_in_threadpool(
            cloudinary.uploader.upload,
            BytesIO(data),
            public_id=key,
            resource_type=kind,
            type="authenticated" if private else "upload",
            overwrite=False,
            timeout=60,
        )
        return {
            "url": result["secure_url"],
            "public_id": result["public_id"],
            "cloud_version": result["version"],
        }

    async def read(self, asset):
        url, _ = cloudinary.utils.cloudinary_url(
            asset["public_id"],
            version=asset["cloud_version"],
            resource_type="raw",
            type="authenticated",
            sign_url=True,
            secure=True,
        )
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.get(url)
            if (
                response.status_code != 200
                or len(response.content) != asset["size"]
                or not response.content.startswith(b"%PDF-")
            ):
                raise HTTPException(502, "PDF delivery unavailable")
            return response.content

    async def delete(self, key):
        result = await run_in_threadpool(
            cloudinary.uploader.destroy,
            key,
            resource_type="raw",
            type="authenticated",
            invalidate=True,
            timeout=30,
        )
        if result.get("result") not in ("ok", "not found"):
            raise HTTPException(502, "Storage deletion failed")
