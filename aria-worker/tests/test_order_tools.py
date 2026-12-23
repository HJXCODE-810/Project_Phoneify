import json
from pathlib import Path
import sys
import unittest

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tools import build_tool_graph


class OrderToolTests(unittest.IsolatedAsyncioTestCase):
    async def test_purchase_identification_keeps_only_safe_fields(self):
        orders = [
            {"orderId": "a" * 24, "type": "purchase", "model": "iPhone 13", "storage": "128 GB",
             "status": "pending", "createdAt": "2026-12-22", "address": "private-address"},
            {"orderId": "b" * 24, "type": "purchase", "model": "iPhone 15", "storage": "256 GB",
             "status": "delivered", "createdAt": "2026-12-21", "phoneId": "private-phone"},
            {"orderId": "c" * 24, "type": "trade-in", "model": None, "storage": None, "status": "completed"},
        ]

        def handler(request):
            body = json.loads(request.content)
            if body["action"] == "list_orders":
                return httpx.Response(200, json={"orders": orders})
            return httpx.Response(200, json={"order": next(order for order in orders if order["orderId"] == body["orderId"])})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            run = build_tool_graph(client, "https://backend.example.test", "synthetic-token")
            listed = json.loads(await run("list_orders"))["orders"]
            self.assertEqual([(item["model"], item["storage"]) for item in listed],
                             [("iPhone 13", "128 GB"), ("iPhone 15", "256 GB"), (None, None)])
            self.assertEqual(json.loads(await run("order_status", "order-2"))["order"], listed[1])
            self.assertNotIn("private", json.dumps(listed))
            self.assertNotIn("a" * 24, json.dumps(listed))


if __name__ == "__main__":
    unittest.main()
