"""Runs one framework's agent.py as the process the harness kills: python worker.py ../crewai

agent.py brings three functions. boot() starts the framework and resumes what an earlier process left
unfinished, run(thread, message) starts one run, final(thread) gives its last message or None."""

import asyncio
import json
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(sys.argv[1]).resolve()))
import agent  # noqa: E402

loop = asyncio.new_event_loop()


def on_loop(coroutine):
    return asyncio.run_coroutine_threadsafe(coroutine, loop).result()


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["content-length"])))
        on_loop(agent.run(body["memory"]["thread"], body["messages"][0]["content"]))
        self.answer("ok")

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/final":
            self.answer({"text": on_loop(agent.final(parse_qs(url.query)["thread"][0]))})
        else:
            self.answer("ok")

    def answer(self, value):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps(value).encode())

    def log_message(self, *args):
        pass


loop.run_until_complete(agent.boot())
server = ThreadingHTTPServer(("127.0.0.1", int(os.environ["PORT"])), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
loop.run_forever()
