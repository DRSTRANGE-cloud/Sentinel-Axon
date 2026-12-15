MITRE_TECHNIQUES = {
    "T1110": "Brute Force",
    "T1110.004": "Credential Stuffing",
    "T1078": "Valid Accounts",
    "T1098": "Account Manipulation",
    "T1213": "Data from Information Repositories",
    "T1190": "Exploit Public-Facing Application",
}

RULE_CANDIDATES = {
    "W1": ["T1110", "T1110.004"], "W2": ["T1110", "T1110.004"],
    "W3": ["T1078"], "W4": ["T1078"],
    "S5": ["T1098"], "W5": ["T1098"], "S6": ["T1098"], "W6": ["T1098"],
    "W7": ["T1213"], "S8": ["T1213"], "S9": ["T1190"], "S4": ["T1190"], "W9": ["T1190"],
}


def candidates(rule_ids: list[str]) -> list[str]:
    return sorted({technique for rule_id in rule_ids for technique in RULE_CANDIDATES.get(rule_id, []) if technique in MITRE_TECHNIQUES})


def validate_selection(selected: list[str], rule_ids: list[str]) -> list[dict[str, str]]:
    allowed = set(candidates(rule_ids))
    if any(item not in allowed for item in selected):
        raise ValueError("Model cited a MITRE technique outside the fired-rule candidates")
    return [{"id": item, "name": MITRE_TECHNIQUES[item]} for item in selected]
