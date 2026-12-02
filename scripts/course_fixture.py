"""Portable local-only Playwright adapter for the cached course fixture.

The JSON is generated locally by fixtures/personal-course/generate.mjs. No provider calls are permitted.
"""
import json, os
from pathlib import Path
from urllib.parse import urlparse, parse_qs

class CourseArchive:
    def __init__(self, path=None):
        fixture = Path(path or os.environ.get("COURSE_FIXTURE", "artifacts/personal-course/better.json"))
        dataset = json.loads(fixture.read_text())
        self.games, self.later = dataset["games"], dataset["later"]
        self.evidence = {r["fp"]: r["cache"] for r in self.games + self.later}
        self.states, self.saved_reports, self.learning_games = {}, {}, {}
        self.owner, self.counter = "local-preview-user", {}

    def install(self, context):
        def handle(route):
            req, u = route.request, urlparse(route.request.url)
            if u.hostname == "api.chess.com":
                if u.path.endswith("/archives"):
                    return route.fulfill(json={"archives": ["https://api.chess.com/pub/player/localcourse/games/2026/10"]})
                return route.fulfill(json={"games": [r["raw"] for r in self.games]})
            if u.hostname not in ("localhost", "127.0.0.1"):
                return route.abort()
            if not u.path.startswith("/api/"):
                return route.continue_()
            action = parse_qs(u.query).get("action", [""])[0]
            body = req.post_data_json if req.method in ("POST", "PUT") and req.post_data else {}
            body = body if isinstance(body, dict) else {}
            action = body.get("action", action)
            if u.path == "/api/auth" and req.method == "GET" and action != "status":
                return route.fulfill(json={"authenticated": True, "user": {"id": self.owner, "email": "local@example.invalid"}})
            if u.path == "/api/evolution-state":
                current = self.states.get(self.owner) or {}
                revision = current.get("revision", 0)
                archive = self.learning_games.setdefault(self.owner, {})
                if action == "append-learning-games":
                    if body.get("userId") != self.owner:
                        return route.fulfill(status=403, json={"ok": False})
                    for game in body["games"]:
                        archive.setdefault(game["fingerprint"], game)
                    return route.fulfill(json={"ok": True, "count": len(body["games"])})
                if action == "save-mine":
                    expected = body.get("expectedRevision")
                    if expected is not None and expected != revision:
                        return route.fulfill(status=409, json={"ok": False, "error": "stale_revision"})
                    self.states[self.owner] = body["state"]
                    revision = body["state"].get("revision", revision + 1)
                state = self.states.get(self.owner) if action != "public-oren" else None
                if state is not None and "learningGameRefs" in state:
                    state = dict(state)
                    state["learnedGames"] = [dict(archive[key], analysis={"summary": archive[key].get("analysis", {}).get("summary")}) for key in state["learningGameRefs"]]
                    state["personalBot"] = dict(state["personalBot"])
                    if state.get("activeCandidateAlias"):
                        state["personalBot"]["candidate"] = state["personalBot"]["active"]
                    if state.get("blockedCandidateAlias"):
                        state["personalBot"]["candidate"] = state["personalBot"]["blockedCandidate"]
                return route.fulfill(json={"ok": True, "isOwner": False, "revision": revision, "state": state})
            if u.path == "/api/chess-dna":
                if action == "save-report":
                    self.saved_reports[self.owner] = body["report"]
                    return route.fulfill(json={"ok": True, "reportId": body.get("reportId")})
                if action == "latest":
                    saved = self.saved_reports.get(self.owner)
                    return route.fulfill(json={"ok": True, "report": {"report_json": saved} if saved else None})
                if action == "games":
                    keys = parse_qs(u.query).get("fingerprints", [""])[0].split(",")
                    return route.fulfill(json={"ok": True, "games": [{"fingerprint": k, "game_json": self.evidence[k]} for k in keys if k in self.evidence]})
            return route.continue_()
        context.route("**/*", handle)
