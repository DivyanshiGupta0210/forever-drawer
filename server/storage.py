"""Box contents live here (object storage), never in the database."""

import json, os, pathlib
from . import config

LOCAL_ROOT = pathlib.Path(os.getenv("LOCAL_STORE", "local_store"))


class LocalStorage:
    def _p(self, key):
        p = (LOCAL_ROOT / key).resolve()
        if LOCAL_ROOT.resolve() not in p.parents:
            raise ValueError("bad key")
        return p

    def put_bytes(self, key, data: bytes):
        p = self._p(key)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)

    def get_bytes(self, key):
        p = self._p(key)
        return p.read_bytes() if p.exists() else None

    def put_json(self, key, obj):
        self.put_bytes(key, json.dumps(obj).encode())

    def get_json(self, key):
        b = self.get_bytes(key)
        return json.loads(b) if b else None

    def presign_put(self, key, content_type, size):
        return {"upload_url": f"/api/dev-upload/{key}", "headers": {"Content-Type": content_type}}

    def public_url(self, key):
        return f"/api/dev-file/{key}"


class S3Storage:
    def __init__(self):
        import boto3
        from botocore.config import Config

        self.c = boto3.client(
            "s3",
            endpoint_url=config.S3_ENDPOINT_URL or None,
            region_name=config.S3_REGION,
            aws_access_key_id=config.S3_ACCESS_KEY_ID,
            aws_secret_access_key=config.S3_SECRET_ACCESS_KEY,
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
                # newer boto3 adds checksum params to presigned URLs that R2/B2 reject
                request_checksum_calculation="when_required",
                response_checksum_validation="when_required",
            ),
        )

    def put_json(self, key, obj):
        self.c.put_object(
            Bucket=config.S3_BUCKET,
            Key=key,
            Body=json.dumps(obj).encode(),
            ContentType="application/json",
            CacheControl="no-store",
        )

    def get_json(self, key):
        try:
            return json.loads(self.c.get_object(Bucket=config.S3_BUCKET, Key=key)["Body"].read())
        except self.c.exceptions.NoSuchKey:
            return None

    def presign_put(self, key, content_type, size):
        url = self.c.generate_presigned_url(
            "put_object",
            ExpiresIn=600,
            Params={
                "Bucket": config.S3_BUCKET,
                "Key": key,
                "ContentType": content_type,
                "ContentLength": size,
                "CacheControl": "public, max-age=31536000, immutable",
            },
        )
        return {
            "upload_url": url,
            "headers": {"Content-Type": content_type, "Cache-Control": "public, max-age=31536000, immutable"},
        }

    def public_url(self, key):
        return f"{config.S3_PUBLIC_BASE_URL}/{key}"


storage = S3Storage() if config.USE_S3 else LocalStorage()