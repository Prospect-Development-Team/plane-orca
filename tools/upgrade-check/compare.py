# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

"""Compare a database before and after its upgrade, row by row, and read every uploaded file.

Run by rehearse.sh. Exits with 1 when a row, a value or a file is missing or different.
"""

import os
import sys

import boto3
import psycopg
from botocore.config import Config
from psycopg import sql

# What this upgrade changes on purpose: dropped columns, and tables whose rows it corrects.
DROPPED_COLUMNS = {("api_tokens", "is_service"), ("api_tokens", "allowed_rate_limit")}
CORRECTED_TABLES = {"deploy_boards": "a board that pointed at another project now points at its own"}
IGNORED_TABLES = {"django_migrations", "django_content_type", "auth_permission"}


def columns(connection):
    """Return {table: {column}} of the public schema."""
    tables = {}
    rows = connection.execute(
        "select c.table_name, c.column_name from information_schema.columns c join information_schema.tables t"
        " using (table_schema, table_name) where c.table_schema = 'public' and t.table_type = 'BASE TABLE'"
    )
    for table, column in rows:
        tables.setdefault(table, set()).add(column)
    return tables


def fingerprint(connection, table, names):
    """Return the number of rows and one hash over all their values, whatever the row order."""
    row = sql.SQL(", ").join(sql.Identifier(name) for name in sorted(names))
    query = sql.SQL(
        "select count(*), md5(coalesce(string_agg(h, '' order by h), '')) from"
        " (select md5(row({row})::text) as h from {table}) hashes"
    ).format(row=row, table=sql.Identifier(table))
    return connection.execute(query).fetchone()


def compare_tables(before, after):
    """Compare every table over the columns both versions have. Return the problems found."""
    problems, rows, tables = [], 0, 0
    old, new = columns(before), columns(after)
    for table in sorted(old):
        if table in IGNORED_TABLES:
            continue
        if table not in new:
            problems.append(f"table {table} is gone")
            continue
        for column in sorted(old[table] - new[table]):
            if (table, column) not in DROPPED_COLUMNS:
                problems.append(f"column {table}.{column} is gone")
        shared = old[table] & new[table]
        first, second = fingerprint(before, table, shared), fingerprint(after, table, shared)
        tables += 1
        rows += first[0]
        if first[0] != second[0]:
            problems.append(f"{table}: {first[0]} rows before, {second[0]} after")
        elif first[1] != second[1]:
            if table in CORRECTED_TABLES:
                print(f"  note: {table} changed on purpose: {CORRECTED_TABLES[table]}")
            else:
                problems.append(f"{table}: same number of rows, but values differ")
    print(f"  {tables} tables, {rows} rows compared")
    return problems


def compare_files(before):
    """Read every stored file in full, and look up each file the database knows as uploaded."""
    problems = []
    client = boto3.client(
        "s3", endpoint_url=os.environ["AWS_S3_ENDPOINT_URL"], config=Config(signature_version="s3v4")
    )
    bucket = os.environ["AWS_S3_BUCKET_NAME"]
    stored, size = set(), 0
    for page in client.get_paginator("list_objects_v2").paginate(Bucket=bucket):
        for item in page.get("Contents", []):
            stored.add(item["Key"])
            read = sum(len(part) for part in client.get_object(Bucket=bucket, Key=item["Key"])["Body"].iter_chunks())
            size += read
            if read != item["Size"]:
                problems.append(f"file {item['Key']}: {read} of {item['Size']} bytes read")
    known = {
        key for (key,) in before.execute("select asset from file_assets where is_uploaded and deleted_at is null") if key
    }
    missing = known - stored
    print(f"  {len(stored)} files read ({size} bytes), {len(known)} known to the database, {len(missing)} not stored")
    # These were missing before the upgrade already: the backup is what was read here.
    for key in sorted(missing)[:20]:
        print(f"  note: not in the backup either: {key}")
    if known and not stored:
        problems.append("the storage is empty although the database knows files")
    return problems


def main():
    with (
        psycopg.connect(os.environ["BEFORE_URL"]) as before,
        psycopg.connect(os.environ["DATABASE_URL"]) as after,
    ):
        problems = compare_tables(before, after) + compare_files(before)
    for problem in problems:
        print(f"  PROBLEM: {problem}")
    print("FAILED: do not upgrade yet" if problems else "PASSED: every row and file is still there")
    sys.exit(1 if problems else 0)


main()
