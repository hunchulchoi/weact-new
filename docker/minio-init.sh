#!/bin/sh
# Idempotent MinIO bootstrap for WK158999-2.
# Creates the three private buckets (staging/originals/derivatives),
# denies anonymous access, and provisions an app-scoped access key
# so the CMS never needs root credentials.
set -eu

for bucket in "$S3_BUCKET_STAGING" "$S3_BUCKET_ORIGINALS" "$S3_BUCKET_DERIVATIVES"; do
    mc mb --ignore-existing "weact/$bucket" >/dev/null
    mc anonymous set none "weact/$bucket" >/dev/null
done

POLICY_FILE="$(mktemp)"
cat > "$POLICY_FILE" <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:ListBucket", "s3:GetBucketLocation"],
      "Resource": [
        "arn:aws:s3:::$S3_BUCKET_STAGING",
        "arn:aws:s3:::$S3_BUCKET_ORIGINALS",
        "arn:aws:s3:::$S3_BUCKET_DERIVATIVES"
      ]
    },
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": [
        "arn:aws:s3:::$S3_BUCKET_STAGING/*",
        "arn:aws:s3:::$S3_BUCKET_ORIGINALS/*",
        "arn:aws:s3:::$S3_BUCKET_DERIVATIVES/*"
      ]
    }
  ]
}
EOF

mc admin policy create weact weact-app "$POLICY_FILE" >/dev/null
rm -f "$POLICY_FILE"
mc admin user add weact "$MINIO_APP_ACCESS_KEY" "$MINIO_APP_SECRET_KEY" >/dev/null
mc admin policy attach weact weact-app --user "$MINIO_APP_ACCESS_KEY" >/dev/null

echo "minio-init: buckets $S3_BUCKET_STAGING $S3_BUCKET_ORIGINALS $S3_BUCKET_DERIVATIVES ready (private)"
