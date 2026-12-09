"""Shared test setup: a fake AWS (moto) with the four DynamoDB tables the app uses."""
import os

import pytest

os.environ.update(AWS_DEFAULT_REGION="ap-southeast-1", AWS_ACCESS_KEY_ID="test", AWS_SECRET_ACCESS_KEY="test",
                  ITEMS_TABLE="items", COUNTERS_TABLE="counters", WHITELIST_TABLE="whitelist", STAFF_TABLE="staff")
os.environ.pop("DEVICE_POLICY", None)

import boto3  # noqa: E402
from moto import mock_aws  # noqa: E402

import db  # noqa: E402

TABLES = {"items": ("item_id", "N"), "counters": ("counter_name", "S"),
          "whitelist": ("device_id", "S"), "staff": ("staff_id", "S")}


@pytest.fixture
def aws(monkeypatch):
    """Empty tables, with device DEV-3000 already approved. DEVICE_POLICY starts unset (enforce)."""
    monkeypatch.delenv("DEVICE_POLICY", raising=False)
    with mock_aws():
        db.reset_cache()
        client = boto3.client("dynamodb")
        for name, (key, kind) in TABLES.items():
            client.create_table(TableName=name, KeySchema=[{"AttributeName": key, "KeyType": "HASH"}],
                                AttributeDefinitions=[{"AttributeName": key, "AttributeType": kind}],
                                BillingMode="PAY_PER_REQUEST")
        db.table("WHITELIST_TABLE").put_item(Item={"device_id": "DEV-3000"})
        yield
        db.reset_cache()
