"""Local-only photo preview. Leave the board and active server untouched."""
import webbrowser
import bridge

if __name__ == '__main__':
    with bridge.http.server.ThreadingHTTPServer(('127.0.0.1', 0), bridge.Handler) as server:
        bridge.HOST = '127.0.0.1:' + str(server.server_port)
        url = 'http://' + bridge.HOST
        print(url, 'OFFLINE PREVIEW', flush=True)
        webbrowser.open(url)
        server.serve_forever()
