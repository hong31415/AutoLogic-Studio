#!/bin/sh
# Run both servers in the foreground, including when invoked outside the checkout.
set -eu
CDPATH='' cd "$(dirname "$0")"

if [ ! -x .venv/bin/python ]; then
    python=${PYTHON:-python3}
    if ! "$python" -c 'import sys; sys.exit(sys.version_info < (3, 10))'; then
        echo "Install Python 3.10+ or set PYTHON to a compatible interpreter." >&2
        exit 1
    fi
    "$python" -m venv .venv || {
        echo "Virtual environment creation failed. On Debian/Ubuntu install python3-venv." >&2
        exit 1
    }
fi

requirements=backend/requirements.txt
installed=.venv/autologic-requirements.txt
if ! cmp -s "$requirements" "$installed"; then
    .venv/bin/python -m pip install -r "$requirements"
    cp "$requirements" "$installed"
fi

exec .venv/bin/python -u start.py
