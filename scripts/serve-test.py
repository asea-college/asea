"""Isolated static fixture server; production is GitHub Pages."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

class Server(ThreadingHTTPServer):
    request_queue_size = 128

Server(('127.0.0.1', 48731), Handler).serve_forever()
