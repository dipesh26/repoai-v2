"""Summarize a saved /api/repos/analyze stream. Usage: python tools/summarize_stream.py out.ndjson"""
import json
import sys

events = [json.loads(l) for l in open(sys.argv[1], encoding="utf-8") if l.strip()]
print("events:", " > ".join(dict.fromkeys(e["event"] + (":" + e["stage"] if e["event"] == "stage" else "") for e in events)))
for e in events:
    if e["event"] == "error":
        print("ERROR:", e["code"], e["message"])
    if e["event"] == "repo":
        r = e["repo"]
        g = r["graphData"]
        print(f"repo {r['fullName']} commit {r['commitShortSha']}: {r['totalFiles']} files, shown {len(r['files'])}")
        print(f"code map: {len(g['nodes'])} nodes, {len(g['links'])} links (real imports)")
        print("languages:", [(x['language'], x['share']) for x in r["languageBreakdown"]])
        print("main packages:", [(p["name"], p["importCount"]) for p in r["mainPackages"][:5]])
        print("start here:", [p["path"] for p in r["startHere"]])
        print("tech debt:", [(i["id"], i["severity"]) for i in r["techDebtItems"]])
        a = r.get("analysis", {})
        print(f"files read {a.get('filesRead')} of {a.get('filesTotal')}, partial={a.get('partial')}")
        for n in a.get("notes", []):
            print("note:", n)
    if e["event"] == "insights":
        i = e["insights"]
        print(f"insights by {i['modelLabel']}: {len(i['claims'])} claims, {len(i.get('fileDescriptions', {}))} file descriptions, errors={i.get('errors')}")
    if e["event"] == "done":
        print("timings:", e["timings"])
