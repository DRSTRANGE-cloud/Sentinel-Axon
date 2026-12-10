from __future__ import annotations

import json
import os
import time
from pathlib import Path
from uuid import uuid4

import httpx

from scenario_lib import (
    HarnessError,
    ScenarioResult,
    SentinelClient,
    assert_local_hh_url,
    capture_case,
    check_incident,
    require_docs_range,
    write_results,
)


RESULTS_DIR = Path(os.environ.get("RESULTS_DIR", Path(__file__).parent / "results"))
STATE_PATH = RESULTS_DIR / ".run-state.json"


class LocalRun:
    def __init__(self):
        assert_local_hh_url(os.environ.get("HH_BASE_URL", ""))
        self.app_id = os.environ["SENTINEL_APP_ID"]
        self.app_key = os.environ["SENTINEL_API_KEY"]
        self.analyst = SentinelClient(os.environ["SENTINEL_URL"], os.environ["SENTINEL_ANALYST_TOKEN"])
        self.hh = httpx.Client(base_url=os.environ["HH_BASE_URL"].rstrip("/"), timeout=10)
        state = json.loads(STATE_PATH.read_text(encoding="utf-8"))
        self.run_id = state["run_id"]
        self.users = state["users"]
        self.app_b_id = state["application_b_id"]
        self.app_b_key = state["application_b_key"]
        self.results: list[ScenarioResult] = []
        self.baseline_events = 0
        self.false_positives = 0
        self.attack_false_positives = 0
        self.isolation = {"status": "not_run"}
        self.products: dict[str, dict] = {}

    def close(self):
        self.hh.close()
        self.analyst.close()

    def call(self, method: str, path: str, *, ip: str, token: str | None = None, body=None, expected=(200,)):
        require_docs_range(ip)
        headers = {"X-Forwarded-For": ip}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        response = self.hh.request(method, path, headers=headers, json=body)
        if response.status_code not in expected:
            raise HarnessError(f"Handmade Haven {method} {path} returned HTTP {response.status_code}; expected {tuple(expected)}.")
        try:
            return response.json()
        except ValueError:
            return response.text

    def register(self, label: str, ip: str) -> dict:
        email = f"harness-{self.run_id}-{label}@example.test"
        password = f"Scenario-{self.run_id}-{label}-only!"
        result = self.call("POST", "/api/users", ip=ip, body={
            "name": f"Harness {label}", "email": email, "password": password,
        }, expected=(201,))
        if not result.get("_id") or not result.get("token"):
            raise HarnessError(f"Registration for {label} returned an incomplete response.")
        account = {"id": str(result["_id"]), "email": email, "password": password,
                   "name": f"Harness {label}", "token": result["token"]}
        self.users[label] = account
        return account

    def login(self, label: str, ip: str) -> None:
        account = self.users[label]
        result = self.call("POST", "/api/users/login", ip=ip,
                           body={"email": account["email"], "password": account["password"]}, expected=(200,))
        account["token"] = result["token"]

    def create_product(self, label: str, seller: str, ip: str, price: float) -> dict:
        created = self.call("POST", "/api/products", ip=ip, token=self.users[seller]["token"], body={}, expected=(201,))
        product_id = str(created["_id"])
        product = {
            "name": f"Harness {self.run_id} {label}", "price": price,
            "description": "Synthetic local scenario item", "image": "/images/sample.jpg",
            "brand": "Harness", "category": "Scenario", "countInStock": 300,
        }
        updated = self.call("PUT", f"/api/products/{product_id}", ip=ip,
                            token=self.users[seller]["token"], body=product)
        updated["_id"] = product_id
        self.products[label] = updated
        return updated

    def place_order(self, buyer: str, product_key: str, ip: str, *, client_total: float | None = None,
                    address_label: str = "normal", quantity: int = 1, payment_method: str = "COD") -> dict:
        product = self.products[product_key]
        server_total = round(float(product["price"]) * quantity, 2)
        items_price = server_total if client_total is None else client_total
        order_items = [{
            "name": product["name"], "qty": quantity, "image": product["image"],
            "price": product["price"], "sellerId": str(product["user"]), "product": str(product["_id"]),
        }]
        address = {
            "address": f"{self.run_id} {address_label} Street", "city": "Harness City",
            "postalCode": "000001", "country": "Testland",
        }
        return self.call("POST", "/api/orders", ip=ip, token=self.users[buyer]["token"], body={
            "orderItems": order_items, "shippingAddress": address,
            "paymentMethod": payment_method, "itemsPrice": items_price,
            "shippingPrice": 0, "totalPrice": items_price,
        }, expected=(201,))

    def matching_events(self, ip: str, expected: int):
        return self.analyst.wait_for_event_count(self.app_id, expected, ip_address=ip)

    def run_case(self, *, name: str, expected_rules: list[str], expected_severity: str | None,
                 action, subject: str | None, no_incident: bool = False):
        before = self.analyst.list_incidents(self.app_id)
        before_ids = {str(item.get("id")) for item in before}
        try:
            details = action()
            last_request_at = time.monotonic()
            event_result = self.matching_events(details["ip"], details["event_count"])
            fired_no_incident = []
            if no_incident:
                for event in event_result.get("events", []):
                    if event.get("event_type") == "AUTHZ_DENIED" and event.get("risk_points") == 15:
                        fired_no_incident.append("S4")
                    if event.get("event_type") == "DATA_EXPORT" and event.get("risk_points") in (10, 25):
                        fired_no_incident.append("S8")
                result = capture_case(
                    name=name, expected_rules=expected_rules, expected_severity=None,
                    application_id=self.app_id, before_ids=before_ids, sentinel=self.analyst,
                    subject=subject, last_request_at=last_request_at, no_incident=True,
                    no_incident_fired_rules=fired_no_incident,
                )
            else:
                incident, elapsed = self.analyst.wait_for_incident(
                    self.app_id, before_ids, subject, last_request_at,
                )
                result = check_incident(
                    name=name, expected_rules=expected_rules, expected_severity=expected_severity,
                    incident=incident, application_id=self.app_id, elapsed_ms=elapsed,
                )
        except Exception as error:
            result = ScenarioResult(
                name=name, status="fail", expected_rules=sorted(expected_rules), fired_rules=[],
                expected_severity=expected_severity, severity=None, incident_id=None,
                application_ok=False, linked_events_ok=False, milliseconds_to_incident=None,
                error=str(error).splitlines()[0],
            )
        self.results.append(result)
        if no_incident and result.incident_id:
            self.attack_false_positives += 1
        return result

    def baseline(self) -> ScenarioResult:
        before = self.analyst.list_incidents(self.app_id)
        baseline_ip = "203.0.113.100"
        # The role accounts were created by HTTP in preparation, while the emitter
        # was disabled for the unavoidable bootstrap role setup.
        for label in ("buyer_a", "buyer_b"):
            self.register(label, baseline_ip)
        self.matching_events(baseline_ip, 2)

        for label in ("admin", "seller1", "seller2", "buyer_a", "buyer_b"):
            self.login(label, baseline_ip)
        wrong = self.users["buyer_a"]
        self.call("POST", "/api/users/login", ip=baseline_ip,
                  body={"email": wrong["email"], "password": "One-Wrong-Password"}, expected=(401,))

        self.call("GET", "/api/products", ip=baseline_ip)
        self.create_product("seller1", "seller1", baseline_ip, 100)
        self.create_product("seller2", "seller2", baseline_ip, 150)

        cod = self.place_order("buyer_a", "seller1", baseline_ip, address_label="baseline-cod")
        paid = self.place_order("buyer_b", "seller2", baseline_ip, address_label="baseline-paid", payment_method="PayPal")
        self.call("PUT", f"/api/orders/{paid['_id']}/pay", ip=baseline_ip,
                  token=self.users["buyer_b"]["token"], body={
                      "id": "harness-payment", "status": "COMPLETED", "update_time": "2026-01-01T00:00:00Z",
                  })
        self.call("POST", f"/api/products/{self.products['seller1']['_id']}/reviews", ip=baseline_ip,
                  token=self.users["buyer_a"]["token"], body={"rating": 5, "comment": "Local synthetic review"}, expected=(201,))

        # A seller may deliver orders containing that seller's own item.
        order2 = self.place_order("buyer_b", "seller1", baseline_ip, address_label="seller-one-order")
        order3 = self.place_order("buyer_a", "seller2", baseline_ip, address_label="seller-two-order")
        self.call("PUT", f"/api/orders/{order2['_id']}/deliver", ip=baseline_ip,
                  token=self.users["seller1"]["token"])
        self.call("PUT", f"/api/orders/{order3['_id']}/deliver", ip=baseline_ip,
                  token=self.users["seller2"]["token"])
        self.call("GET", "/api/users", ip=baseline_ip, token=self.users["admin"]["token"])

        events = self.matching_events(baseline_ip, 17)
        self.baseline_events = events["total"]
        after = self.analyst.list_incidents(self.app_id)
        self.false_positives = len(after)
        baseline_rules = sorted({
            rule_id
            for event in events.get("events", [])
            for rule_id, event_type, points in (
                ("S1", "LOGIN_FAILED", 3), ("S8", "DATA_EXPORT", 10),
            )
            if event.get("event_type") == event_type and event.get("risk_points") == points
        })
        passed = not before and not after and events["total"] == 17 and {"S1", "S8"}.issubset(baseline_rules)
        result = ScenarioResult(
            name="baseline", status="pass" if passed else "fail", expected_rules=["S1", "S8"], fired_rules=baseline_rules,
            expected_severity=None, severity=None, incident_id=None,
            application_ok=True, linked_events_ok=True, milliseconds_to_incident=None,
            error=None if passed else f"expected zero baseline incidents and 17 events; got {len(after)} incidents and {events['total']} events",
        )
        self.results.append(result)
        return result

    def attack1(self):
        ip = "203.0.113.11"
        account = self.register("failed_login", "198.51.100.111")
        for _ in range(20):
            self.call("POST", "/api/users/login", ip=ip,
                      body={"email": account["email"], "password": "Wrong-Scenario-Password"}, expected=(401,))
        return {"ip": ip, "event_count": 20}

    def attack2(self):
        ip = "198.51.100.18"
        for index in range(8):
            account = self.register(f"stuffing{index}", f"203.0.113.{120 + index}")
            self.call("POST", "/api/users/login", ip=ip,
                      body={"email": account["email"], "password": "Wrong-Stuffing-Password"}, expected=(401,))
        return {"ip": ip, "event_count": 8}

    def attack3(self):
        ip = "203.0.113.22"
        admin = self.users["admin"]
        for _ in range(12):
            self.call("POST", "/api/users/login", ip=ip,
                      body={"email": admin["email"], "password": "Wrong-ATO-Password"}, expected=(401,))
        self.matching_events(ip, 12)
        self.login("admin", ip)
        self.matching_events(ip, 13)
        new_password = f"ATO-{self.run_id}-changed-only!"
        result = self.call("PUT", "/api/users/profile", ip=ip, token=admin["token"],
                           body={"password": new_password})
        admin["password"] = new_password
        admin["token"] = result["token"]
        self.matching_events(ip, 14)
        return {"ip": ip, "event_count": 14}

    def attack4(self):
        ip = "203.0.113.22"
        target = self.users["buyer_b"]
        admin = self.users["admin"]
        self.call("PUT", f"/api/users/{target['id']}", ip=ip, token=admin["token"], body={
            "name": target["name"], "email": target["email"], "isAdmin": False, "isAdminSeller": True,
        })
        self.matching_events(ip, 15)
        users = self.call("GET", "/api/users", ip=ip, token=admin["token"])
        if not isinstance(users, list):
            raise HarnessError("Admin user export did not return a list.")
        return {"ip": ip, "event_count": 16}

    def attack5(self):
        ip = "203.0.113.51"
        for index in range(6):
            buyer = self.register(f"order-owner{index}", f"198.51.100.{140 + index}")
            buyer_label = f"order-owner{index}"
            self.users[buyer_label] = buyer
            self.login(buyer_label, f"198.51.100.{140 + index}")
            order = self.place_order(buyer_label, "seller1", f"198.51.100.{140 + index}", address_label=f"enum-{index}")
            order_id = str(order["_id"])
            self.call("GET", f"/api/orders/{order_id}", ip=ip,
                      token=self.users["buyer_a"]["token"], expected=(403,))
        return {"ip": ip, "event_count": 6}

    def attack6(self):
        ip = "203.0.113.61"
        self.place_order("buyer_a", "seller1", ip, client_total=1, address_label="tampered")
        return {"ip": ip, "event_count": 1}

    def attack7(self):
        create_ip, denied_ip = "198.51.100.160", "203.0.113.71"
        order = self.place_order("buyer_a", "seller1", create_ip, address_label="seller-boundary")
        self.call("PUT", f"/api/orders/{order['_id']}/deliver", ip=denied_ip,
                  token=self.users["seller2"]["token"], expected=(403,))
        return {"ip": denied_ip, "event_count": 1}

    def attack8(self):
        ip = "203.0.113.81"
        self.login("single_export_admin", ip)
        self.matching_events(ip, 1)
        self.call("GET", "/api/users", ip=ip, token=self.users["single_export_admin"]["token"])
        return {"ip": ip, "event_count": 2}

    def attack9(self):
        ip = "203.0.113.22"
        product = self.products["seller1"]
        product["price"] = 6000
        self.call("PUT", f"/api/products/{product['_id']}", ip="198.51.100.161",
                  token=self.users["seller1"]["token"], body={
                      "name": product["name"], "price": 6000, "description": product["description"],
                      "image": product["image"], "brand": product["brand"], "category": product["category"],
                      "countInStock": 300,
                  })
        self.place_order("admin", "seller1", ip, address_label="new-high-value-COD")
        return {"ip": ip, "event_count": 17}

    def isolation_checks(self):
        bad_event = {
            "application_id": self.app_b_id, "event_type": "LOGIN_FAILED",
            "user_identifier": f"harness-{self.run_id}-isolation", "ip_address": "203.0.113.91",
            "user_agent": "Sentinel scenario harness", "device_name": None, "location": None,
            "metadata": {"reason": "bad_password"},
        }
        response = self.analyst.request("POST", "/v1/events", headers={"Authorization": f"Bearer {self.app_key}"}, json=bad_event)
        if response.status_code != 401:
            raise HarnessError(f"Application A key against application B returned HTTP {response.status_code}, expected 401.")
        app_a_events = self.analyst.events(self.app_id)
        app_b_events = self.analyst.events(self.app_b_id)
        app_b_incidents = self.analyst.list_incidents(self.app_b_id)
        if app_b_events["total"] != 0 or app_b_incidents:
            raise HarnessError("Application B received events or incidents after application A traffic.")
        if any(item.get("application_id") != self.app_b_id for item in app_b_events.get("events", [])):
            raise HarnessError("Application B Logs returned an event belonging to another application.")
        if app_a_events["total"] == 0:
            raise HarnessError("Application A events were not visible in its filtered Logs read.")
        self.isolation = {
            "status": "pass", "app_a_events": app_a_events["total"],
            "app_b_events": 0, "app_b_incidents": 0, "cross_application_key_status": 401,
        }

    def run(self):
        baseline = self.baseline()
        if baseline.status != "pass":
            raise HarnessError(baseline.error or "baseline failed")
        cases = [
            ("20 failed logins, one IP", ["S1", "W1"], "MEDIUM", self.attack1, "203.0.113.11", False),
            ("credential stuffing, 8 identifiers", ["S1", "W1", "W2"], "HIGH", self.attack2, "198.51.100.18", False),
            ("account takeover and password change", ["S1", "W1", "W3", "W4", "S5", "W5"], "CRITICAL", self.attack3, self.users["admin"]["id"], False),
            ("takeover, role change, user export", ["S1", "W1", "W3", "W4", "S5", "W5", "S6", "W6", "S8", "W7"], "CRITICAL", self.attack4, self.users["admin"]["id"], False),
            ("order enumeration", ["S4", "W9"], "MEDIUM", self.attack5, self.users["buyer_a"]["id"], False),
            ("client total below server total", ["S9"], "MEDIUM", self.attack6, self.users["buyer_a"]["id"], False),
            ("seller attempts another seller delivery", ["S4"], None, self.attack7, self.users["seller2"]["id"], True),
            ("single admin user export", ["S8"], None, self.attack8, self.users["single_export_admin"]["id"], True),
            ("COD after anomalous login", ["W8"], "CRITICAL", self.attack9, self.users["admin"]["id"], False),
        ]
        for name, rules, severity, action, subject, no_incident in cases:
            self.run_case(name=name, expected_rules=rules, expected_severity=severity,
                          action=action, subject=subject, no_incident=no_incident)
        self.isolation_checks()


def test_handmade_haven_scenarios():
    suite = LocalRun()
    ai_result = None
    try:
        try:
            suite.run()
        except Exception as error:
            message = str(error).splitlines()[0]
            if not any(item.name == "baseline" for item in suite.results):
                suite.results.append(ScenarioResult(
                    name="baseline", status="fail", expected_rules=[], fired_rules=[],
                    expected_severity=None, severity=None, incident_id=None,
                    application_ok=False, linked_events_ok=False, milliseconds_to_incident=None,
                    error=message,
                ))
            elif suite.isolation.get("status") != "pass":
                suite.results.append(ScenarioResult(
                    name="isolation", status="fail", expected_rules=[], fired_rules=[],
                    expected_severity=None, severity=None, incident_id=None,
                    application_ok=False, linked_events_ok=False, milliseconds_to_incident=None,
                    error=message,
                ))
        if os.environ.get("HARNESS_WITH_AI", "false").lower() == "true":
            candidate = next((item for item in suite.results if item.incident_id), None)
            if candidate:
                try:
                    response = suite.analyst.request("POST", "/v1/agent/analyze", headers=suite.analyst.analyst_headers,
                                                     params={"application_id": suite.app_id})
                    ai_result = {"attempted": True, "endpoint": "/v1/agent/analyze", "http_status": response.status_code}
                except HarnessError as error:
                    ai_result = {"attempted": True, "endpoint": "/v1/agent/analyze", "error": str(error)}
            else:
                ai_result = {"attempted": False, "reason": "no scenario produced an incident"}
        write_results(
            mode="local", results=suite.results, baseline_events=suite.baseline_events,
            false_positive_incidents=suite.false_positives + suite.attack_false_positives, run_id=suite.run_id,
            extra={"isolation": suite.isolation, "ai": ai_result},
        )
        failing = [item for item in suite.results if item.status != "pass"]
        if suite.isolation.get("status") != "pass":
            failing.append(ScenarioResult("isolation", "fail", [], [], None, None, None, False, False, None))
        assert not failing, "Scenario results contain failures; see harness/results/latest.md."
    finally:
        suite.close()
