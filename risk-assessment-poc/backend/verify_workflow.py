"""Exercise the API against a running local demo with a disposable database."""

import base64
import copy
import http.cookiejar
import json
import os
import uuid
from urllib.error import HTTPError
from urllib.request import HTTPCookieProcessor, Request, build_opener

ORIGIN = os.environ.get("RISK_API_ORIGIN", "http://127.0.0.1:8080")
PASSWORD = os.environ["RISK_DEMO_PASSWORD"]
ACCOUNT_FOR_ROLE = {
    "Compliance": "compliance",
    "ORM": "orm",
    "Data Protection": "privacy",
    "InfoSec": "infosec",
    "ITRisk": "itrisk",
    "NFR": "nfr",
}


class Client:
    def __init__(self, account, market):
        self.opener = build_opener(HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.auth = "Basic " + base64.b64encode(f"{account}-{market}:{PASSWORD}".encode()).decode()
        self.csrf = self.request("/csrf")

    def request(self, path, body=None, expected=200):
        headers = {"Authorization": self.auth}
        encoded = None
        if body is not None:
            headers.update({"Content-Type": "application/json", self.csrf["headerName"]: self.csrf["token"]})
            encoded = json.dumps(body).encode()
        request = Request(ORIGIN + "/api" + path, data=encoded, headers=headers)
        try:
            response = self.opener.open(request, timeout=15)
        except HTTPError as error:
            response = error
        with response:
            raw = response.read()
            assert response.status == expected, (path, response.status, expected, raw.decode())
            return json.loads(raw) if raw else None

    def product(self, product_id):
        return self.request("/products/" + product_id)

    def act(self, product, action, data=None, assessment=None, expected=200, request_id=None):
        return self.request("/products/" + product["id"] + "/actions", {
            "requestId": request_id or str(uuid.uuid4()),
            "expectedRevision": product["revision"],
            "action": action,
            "assessmentId": assessment,
            "data": data or {},
        }, expected)


def start_proposal(requester, manager, name, parent=None):
    product = requester.request("/products", {
        "id": str(uuid.uuid4()), "creationType": "VARIANT" if parent else "NEW", "parentId": parent,
    })
    details = dict(product["details"]) if parent else {
        "purpose": "Cover eligible travel events", "category": "Insurance",
        "clientGroup": "Adult leisure travellers", "summary": "A consumer policy", "plannedLaunchDate": "",
    }
    details["name"] = name
    product = requester.act(product, "submit-intake", details)
    assert product["status"] == "MANAGER_REVIEW"
    return manager.act(manager.product(product["id"]), "approve-intake")


def answers(assessment):
    filled = copy.deepcopy(assessment["answers"])
    for value in filled.values():
        if value["applicable"]:
            value.update(inherentRationale="Example inherent risk rationale", residualRating=value["inherentRating"])
        else:
            value.setdefault("optOutRationale", "This risk does not apply to this product.")
    return filled


def find(product, type_id):
    return next(assessment for assessment in product["assessments"] if assessment["typeId"] == type_id)


def approve_owners(clients, product_id, assessment):
    for section in assessment["sections"]:
        if section["status"] == "PENDING":
            actor = clients[ACCOUNT_FOR_ROLE[section["owner"]]]
            actor.act(actor.product(product_id), "approve-section", assessment=assessment["id"])


def finish_all(clients, product_id):
    requester, manager = clients["requester"], clients["manager"]
    for entry in requester.product(product_id)["assessments"]:
        product = requester.product(product_id)
        assessment = find(product, entry["typeId"])
        if assessment["status"] == "APPROVED":
            continue
        requester.act(product, "submit-assessment", answers(assessment), assessment["id"])
        approve_owners(clients, product_id, find(requester.product(product_id), entry["typeId"]))
        manager.act(manager.product(product_id), "approve-assessment", assessment=assessment["id"])
    current = requester.product(product_id)
    assert current["status"] == "READY_FOR_LAUNCH"
    request_id = str(uuid.uuid4())
    launched = requester.act(current, "launch", request_id=request_id)
    assert requester.act(current, "launch", request_id=request_id)["revision"] == launched["revision"]
    return launched


def accounts(market):
    return {account: Client(account, market) for account in
            ("requester", "manager", "compliance", "compliance2", "privacy", "orm", "infosec", "itrisk")}


def main():
    local = accounts("nl")
    global_accounts = accounts("global")
    uk = accounts("uk")
    template = local["requester"].request("/templates")
    assert len(template["riskAssessments"]) == 3
    assert sum(len(form["rows"]) for form in template["riskAssessments"]) == 60
    assert "controlEffect" not in {field["id"] for field in template["assessmentResponseTemplate"]["fields"]}

    scoping = {"CQ-01": "PARTNER", "CQ-04": "INTERNAL", "CQ-05": "SENSITIVE",
               "CQ-06": ["NONE"], "CQ-07": "NO"}
    p = start_proposal(local["requester"], local["manager"], "Integration Travel Insurance")
    requester = local["requester"]
    manager = local["manager"]
    assert p["status"] == "SCOPING"
    uk["manager"].request("/products/" + p["id"], expected=404)
    p = requester.act(requester.product(p["id"]), "submit-scoping", {**scoping, "CQ-07": "YES"})
    assert {item["typeId"] for item in p["assessments"]} == {"TP", "DP"}
    scope_event = next(event for event in p["events"] if event["type"] == "SCOPING_SUBMITTED")
    assert scope_event["payload"]["templateId"] == template["scopingQuestionnaire"]["id"]
    assert scope_event["payload"]["templateVersion"] == template["scopingQuestionnaire"]["version"]
    tp = find(p, "TP")
    requester.act(p, "launch", expected=403)
    initial = answers(tp)
    initial["TP-01"]["inherentRationale"] = "   "
    requester.act(p, "submit-assessment", initial, tp["id"], expected=400)
    initial["TP-01"]["inherentRationale"] = "Example inherent risk rationale"
    initial["TP-01"]["residualRating"] = "LOW"
    requester.act(p, "submit-assessment", initial, tp["id"], expected=400)
    initial["TP-01"] = {"applicable": False, "optOutRationale": " "}
    requester.act(p, "submit-assessment", initial, tp["id"], expected=400)
    initial["TP-01"] = {"applicable": False, "optOutRationale": "Partner activity is restricted."}
    initial["TP-02"].update(existingControls="Independent supplier review", residualRating="MEDIUM")
    initial["TP-03"]["applicable"] = False
    p = requester.act(p, "submit-assessment", initial, tp["id"])
    tp = find(p, "TP")
    assert tp["answers"]["TP-02"]["existingControls"] == "Independent supplier review"
    assert tp["answers"]["TP-02"]["residualRating"] == "MEDIUM"
    assert "controlEffect" not in tp["answers"]["TP-02"]

    compliance = local["compliance"]
    second_compliance = local["compliance2"]
    manager.act(manager.product(p["id"]), "approve-assessment", assessment=tp["id"], expected=403)
    shared = {"assessmentId": tp["id"], "expectedRevision": 0, "contents": {"comments": {"TP-02": "Explain oversight."}}}
    assert compliance.request("/products/" + p["id"] + "/draft", shared)["revision"] == 1
    assert find(second_compliance.product(p["id"]), "TP")["draft"]["contents"] == shared["contents"]
    second_compliance.request("/products/" + p["id"] + "/draft", shared, expected=409)

    approval_snapshot = compliance.product(p["id"])
    compliance.act(approval_snapshot, "challenge-section", {"comments": {"TP-02": "Explain oversight."}}, tp["id"])
    compliance.act(approval_snapshot, "approve-section", assessment=tp["id"], expected=409)
    p = requester.product(p["id"])
    challenged = find(p, "TP")
    assert set(challenged["challengedRows"]) == {"TP-02"}
    revise = answers(challenged)["TP-02"] | {"inherentRationale": "Oversight risk clarified."}
    requester.act(p, "resubmit-rows", {"TP-02": revise | {"inherentRationale": ""}}, tp["id"], expected=400)
    requester.act(p, "resubmit-rows", {"TP-02": revise}, tp["id"])
    approve_owners(local, p["id"], find(requester.product(p["id"]), "TP"))

    current = manager.product(p["id"])
    assert find(current, "TP")["status"] == "MANAGER"
    manager.act(current, "challenge-assessment", {"comments": {"TP-01": "Explain the limit.", "TP-07": "Clarify parties."}}, tp["id"])
    p = requester.product(p["id"])
    challenged = find(p, "TP")
    assert set(challenged["challengedRows"]) == {"TP-01", "TP-07"}
    assert next(section for section in challenged["sections"] if section["owner"] == "ORM")["status"] == "APPROVED"
    p = requester.act(p, "resubmit-rows", {key: answers(challenged)[key] for key in ("TP-01", "TP-07")}, tp["id"])
    approve_owners(local, p["id"], find(p, "TP"))
    product_after_approval = manager.act(manager.product(p["id"]), "approve-assessment", assessment=tp["id"])
    assert product_after_approval["status"] == "ASSESSMENTS"
    assert finish_all(local, p["id"])["status"] == "LAUNCHED"
    print("Local product: scoping, parallel reviews, both challenge paths, audit and idempotent launch passed.")

    root = start_proposal(global_accounts["requester"], global_accounts["manager"], "Integration Global Travel")
    root = global_accounts["requester"].act(root, "submit-scoping", scoping)
    assert not any(item["id"] == root["id"] for item in uk["requester"].request("/parents"))
    root = finish_all(global_accounts, root["id"])
    child = start_proposal(uk["requester"], uk["manager"], "Integration UK Variant", root["id"])
    assert child["scopeAnswers"] == scoping and child["details"]["purpose"] == root["details"]["purpose"]
    child = uk["requester"].act(child, "submit-scoping", {**scoping, "CQ-06": ["CRITICAL_IT"]})
    assert {item["typeId"] for item in child["assessments"]} == {"TP", "DP", "TO"}
    assert find(child, "TP")["answers"] == find(root, "TP")["answers"]
    assert all(item["status"] == "REQUESTER" for item in child["assessments"])
    assert finish_all(uk, child["id"])["status"] == "LAUNCHED"
    print("Global launch and local inheritance with an additional local assessment passed.")

    empty = start_proposal(requester, manager, "Integration No Assessments")
    empty = requester.act(empty, "submit-scoping", {"CQ-01": "COMPANY_ONLY", "CQ-04": "PUBLIC",
                                                    "CQ-05": "NONE", "CQ-06": ["NONE"], "CQ-07": "NO"})
    assert empty["status"] == "READY_FOR_LAUNCH" and not empty["assessments"]
    assert requester.act(empty, "launch")["status"] == "LAUNCHED"
    print("Zero-assessment launch passed.")


if __name__ == "__main__":
    main()
