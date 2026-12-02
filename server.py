"""Servidor local OPCIONAL para testar a página no próprio computador.

O site não depende dele: em produção, a página lê data/channel-data.json,
que o GitHub Action (.github/workflows/atualiza-videos.yml) atualiza.

Uso: python server.py [porta]   (padrão 8080)
"""

from __future__ import annotations

import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from update_videos import update_channel_data

BASE_DIR = Path(__file__).resolve().parent


def main() -> None:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080

    # One refresh at startup; the server still starts if offline, and says so honestly
    try:
        _, changed = update_channel_data()
        print("Vídeos atualizados a partir do YouTube." if changed else "Feed lido: nenhuma mudança.")
    except Exception as exc:  # noqa: BLE001
        print(f"Aviso: não foi possível ler o feed ({exc}). Usando data/channel-data.json salvo.")

    handler = partial(SimpleHTTPRequestHandler, directory=str(BASE_DIR))
    server = ThreadingHTTPServer(("127.0.0.1", port), handler)
    print(f"Servidor rodando em http://localhost:{port}")
    print("Pressione Ctrl+C para encerrar.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor encerrado.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
