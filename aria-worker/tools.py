import json
from typing import TypedDict

import httpx
from langgraph.graph import END, START, StateGraph


class ToolState(TypedDict, total=False):
    action: str
    order_id: str | None
    valid: bool
    result: dict


def valid_id(value):
    return isinstance(value, str) and len(value) == 24 and all(c in "0123456789abcdefABCDEF" for c in value)


def safe_text(value, limit=70):
    if not isinstance(value, str):
        return None
    return "".join(c for c in value[:limit] if c.isprintable()) or None


def safe_amount(value):
    return value if type(value) in (int, float) and -10**12 <= value <= 10**12 else None


def model_valuation(value):
    if not isinstance(value, dict):
        return None
    result = {key: safe_amount(value.get(key)) for key in ("initial", "inspected", "offered", "agreed", "approved")}
    result["explanation"] = safe_text(value.get("explanation"), 300)
    changes = value.get("changes")
    result["changes"] = []
    for change in (changes[:20] if isinstance(changes, list) else []):
        if not isinstance(change, dict):
            continue
        labels = lambda key: [safe_text(item) or "Recorded option" for item in change[key][:10]] if isinstance(change.get(key), list) else []
        result["changes"].append({"question": safe_text(change.get("question")), "before": labels("before"),
                                  "after": labels("after"), "deductionChange": safe_amount(change.get("deductionChange"))})
    return result


def build_tool_graph(client: httpx.AsyncClient, backend_url: str, token: str):
    references = {}
    order_ids = {}

    def model_order(order):
        if not isinstance(order, dict) or not valid_id(order.get("orderId")):
            return None
        order_id = order["orderId"].lower()
        if order_id not in references:
            reference = f"order-{len(references) + 1}"
            references[order_id] = reference
            order_ids[reference] = order_id
        return {"orderRef": references[order_id], "type": safe_text(order.get("type")),
                "status": safe_text(order.get("status")), "model": safe_text(order.get("model")), "storage": safe_text(order.get("storage")),
                "createdAt": safe_text(order.get("createdAt"), 32)}

    def model_result(result):
        if not isinstance(result, dict) or "error" in result:
            return {"error": "Information unavailable"}
        if isinstance(result.get("orders"), list):
            return {"orders": [item for order in result["orders"][:5] if (item := model_order(order))]}
        order = model_order(result.get("order"))
        if not order:
            return {"error": "Information unavailable"}
        response = {"order": order}
        if "valuation" in result:
            response["valuation"] = model_valuation(result["valuation"])
        return response

    def validate(state):
        action, order_id = state["action"], state.get("order_id")
        valid = (action == "list_orders" and order_id is None) or (
            action in ("order_status", "explain_valuation") and valid_id(order_id)
        )
        return {"valid": valid}

    async def lookup(state):
        try:
            response = await client.post(
                f"{backend_url}/api/aria/tools",
                headers={"Authorization": f"Bearer {token}"},
                json={"action": state["action"], "orderId": state.get("order_id")},
            )
            if response.status_code == 404:
                return {"result": {"error": "Order not found"}}
            response.raise_for_status()
            data = response.json()
            return {"result": data if isinstance(data, dict) else {"error": "Information unavailable"}}
        except (httpx.HTTPError, ValueError):
            return {"result": {"error": "Information unavailable"}}

    graph = StateGraph(ToolState)
    graph.add_node("validate", validate)
    graph.add_node("lookup", lookup)
    graph.add_node("invalid", lambda _: {"result": {"error": "Invalid request"}})
    graph.add_edge(START, "validate")
    graph.add_conditional_edges("validate", lambda state: "lookup" if state["valid"] else "invalid")
    graph.add_edge("lookup", END)
    graph.add_edge("invalid", END)
    compiled = graph.compile()

    async def run(action, order_ref=None):
        if action == "list_orders" and order_ref is None:
            order_id = None
        elif action in ("order_status", "explain_valuation") and isinstance(order_ref, str) and len(order_ref) <= 32:
            order_id = order_ids.get(order_ref)
            if not order_id:
                return '{"error":"Invalid request"}'
        else:
            return '{"error":"Invalid request"}'
        result = await compiled.ainvoke({"action": action, "order_id": order_id})
        return json.dumps(model_result(result["result"]), ensure_ascii=True, separators=(",", ":"))

    return run
