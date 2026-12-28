"""Shared skill definitions for the picker and the model's working instructions."""

GROUPS = {
    "Writing": {
        "Writing": "Draft clear text for the intended reader. Lead with the main point and support it with specific details.",
        "Editing": "Fix unclear wording, grammar and repetition while preserving the author’s meaning and tone.",
        "Summarization": "Condense the source into key findings, important numbers and next steps. Preserve caveats.",
        "Translation": "Translate into the requested language while preserving names, figures and tone. Flag ambiguous terms.",
    },
    "Research": {
        "Research": "Compare supplied sources, connect claims to evidence and identify gaps. Use web results only when provided.",
        "Analysis": "Compare options or trends, show the reasoning behind conclusions and distinguish assumptions from facts.",
        "Verification": "Check claims and calculations against the original evidence. Correct errors and flag anything unverified.",
        "Review": "Compare the work with the brief. Identify missing requirements and suggest concrete fixes.",
    },
    "Planning": {
        "Planning": "Break the goal into ordered actions, dependencies and a clear completion check.",
        "Coordination": "Match work to available skills, avoid duplicate assignments and explain each handoff.",
        "Prioritization": "Rank tasks by impact, urgency and effort. Explain what should wait and why.",
        "Optimization": "Compare feasible solutions against the stated objective and explain the trade-offs.",
    },
    "Technical": {
        "Coding": "Write a focused implementation for the requested language. Explain how to use it and suggest tests. Never claim to have run code.",
        "Debugging": "Trace the issue from supplied errors or code. Propose a minimal fix and a way to verify it.",
        "Data analysis": "Calculate comparisons from supplied data. Show units, formulas and missing values.",
    },
    "Delivery": {
        "Mapping": "List open connections and closures using the supplied map. Flag conflicting reports.",
        "Route planning": "Compare valid routes, add travel times and identify the fastest open path.",
        "Logistics": "Check timing, capacity and constraints before recommending a delivery plan.",
        "Road bulletin": "Report the status of a road from the supplied observation and state what the source establishes.",
    },
}
CATALOG = [
    {"name": name, "group": group, "description": description}
    for group, entries in GROUPS.items()
    for name, description in entries.items()
]
_BY_NAME = {entry["name"].casefold(): entry for entry in CATALOG}


def instructions(names):
    # Only reviewed descriptions can enter the system message. Custom labels
    # remain untrusted user data and can still match older tasks.
    return [
        entry["name"] + " — " + entry["description"]
        for name in names
        if (entry := _BY_NAME.get(name.strip().casefold()))
    ]
